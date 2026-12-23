/* api.js — talks to the WooCommerce backend (cms.swachhatapukare.com).

   Only active on the published shop site (SP.config.BACKEND_ROLES); local
   previews keep the in-browser demo. The cart lives in a server-side session
   identified by the Cart-Token header, so no cookies cross sites. */

(function (SP) {
  "use strict";

  var cfg = SP.config;

  function enabled() {
    return !!cfg.API_BASE && (cfg.BACKEND_ROLES || []).indexOf(cfg.SITE_ROLE) !== -1;
  }

  /* ------------------------------------------------------------ transport */
  function ApiError(message, status, code) {
    this.message = message;
    this.status = status || 0;
    this.code = code || "";
  }
  ApiError.prototype = Object.create(Error.prototype);

  function request(method, path, body, token) {
    var headers = { Accept: "application/json" };
    if (body) headers["Content-Type"] = "application/json";
    if (token) headers["Cart-Token"] = token;
    return fetch(cfg.API_BASE + path, {
      method: method,
      headers: headers,
      body: body ? JSON.stringify(body) : undefined,
      credentials: "omit",
      cache: "no-store"
    }).then(function (res) {
      return res.text().then(function (text) {
        var data = null;
        try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
        if (!res.ok) {
          var msg = (data && data.message) ? stripTags(data.message) : "";
          throw new ApiError(msg || "The shop server could not be reached. Please try again.", res.status, data && data.code);
        }
        return { data: data, token: res.headers.get("Cart-Token") || token };
      });
    }, function () {
      throw new ApiError("The shop server could not be reached. Check your connection and try again.");
    });
  }

  function stripTags(s) {
    var div = document.createElement("div");
    div.innerHTML = String(s);
    return (div.textContent || "").trim();
  }

  /* --------------------------------------------------------------- money */
  function money(amount, minorUnit) {
    return Number(amount || 0) / Math.pow(10, Number(minorUnit || 0));
  }

  function cartTotals(cart) {
    var t = cart.totals || {};
    var mu = t.currency_minor_unit;
    return {
      subtotal: money(t.total_items, mu),
      discount: money(t.total_discount, mu),
      shipping: money(t.total_shipping, mu),
      gst: money(t.total_tax, mu),
      total: money(t.total_price, mu)
    };
  }

  /* ------------------------------------------------------------ products */
  function variantSku(line) {
    var slug = String(line.variantName || "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    return line.sku + "-" + slug.toUpperCase();
  }

  function lineSku(line) {
    return line.variantId ? (line.variantSku || variantSku(line)) : line.sku;
  }

  /* SKU → WooCommerce product id, for every line in the cart */
  function resolveIds(lines) {
    var simple = [], variations = [];
    lines.forEach(function (l) {
      (l.variantId ? variations : simple).push(lineSku(l));
    });
    var lookups = [];
    if (simple.length) {
      lookups.push(request("GET", "/wc/store/v1/products?per_page=100&sku=" + encodeURIComponent(simple.join(","))));
    }
    if (variations.length) {
      lookups.push(request("GET", "/wc/store/v1/products?per_page=100&type=variation&sku=" + encodeURIComponent(variations.join(","))));
    }
    return Promise.all(lookups).then(function (results) {
      var bySku = {};
      results.forEach(function (r) {
        (r.data || []).forEach(function (p) { if (p.sku) bySku[p.sku] = p; });
      });
      return lines.map(function (l) {
        var p = bySku[lineSku(l)];
        if (!p) throw new ApiError("“" + l.name + "” is not available right now. Please remove it from your cart and try again.");
        if (p.is_purchasable === false || p.is_in_stock === false) {
          throw new ApiError("“" + l.name + "” is out of stock. Please remove it from your cart and try again.");
        }
        return { id: p.id, quantity: l.qty };
      });
    });
  }

  /* -------------------------------------------------------------- checkout */
  function address(c) {
    var parts = String(c.name || "").trim().split(/\s+/);
    var first = parts.shift() || "";
    return {
      first_name: first,
      last_name: parts.join(" "),
      address_1: c.address,
      address_2: "",
      city: c.city,
      state: (cfg.STATE_CODES || {})[c.state] || c.state,
      postcode: c.pincode,
      country: "IN",
      email: c.email,
      phone: c.phone
    };
  }

  function pickRate(cart) {
    var pkg = (cart.shipping_rates || [])[0];
    if (!pkg || !pkg.shipping_rates || !pkg.shipping_rates.length) return null;
    var rates = pkg.shipping_rates.slice().sort(function (a, b) {
      return Number(a.price) - Number(b.price);
    });
    return { package_id: pkg.package_id, rate: rates[0] };
  }

  /* Builds a server cart matching the browser cart and returns its totals.
     Nothing is ordered yet. */
  function prepareCheckout(opts) {
    var session = { token: null, cart: null, customer: opts.customer };
    var lines = opts.lines;

    return request("GET", "/wc/store/v1/cart").then(function (r) {
      session.token = r.token;
      return resolveIds(lines);
    }).then(function (items) {
      return items.reduce(function (p, item) {
        return p.then(function () {
          return request("POST", "/wc/store/v1/cart/add-item", item, session.token);
        });
      }, Promise.resolve());
    }).then(function () {
      if (!opts.coupon) return null;
      return request("POST", "/wc/store/v1/cart/apply-coupon", { code: opts.coupon }, session.token);
    }).then(function () {
      var addr = address(opts.customer);
      return request("POST", "/wc/store/v1/cart/update-customer",
        { billing_address: addr, shipping_address: addr }, session.token);
    }).then(function (r) {
      var choice = pickRate(r.data);
      if (!choice) throw new ApiError("We can't deliver to this address yet. Please check the pincode and state.");
      if (choice.rate.selected) return r;
      return request("POST", "/wc/store/v1/cart/select-shipping-rate",
        { package_id: choice.package_id, rate_id: choice.rate.rate_id }, session.token);
    }).then(function (r) {
      session.cart = r.data;
      session.totals = cartTotals(r.data);
      session.paymentMethods = r.data.payment_methods || [];
      return session;
    });
  }

  /* Places the order for a prepared session. Resolves to
     { orderId, orderKey, status }. */
  function placeOrder(session, paymentMethod) {
    var addr = address(session.customer);
    return request("POST", "/wc/store/v1/checkout", {
      billing_address: addr,
      shipping_address: addr,
      payment_method: paymentMethod,
      customer_note: ""
    }, session.token).then(function (r) {
      var d = r.data || {};
      var result = d.payment_result || {};
      if (result.payment_status === "failure" || result.payment_status === "error") {
        throw new ApiError("The order could not be placed. Please try again.");
      }
      return { orderId: String(d.order_number || d.order_id), orderKey: d.order_key, status: d.status };
    });
  }

  /* -------------------------------------------------------------- tracking */
  function track(order, contact) {
    return request("GET", "/spf/v1/track?order=" + encodeURIComponent(order) +
      "&contact=" + encodeURIComponent(contact)).then(function (r) { return r.data; });
  }

  SP.api = {
    enabled: enabled,
    ApiError: ApiError,
    prepareCheckout: prepareCheckout,
    placeOrder: placeOrder,
    track: track
  };
})(window.SP);
