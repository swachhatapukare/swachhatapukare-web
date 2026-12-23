/* track.js — order tracking with a live-looking timeline */

(function (SP) {
  "use strict";

  var cfg = SP.config;
  var form, resultEl;
  /* On the published shop site orders are looked up in WooCommerce */
  var backend = !!(SP.api && SP.api.enabled());
  var CHECK_SVG = '<svg class="i" width="13" height="13" viewBox="0 0 24 24"><path d="M5 12.8l4.4 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function timelineMarkup(order) {
    var steps = SP.store.tracking(order);
    return (
      '<ol class="timeline">' +
      steps.map(function (step) {
        return (
          '<li class="timeline__item' + (step.done ? " is-done" : "") + '">' +
          '<span class="timeline__dot" aria-hidden="true">' +
          (step.done
            ? '<svg class="i" width="13" height="13" viewBox="0 0 24 24"><path d="M5 12.8l4.4 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>'
            : "") +
          "</span>" +
          "<div>" +
          '<p class="timeline__label">' + SP.esc(step.label) +
          '<span class="visually-hidden">' + (step.done ? " — completed" : " — pending") + "</span></p>" +
          '<p class="timeline__time">' + (step.done ? SP.fmtDateTime(step.at) : "Expected " + SP.fmtDateTime(step.at)) + "</p>" +
          "</div></li>"
        );
      }).join("") +
      "</ol>"
    );
  }

  function successMarkup(order) {
    var eta = SP.fmtDate(order.etaFrom) + " – " + SP.fmtDate(order.etaTo);
    var lastDone = SP.store.tracking(order).filter(function (s) { return s.done; }).pop();
    var current = lastDone ? lastDone.label : "Order received";

    return (
      '<div class="track-head">' +
      "<div>" +
      '<p class="eyebrow">Order status</p>' +
      "<h2>" + SP.esc(order.id) + "</h2>" +
      '<p class="muted">Placed ' + SP.fmtDateTime(order.placedAt) +
      " · <strong>" + SP.esc(current) + "</strong></p>" +
      "</div>" +
      '<div class="track-head__eta">' +
      '<span class="track-head__eta-label">Estimated delivery</span>' +
      '<span class="track-head__eta-value">' + SP.esc(eta) + "</span>" +
      '<span class="track-head__eta-sub">' + SP.esc(cfg.COURIER_PARTNER) + '</span>' +
      "</div></div>" +

      '<div class="track-layout">' +
      '<section class="summary" aria-labelledby="track-steps">' +
      '<h3 class="summary__title" id="track-steps">Progress</h3>' +
      timelineMarkup(order) +
      "</section>" +

      '<aside class="summary" aria-labelledby="track-items">' +
      '<h3 class="summary__title" id="track-items">In this order</h3>' +
      '<div class="order-items">' +
      order.items.map(function (item) {
        return (
          '<div class="order-item order-item--simple">' +
          '<div class="order-item__info">' +
          '<span class="order-item__name">' + SP.esc(item.name) + "</span>" +
          '<span class="order-item__meta">Qty ' + item.qty + "</span>" +
          "</div>" +
          '<strong class="order-item__price">' + SP.fmtINR(item.lineTotal) + "</strong>" +
          "</div>"
        );
      }).join("") +
      "</div>" +
      '<hr>' +
      '<div class="summary__row summary__row--total"><span>Total</span><strong>' + SP.fmtINR(order.total) + "</strong></div>" +
      '<div class="btn-row">' +
      '<a class="btn btn--secondary btn--sm" href="' + SP.esc(SP.store.invoiceHref(order)) + '">View invoice</a>' +
      '<a class="btn btn--ghost btn--sm" href="contact.html">Need help?</a>' +
      "</div>" +
      "</aside></div>"
    );
  }

  function errorMarkup(message) {
    return (
      '<div class="empty-state" role="alert">' +
      '<span class="empty-state__icon">' +
      '<svg class="i" width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M12 7.5V13M12 16.2v.4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>' +
      "</span>" +
      "<h3>We could not find that order</h3>" +
      '<p class="muted">' + SP.esc(message) + "</p>" +
      (backend
        ? '<p class="form-note">Use the order number from your confirmation and the mobile number given at checkout.</p>'
        : '<p class="form-note">Orders are stored in this browser only. ' +
          "Place an order first, then track it from the confirmation page.</p>") +
      '<div class="btn-row">' +
      '<a class="btn btn--primary" href="https://shop.swachhatapukare.com/shop.html">Go to the shop</a>' +
      '<a class="btn btn--secondary" href="https://shop.swachhatapukare.com/cart.html">View cart</a>' +
      "</div></div>"
    );
  }

  /* ------------------------------------------------ WooCommerce orders */
  var CLOSED = { cancelled: 1, refunded: 1, failed: 1 };

  function test(re, s) { return re.test(String(s || "")); }

  /* Progress from the order status and the courier's status. Only steps
     that have happened are marked done; no dates are invented. */
  function serverSteps(o) {
    var sh = o.shipment || {};
    var cs = sh.current_status;
    var st = o.status;
    var delivered = st === "completed" || !!sh.delivered_at || test(/delivered/i, cs) && !test(/undelivered|not delivered/i, cs);
    var out = delivered || st === "out-for-delivery" || test(/out for delivery/i, cs);
    var shipped = out || st === "shipped" || test(/picked|transit|shipped|dispatch|reached|out for/i, cs) ||
      (sh.events && sh.events.length > 0);
    var packed = shipped || st === "packed" || !!sh.awb;
    var done = { placed: true, packed: packed, shipped: shipped, out: out, delivered: delivered };
    var at = { placed: o.placed_at, delivered: sh.delivered_at || (o.status === "completed" ? o.completed_at : "") };

    if (CLOSED[o.status]) {
      return [
        { label: "Order placed", done: true, at: o.placed_at },
        { label: o.status_label, done: true, at: "" }
      ];
    }
    return cfg.TRACK_TIMELINE.map(function (step) {
      return { label: step.label, done: !!done[step.key], at: at[step.key] || "" };
    });
  }

  function stepsMarkup(steps) {
    return (
      '<ol class="timeline">' +
      steps.map(function (step) {
        var time = step.at ? SP.fmtDateTime(step.at) : (step.done ? "" : "Pending");
        return (
          '<li class="timeline__item' + (step.done ? " is-done" : "") + '">' +
          '<span class="timeline__dot" aria-hidden="true">' + (step.done ? CHECK_SVG : "") + "</span>" +
          "<div>" +
          '<p class="timeline__label">' + SP.esc(step.label) +
          '<span class="visually-hidden">' + (step.done ? " — completed" : " — pending") + "</span></p>" +
          (time ? '<p class="timeline__time">' + SP.esc(time) + "</p>" : "") +
          (step.detail ? '<p class="timeline__time">' + SP.esc(step.detail) + "</p>" : "") +
          "</div></li>"
        );
      }).join("") +
      "</ol>"
    );
  }

  function serverMarkup(o) {
    var sh = o.shipment || null;
    var steps = serverSteps(o);
    var lastDone = steps.filter(function (s) { return s.done; }).pop();
    var current = (sh && sh.current_status) || (lastDone ? lastDone.label : o.status_label);

    var etaValue;
    if (sh && sh.delivered_at) etaValue = "Delivered " + SP.fmtDate(sh.delivered_at);
    else if (sh && sh.etd) etaValue = SP.fmtDate(sh.etd);
    else {
      var from = new Date(o.placed_at), to = new Date(o.placed_at);
      from.setDate(from.getDate() + cfg.DELIVERY_DAYS_MIN);
      to.setDate(to.getDate() + cfg.DELIVERY_DAYS_MAX);
      etaValue = SP.fmtDate(from.toISOString()) + " – " + SP.fmtDate(to.toISOString());
    }
    var courier = sh && sh.courier ? sh.courier : cfg.COURIER_PARTNER;
    var awb = sh && sh.awb
      ? "AWB " + (sh.tracking_url
        ? '<a href="' + SP.esc(sh.tracking_url) + '" target="_blank" rel="noopener noreferrer">' + SP.esc(sh.awb) + "</a>"
        : SP.esc(sh.awb))
      : "";

    var events = sh && sh.events && sh.events.length
      ? '<h3 class="summary__title" id="track-courier">Courier updates</h3>' +
        stepsMarkup(sh.events.map(function (e) {
          return { label: e.status || e.detail, done: true, at: e.at,
            detail: [e.status ? e.detail : "", e.location].filter(Boolean).join(" · ") };
        }))
      : "";

    var local = SP.store.getOrder(o.order);

    return (
      '<div class="track-head">' +
      "<div>" +
      '<p class="eyebrow">Order status</p>' +
      "<h2>" + SP.esc(o.order) + "</h2>" +
      '<p class="muted">Placed ' + SP.fmtDateTime(o.placed_at) +
      " · <strong>" + SP.esc(current) + "</strong></p>" +
      "</div>" +
      '<div class="track-head__eta">' +
      '<span class="track-head__eta-label">' + (sh && sh.delivered_at ? "Delivery" : "Estimated delivery") + "</span>" +
      '<span class="track-head__eta-value">' + SP.esc(etaValue) + "</span>" +
      '<span class="track-head__eta-sub">' + SP.esc(courier) + (awb ? " · " + awb : "") + "</span>" +
      "</div></div>" +

      '<div class="track-layout">' +
      '<section class="summary" aria-labelledby="track-steps">' +
      '<h3 class="summary__title" id="track-steps">Progress</h3>' +
      stepsMarkup(steps) +
      events +
      "</section>" +

      '<aside class="summary" aria-labelledby="track-items">' +
      '<h3 class="summary__title" id="track-items">In this order</h3>' +
      '<div class="order-items">' +
      (o.items || []).map(function (item) {
        return (
          '<div class="order-item order-item--simple">' +
          '<div class="order-item__info">' +
          '<span class="order-item__name">' + SP.esc(item.name) + "</span>" +
          '<span class="order-item__meta">Qty ' + Number(item.quantity) + "</span>" +
          "</div>" +
          '<strong class="order-item__price">' + SP.fmtINR(Number(item.total)) + "</strong>" +
          "</div>"
        );
      }).join("") +
      "</div>" +
      "<hr>" +
      '<div class="summary__row summary__row--total"><span>Total</span><strong>' + SP.fmtINR(Number(o.total)) + "</strong></div>" +
      '<div class="btn-row">' +
      (local ? '<a class="btn btn--secondary btn--sm" href="' + SP.esc(SP.store.invoiceHref(local)) + '">View invoice</a>' : "") +
      '<a class="btn btn--ghost btn--sm" href="contact.html">Need help?</a>' +
      "</div>" +
      "</aside></div>"
    );
  }

  function showError(message) {
    document.title = "Order not found | " + SP.config.SITE_NAME;
    resultEl.hidden = false;
    resultEl.innerHTML = errorMarkup(message);
  }

  function trackServer(id, phone) {
    var number = String(id || "").replace(/\D/g, "");
    if (!number) { showError("Enter the order number from your confirmation."); return; }
    var btn = form.querySelector('button[type="submit"]');
    if (btn) { btn.disabled = true; btn.setAttribute("aria-busy", "true"); }
    SP.api.track(number, SP.digits(phone)).then(function (o) {
      resultEl.hidden = false;
      resultEl.innerHTML = serverMarkup(o);
      document.title = "Track " + o.order + " | " + SP.config.SITE_NAME;
      resultEl.scrollIntoView({ behavior: SP.prefersReducedMotion() ? "auto" : "smooth", block: "nearest" });
    }).catch(function (err) {
      showError(err && err.message ? err.message : "Please try again.");
    }).then(function () {
      if (btn) { btn.disabled = false; btn.removeAttribute("aria-busy"); }
    });
  }

  function track(id, phone) {
    if (backend) { trackServer(id, phone); return; }

    id = String(id || "").trim().toUpperCase();
    phone = SP.digits(phone);

    if (!id) {
      resultEl.hidden = false;
      resultEl.innerHTML = errorMarkup("Enter an order id to continue.");
      return;
    }

    var order = SP.store.getOrder(id);
    if (!order) {
      document.title = "Order not found | " + SP.config.SITE_NAME;
      resultEl.hidden = false;
      resultEl.innerHTML = errorMarkup("No order matches id “" + id + "”.");
      return;
    }
    if (phone && phone !== SP.digits(order.customer.phone)) {
      document.title = "Order not found | " + SP.config.SITE_NAME;
      resultEl.hidden = false;
      resultEl.innerHTML = errorMarkup("That mobile number does not match the order. Use the number used at checkout.");
      return;
    }

    resultEl.hidden = false;
    resultEl.innerHTML = successMarkup(order);
    document.title = "Track " + order.id + " | " + SP.config.SITE_NAME;
    resultEl.scrollIntoView({ behavior: SP.prefersReducedMotion() ? "auto" : "smooth", block: "nearest" });
  }

  function init() {
    form = document.getElementById("track-form");
    resultEl = SP.qs("[data-track-result]");
    if (!form || !resultEl) return;

    var idInput = document.getElementById("track-id");
    var phoneInput = document.getElementById("track-phone");
    if (backend) idInput.placeholder = "e.g. 1042";

    phoneInput.addEventListener("input", function () {
      phoneInput.value = phoneInput.value.replace(/\D/g, "").slice(0, 10);
      SP.clearFieldError(phoneInput);
    });
    idInput.addEventListener("input", function () { SP.clearFieldError(idInput); });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var ok = true;
      if (!idInput.value.trim()) {
        SP.fieldError(idInput, "Enter your order id.");
        ok = false;
      } else SP.clearFieldError(idInput);
      if (!SP.validators.mobile(phoneInput.value)) {
        SP.fieldError(phoneInput, "Enter the 10-digit mobile used at checkout.");
        ok = false;
      } else SP.clearFieldError(phoneInput);
      if (!ok) return;
      track(idInput.value, phoneInput.value);
    });

    /* deep link: track.html?id=...&phone=... */
    var pid = SP.param("id");
    var pphone = SP.param("phone");
    if (pid) {
      idInput.value = pid;
      if (pphone) phoneInput.value = SP.digits(pphone);
      if (pphone) track(pid, pphone);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window.SP);
