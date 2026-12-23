/* invoice.js — printable invoice (?id=) */

(function (SP) {
  "use strict";

  var cfg = SP.config;
  var root, actionsEl, backLink;

  function linesMarkup(order) {
    return order.items.map(function (item, i) {
      return (
        "<tr>" +
        '<td class="invoice__num">' + (i + 1) + "</td>" +
        "<td>" + SP.esc(item.name) +
        '<span class="invoice__sub">' + SP.esc(item.sku) + " · " + SP.esc(item.category) + "</span></td>" +
        '<td class="invoice__num">' + item.qty + "</td>" +
        '<td class="invoice__num">' + SP.fmtINR(item.unit) + "</td>" +
        '<td class="invoice__num">' + SP.fmtINR(item.lineTotal) + "</td>" +
        "</tr>"
      );
    }).join("");
  }

  function notFoundMarkup(message) {
    return (
      '<div class="empty-state">' +
      '<span class="empty-state__icon">' +
      '<svg class="i" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3.5h8l4 4V20.5H6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M14 3.5V8h4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></svg>' +
      "</span>" +
      "<h1>No invoice found</h1>" +
      '<p class="muted">' + SP.esc(message || "We could not find an order with that id in this browser.") + "</p>" +
      '<div class="btn-row">' +
      '<a class="btn btn--primary" href="https://shop.swachhatapukare.com/shop.html">Back to the shop</a>' +
      '<a class="btn btn--secondary" href="https://shop.swachhatapukare.com/track.html">Track an order</a>' +
      "</div></div>"
    );
  }

  /* ------------------------------------------- GST invoice from WooCommerce */
  var ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven",
    "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  var TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  function words99(n) {
    return n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
  }

  function words999(n) {
    var h = Math.floor(n / 100), r = n % 100;
    return (h ? ONES[h] + " Hundred" + (r ? " " : "") : "") + (r ? words99(r) : "");
  }

  /* 123456 → "One Lakh Twenty Three Thousand Four Hundred Fifty Six" */
  function inWords(n) {
    n = Math.floor(Math.abs(n));
    if (!n) return "Zero";
    var parts = [];
    var crore = Math.floor(n / 10000000); n %= 10000000;
    var lakh = Math.floor(n / 100000); n %= 100000;
    var thousand = Math.floor(n / 1000); n %= 1000;
    if (crore) parts.push(inWords(crore) + " Crore");
    if (lakh) parts.push(words99(lakh) + " Lakh");
    if (thousand) parts.push(words99(thousand) + " Thousand");
    if (n) parts.push(words999(n));
    return parts.join(" ");
  }

  function rupeesInWords(amount) {
    var rupees = Math.floor(amount);
    var paise = Math.round((amount - rupees) * 100);
    return "Rupees " + inWords(rupees) + (paise ? " and " + inWords(paise) + " Paise" : "") + " Only";
  }

  function money(n) {
    var v = Number(n) || 0;
    return "₹" + v.toLocaleString("en-IN", { minimumFractionDigits: v % 1 ? 2 : 0, maximumFractionDigits: 2 });
  }

  function serverLines(inv) {
    return inv.lines.map(function (l, i) {
      return (
        "<tr>" +
        '<td class="invoice__num">' + (i + 1) + "</td>" +
        "<td>" + SP.esc(l.name) +
        '<span class="invoice__sub">' + [l.sku, l.hsn ? "HSN " + l.hsn : ""].filter(Boolean).map(SP.esc).join(" · ") + "</span></td>" +
        '<td class="invoice__num">' + l.qty + "</td>" +
        '<td class="invoice__num">' + money(l.rate) + (l.discount ? '<span class="invoice__sub">− ' + money(l.discount) + "</span>" : "") + "</td>" +
        '<td class="invoice__num">' + money(l.taxable) + "</td>" +
        '<td class="invoice__num">' + money(l.tax) + '<span class="invoice__sub">' + l.gst_rate + "%</span></td>" +
        '<td class="invoice__num">' + money(l.total) + "</td>" +
        "</tr>"
      );
    }).join("");
  }

  function addressBlock(a) {
    return [a.name].concat(a.address || []).concat([
      [a.city, a.state].filter(Boolean).join(", ") + (a.postcode ? " " + a.postcode : "")
    ]).filter(Boolean).map(SP.esc).join("<br>");
  }

  function serverMarkup(inv) {
    var seller = inv.seller || {};
    var rates = inv.lines.map(function (l) { return l.gst_rate; }).filter(function (r, i, a) { return r && a.indexOf(r) === i; });
    var rateLabel = rates.length === 1 ? " @ " + (inv.intra_state ? rates[0] / 2 : rates[0]) + "%" : "";
    return (
      '<article class="invoice">' +
      '<header class="invoice__head">' +
      '<div class="invoice__from">' +
      '<img class="invoice__logo" src="assets/logo.png" alt="" width="64" height="64">' +
      '<p class="invoice__org">' + SP.esc(seller.name) + "</p>" +
      "<address>" + (seller.address || []).map(SP.esc).join("<br>") + "</address>" +
      '<p class="invoice__gst">GSTIN: ' + SP.esc(seller.gstin) + "</p>" +
      "</div>" +
      '<div class="invoice__meta">' +
      "<h1>Tax invoice</h1>" +
      '<dl class="detail-list detail-list--tight">' +
      '<div><dt>Invoice no.</dt><dd class="mono">' + SP.esc(inv.invoice_no) + "</dd></div>" +
      "<div><dt>Date</dt><dd>" + SP.fmtDate(inv.invoice_date) + "</dd></div>" +
      '<div><dt>Order</dt><dd class="mono">' + SP.esc(inv.order) + " · " + SP.fmtDate(inv.order_date) + "</dd></div>" +
      "<div><dt>Payment</dt><dd>" + SP.esc(inv.payment_title || inv.payment_method) + (inv.paid ? " (paid)" : "") + "</dd></div>" +
      "<div><dt>Place of supply</dt><dd>" + SP.esc(inv.place_of_supply) + "</dd></div>" +
      (inv.cancelled ? "<div><dt>Status</dt><dd><strong>" + SP.esc(inv.status_label) + "</strong></dd></div>" : "") +
      "</dl></div></header>" +

      '<section class="invoice__billing">' +
      "<div><h2>Bill to</h2><address>" + addressBlock(inv.buyer) +
      (inv.buyer.gstin ? "<br>GSTIN: " + SP.esc(inv.buyer.gstin) : "") +
      "<br>" + [inv.buyer.phone, inv.buyer.email].filter(Boolean).map(SP.esc).join(" · ") +
      "</address></div>" +
      "<div><h2>Ship to</h2><address>" + addressBlock(inv.ship_to) + "</address></div>" +
      "</section>" +

      '<table class="invoice__table">' +
      '<caption class="visually-hidden">Invoice line items for order ' + SP.esc(inv.order) + "</caption>" +
      "<thead><tr>" +
      '<th scope="col">#</th><th scope="col">Item</th>' +
      '<th scope="col" class="invoice__num">Qty</th>' +
      '<th scope="col" class="invoice__num">Rate</th>' +
      '<th scope="col" class="invoice__num">Taxable</th>' +
      '<th scope="col" class="invoice__num">GST</th>' +
      '<th scope="col" class="invoice__num">Amount</th>' +
      "</tr></thead>" +
      "<tbody>" + serverLines(inv) + "</tbody>" +
      "</table>" +

      '<div class="invoice__totals">' +
      (inv.discount
        ? '<div class="summary__row summary__row--discount"><span>Discount' + (inv.coupons.length ? " (" + SP.esc(inv.coupons.join(", ")) + ")" : "") + "</span><strong>− " + money(inv.discount) + "</strong></div>"
        : "") +
      '<div class="summary__row"><span>Courier</span><strong>' + (inv.shipping ? money(inv.shipping) : "Free") + "</strong></div>" +
      '<div class="summary__row"><span>Taxable value</span><strong>' + money(inv.taxable_total) + "</strong></div>" +
      (inv.intra_state
        ? '<div class="summary__row"><span>CGST' + rateLabel + "</span><strong>" + money(inv.cgst) + "</strong></div>" +
          '<div class="summary__row"><span>SGST' + rateLabel + "</span><strong>" + money(inv.sgst) + "</strong></div>"
        : '<div class="summary__row"><span>IGST' + rateLabel + "</span><strong>" + money(inv.igst) + "</strong></div>") +
      (inv.round_off ? '<div class="summary__row"><span>Round off</span><strong>' + money(inv.round_off) + "</strong></div>" : "") +
      '<div class="summary__row summary__row--total"><span>Grand total</span><strong>' + money(inv.total) + "</strong></div>" +
      "</div>" +

      '<footer class="invoice__foot">' +
      '<p class="invoice__disclaimer"><strong>' + SP.esc(rupeesInWords(inv.total)) + "</strong></p>" +
      (inv.cancelled ? "<p><strong>This order was " + SP.esc(inv.status_label.toLowerCase()) + ".</strong></p>" : "") +
      "<p>This is a computer-generated invoice and needs no signature.</p>" +
      "<p>" + [seller.email, seller.phone].filter(Boolean).map(SP.esc).join(" · ") + "</p>" +
      "</footer>" +
      "</article>"
    );
  }

  function fetchInvoice(order, key) {
    var url = cfg.API_BASE + "/spf/v1/invoice?order=" + encodeURIComponent(order) + (key ? "&key=" + encodeURIComponent(key) : "");
    if (key || !SP.ops) {
      return fetch(url, { credentials: "omit", cache: "no-store", headers: { Accept: "application/json" } })
        .then(function (res) {
          return res.json().catch(function () { return {}; }).then(function (d) {
            if (!res.ok) throw new Error(d.message || "We couldn't find that invoice.");
            return d;
          });
        });
    }
    // Staff, from the Operations Portal: use the portal sign-in.
    return SP.ops.loadSession().then(function () {
      return SP.ops.get("/spf/v1/invoice?order=" + encodeURIComponent(order));
    });
  }

  function renderServer(order, key) {
    root.innerHTML = '<div class="payment-state"><div class="spinner" role="status"><span class="visually-hidden">Loading invoice</span></div></div>';
    fetchInvoice(order, key).then(function (inv) {
      document.title = "Invoice " + inv.invoice_no + " | " + cfg.SITE_NAME;
      actionsEl.hidden = false;
      backLink.href = key ? "https://shop.swachhatapukare.com/track.html?id=" + encodeURIComponent(inv.order) : "https://shop.swachhatapukare.com/admin.html";
      if (!key) backLink.textContent = "\u2190 Back to the portal";
      root.innerHTML = serverMarkup(inv);
      dropMissingLogo();
    }).catch(function (err) {
      document.title = "Invoice not found | " + cfg.SITE_NAME;
      root.innerHTML = notFoundMarkup(err && err.message);
    });
  }

  function dropMissingLogo() {
    var logo = SP.qs(".invoice__logo");
    if (logo) {
      logo.addEventListener("error", function () {
        if (logo.parentNode) logo.parentNode.removeChild(logo);
      });
    }
  }

  function render() {
    var serverOrder = SP.param("order");
    var backend = (cfg.BACKEND_ROLES || []).indexOf(cfg.SITE_ROLE) !== -1;
    if (serverOrder && backend) {
      renderServer(serverOrder, SP.param("key"));
      return;
    }
    var id = SP.param("id");
    var order = id ? SP.store.getOrder(id) : null;
    if (!order) {
      document.title = "Invoice not found | " + cfg.SITE_NAME;
      root.innerHTML = notFoundMarkup();
      return;
    }

    var addr = order.address || {};
    var methodMap = { upi: "UPI", card: "Card", netbanking: "Net banking", cod: "Cash on Delivery" };

    actionsEl.hidden = false;
    backLink.href = "https://shop.swachhatapukare.com/order-confirmation.html?id=" + encodeURIComponent(order.id);

    document.title = "Invoice " + order.id + " | " + cfg.SITE_NAME;

    root.innerHTML =
      '<article class="invoice">' +
      '<header class="invoice__head">' +
      '<div class="invoice__from">' +
      '<img class="invoice__logo" src="assets/logo.png" alt="" width="64" height="64">' +
      '<p class="invoice__org">' + SP.esc(cfg.FOUNDATION.name) + "</p>" +
      "<address>" + cfg.FOUNDATION.addressLines.map(SP.esc).join("<br>") + "</address>" +
      '<p class="invoice__gst">GST No: ' + SP.esc(cfg.FOUNDATION.gst) + "</p>" +
      "</div>" +
      '<div class="invoice__meta">' +
      "<h1>Invoice</h1>" +
      '<dl class="detail-list detail-list--tight">' +
      "<div><dt>Invoice no.</dt><dd class=\"mono\">" + SP.esc(order.id) + "</dd></div>" +
      "<div><dt>Date</dt><dd>" + SP.fmtDate(order.placedAt) + "</dd></div>" +
      "<div><dt>Payment</dt><dd>" + SP.esc(methodMap[order.payment.method] || order.payment.method) + "</dd></div>" +
      "<div><dt>Status</dt><dd>Confirmed</dd></div>" +
      "</dl></div></header>" +

      '<section class="invoice__billing">' +
      "<div><h2>Bill to</h2><address>" +
      SP.esc(order.customer.name) + "<br>" +
      SP.esc(addr.line || "") + "<br>" +
      SP.esc(addr.city || "") + ", " + SP.esc(addr.state || "") + " " + SP.esc(addr.pincode || "") + "<br>" +
      SP.esc(order.customer.phone) + " · " + SP.esc(order.customer.email) +
      "</address></div>" +
      "<div><h2>Ship to</h2><address>" +
      SP.esc(addr.line || "") + "<br>" +
      SP.esc(addr.city || "") + ", " + SP.esc(addr.state || "") + " " + SP.esc(addr.pincode || "") +
      "</address></div>" +
      "</section>" +

      '<table class="invoice__table">' +
      '<caption class="visually-hidden">Invoice line items for order ' + SP.esc(order.id) + "</caption>" +
      "<thead><tr>" +
      '<th scope="col">#</th><th scope="col">Item</th>' +
      '<th scope="col" class="invoice__num">Qty</th>' +
      '<th scope="col" class="invoice__num">Rate</th>' +
      '<th scope="col" class="invoice__num">Amount</th>' +
      "</tr></thead>" +
      "<tbody>" + linesMarkup(order) + "</tbody>" +
      "</table>" +

      '<div class="invoice__totals">' +
      '<div class="summary__row"><span>Subtotal</span><strong>' + SP.fmtINR(order.subtotal) + "</strong></div>" +
      (order.discount
        ? '<div class="summary__row summary__row--discount"><span>Discount (' + SP.esc(order.coupon) + ')</span><strong>− ' + SP.fmtINR(order.discount) + "</strong></div>"
        : "") +
      '<div class="summary__row"><span>Courier estimate</span><strong>' +
      (order.shipping === 0 ? "Free" : SP.fmtINR(order.shipping)) + "</strong></div>" +
      '<div class="summary__row"><span>GST @ ' + order.gstPercent + '%</span><strong>' + SP.fmtINR(order.gst) + "</strong></div>" +
      '<div class="summary__row summary__row--total"><span>Grand total</span><strong>' + SP.fmtINR(order.total) + "</strong></div>" +
      "</div>" +

      '<footer class="invoice__foot">' +
      '<p class="invoice__disclaimer"><strong>Not a tax document.</strong></p>' +
      "<p>Product prices exclude print and courier charges. GST is charged at " +
      order.gstPercent + "%.</p>" +
      "<p>Generated " + SP.fmtDateTime(new Date().toISOString()) + " · " + SP.esc(cfg.SITE_NAME) + "</p>" +
      "</footer>" +
      "</article>";
  }

  function init() {
    root = SP.qs("[data-invoice-root]");
    actionsEl = SP.qs("[data-invoice-actions]");
    backLink = SP.qs("[data-invoice-back]");
    if (!root) return;

    render();

    /* the logo is decorative letterhead — drop it silently if the file is absent */
    dropMissingLogo();

    var printBtn = document.getElementById("print-invoice");
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        window.print();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window.SP);
