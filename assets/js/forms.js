/* forms.js — contact, donate and bulk-enquiry forms (each detected by presence) */

(function (SP) {
  "use strict";

  var cfg = SP.config;

  /* The published sites send enquiries to the Foundation's CMS (the CRM in
     the Operations Portal); local previews keep the old behaviour. */
  function cmsForms() {
    return !!cfg.API_BASE && !!cfg.SITE_ROLE && cfg.SITE_ROLE !== "local";
  }

  /* POST to the CMS. Rejects with { message, fields, retry } — retry is true
     when the CMS could not be reached, so the caller may fall back. */
  function postEnquiry(payload) {
    return fetch(cfg.API_BASE + "/spf/v1/enquiries", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(payload)
    }).then(function (res) {
      return res.json().catch(function () { return {}; }).then(function (data) {
        if (res.ok && data && data.ok) return data;
        throw {
          message: (data && data.message) || "Your message could not be sent.",
          fields: (data && data.data && data.data.fields) || null,
          retry: res.status >= 500
        };
      });
    }, function () {
      throw { message: "Could not reach the server.", retry: true };
    });
  }

  function showFieldErrors(form, fields) {
    Object.keys(fields || {}).forEach(function (name) {
      var input = form.querySelector('[name="' + name + '"]');
      if (input) SP.fieldError(input, fields[name]);
    });
  }

  /* ================================================================ contact */
  function initContact() {
    var form = document.getElementById("contact-form");
    if (!form) return;

    var wa = document.getElementById("contact-whatsapp");
    if (wa) {
      wa.href = "https://wa.me/" + cfg.FOUNDATION.whatsapp + "?text=" +
        encodeURIComponent("Hello " + cfg.SITE_NAME + ", I have a question.");
    }
    var hours = document.getElementById("contact-hours");
    if (hours) hours.textContent = cfg.FOUNDATION.hours;

    form.addEventListener("input", function (e) {
      if (e.target.name === "phone") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
      SP.clearFieldError(e.target);
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var ok = SP.validateForm(form, SP.rules([
        ["name", { fn: function (v) { return SP.validators.name(v) || "Please enter your name."; } }],
        ["phone", { fn: function (v) { return SP.validators.mobile(v) || "Enter a 10-digit Indian mobile number."; } }],
        ["email", { fn: function (v) { return SP.validators.email(v) || "Enter a valid email address."; } }],
        ["message", { fn: function (v) { return (v.trim().length >= 10) || "Please write at least a line or two."; } }]
      ]));
      if (!ok) {
        SP.ui.toast("Please check the highlighted fields.", "error");
        return;
      }

      var data = {};
      ["name", "phone", "email", "subject", "message"].forEach(function (key) {
        var input = form.querySelector('[name="' + key + '"]');
        data[key] = input ? input.value.trim() : "";
      });
      data.phone = SP.digits(data.phone);

      var submitBtn = form.querySelector('button[type="submit"]');
      var origBtnText = submitBtn ? submitBtn.textContent : "Send message";
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = "Sending message...";
      }

      var success = document.getElementById("contact-success");
      var errorNotice = document.getElementById("contact-error");
      if (success) success.hidden = true;
      if (errorNotice) errorNotice.hidden = true;

      var accessKey = (form.querySelector('[name="access_key"]') && form.querySelector('[name="access_key"]').value) ||
        cfg.WEB3FORMS_ACCESS_KEY || "4b388d46-989d-4bf2-8730-b2c0af2ad37f";
      var botcheck = form.querySelector('[name="botcheck"]');
      if (botcheck && botcheck.checked) return;

      function done() {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = origBtnText;
        }
      }

      if (cmsForms()) {
        postEnquiry({
          kind: "contact",
          name: data.name,
          phone: data.phone,
          email: data.email,
          subject: data.subject,
          message: data.message,
          botcheck: !!(botcheck && botcheck.checked)
        }).then(function (result) {
          SP.store.saveEnquiry("contact", data);
          if (success) {
            success.hidden = false;
            success.textContent = "Thank you, " + data.name +
              ". Your message has been sent successfully. We will get back to you shortly." +
              (result.ref ? " Your reference is " + result.ref + "." : "");
            success.focus && success.focus();
          }
          SP.ui.toast("Message sent successfully!", "success");
          form.reset();
          done();
        }, function (err) {
          if (err.retry) { sendWeb3Forms(); return; } // CMS down: use the backup service
          showFieldErrors(form, err.fields);
          if (errorNotice) {
            errorNotice.hidden = false;
            errorNotice.textContent = err.message;
          }
          SP.ui.toast(err.message, "error");
          done();
        });
        return;
      }
      sendWeb3Forms();

      function sendWeb3Forms() {

      var payload = {
        access_key: accessKey,
        name: data.name,
        phone: data.phone,
        email: data.email,
        subject: "[" + (cfg.SITE_SHORT || "SwachhataPukare") + "] " + data.subject,
        message: data.message,
        from_name: cfg.SITE_NAME || "SwachhataPukare Foundation"
      };

      fetch("https://api.web3forms.com/submit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Accept": "application/json"
        },
        body: JSON.stringify(payload)
      })
      .then(function (res) { return res.json(); })
      .then(function (result) {
        if (result && result.success) {
          SP.store.saveEnquiry("contact", data);
          if (success) {
            success.hidden = false;
            success.textContent = "Thank you, " + data.name +
              ". Your message has been sent successfully. We will get back to you shortly.";
            success.focus && success.focus();
          }
          SP.ui.toast("Message sent successfully!", "success");
          form.reset();
        } else {
          throw new Error((result && result.message) || "Submission unsuccessful");
        }
      })
      .catch(function (err) {
        // Fallback: preserve enquiry locally
        SP.store.saveEnquiry("contact", data);
        if (errorNotice) {
          errorNotice.hidden = false;
          errorNotice.textContent = "Could not send online: " + (err.message || "Network error") +
            ". Your message has been saved locally. You can also contact us via WhatsApp.";
        }
        SP.ui.toast("Message saved locally. Please try WhatsApp if urgent.", "error");
      })
      .finally(done);
      }
    });
  }

  /* ================================================================= donate */
  function initDonate() {
    var form = document.getElementById("donate-form");
    if (!form) return;

    var amount = 500;
    var customWrap = SP.qs("[data-custom-wrap]");
    var customInput = document.getElementById("don-custom");
    var submitBtn = document.getElementById("donate-submit");

    function currentAmount() {
      if (amount === "custom") return Number(customInput.value) || 0;
      return Number(amount) || 0;
    }

    function refreshLabel() {
      var value = currentAmount();
      submitBtn.textContent = value ? "Donate " + SP.fmtINR(value) : "Donate";
      submitBtn.disabled = false;
    }

    var customTimer = null;
    if (customWrap) {
      customWrap.hidden = true;
      customWrap.classList.remove("is-open");
    }

    SP.qsa("[data-amount]", form).forEach(function (chip) {
      chip.addEventListener("click", function () {
        var value = chip.getAttribute("data-amount");
        amount = value === "custom" ? "custom" : Number(value);
        SP.qsa("[data-amount]", form).forEach(function (c) {
          var on = c === chip;
          c.classList.toggle("is-selected", on);
          c.setAttribute("aria-pressed", on ? "true" : "false");
        });
        if (customWrap) {
          clearTimeout(customTimer);
          if (value === "custom") {
            customWrap.hidden = false;
            // reflow to ensure smooth transition from collapsed state
            void customWrap.offsetHeight;
            customWrap.classList.add("is-open");
            if (customInput) {
              setTimeout(function () {
                if (amount === "custom") customInput.focus();
              }, 120);
            }
          } else {
            customWrap.classList.remove("is-open");
            customTimer = setTimeout(function () {
              if (amount !== "custom") customWrap.hidden = true;
            }, 360);
          }
        }
        refreshLabel();
      });
    });

    if (customInput) customInput.addEventListener("input", refreshLabel);

    form.addEventListener("input", function (e) {
      if (e.target.name === "phone") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
      SP.clearFieldError(e.target);
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();

      var rules = SP.rules([
        ["name", { fn: function (v) { return SP.validators.name(v) || "Please enter your name."; } }],
        ["phone", { fn: function (v) { return SP.validators.mobile(v) || "Enter a 10-digit Indian mobile number."; } }],
        ["email", { fn: function (v) { return SP.validators.email(v) || "Enter a valid email address."; } }]
      ]);
      if (amount === "custom") {
        rules.custom = {
          fn: function (v) {
            return (Number(v) >= 100) || "Enter an amount of at least INR 100.";
          }
        };
      }
      if (!SP.validateForm(form, rules)) {
        SP.ui.toast("Please check the highlighted fields.", "error");
        return;
      }

      var value = currentAmount();
      if (value < 100) {
        SP.fieldError(customInput, "Enter an amount of at least INR 100.");
        return;
      }

      var donor = {
        name: form.querySelector('[name="name"]').value.trim(),
        phone: SP.digits(form.querySelector('[name="phone"]').value),
        email: form.querySelector('[name="email"]').value.trim()
      };

      SP.ui.modal({
        title: "Secure payment",
        html:
          '<p>Donation of <strong>' + SP.fmtINR(value) + "</strong> to " + SP.esc(cfg.SITE_NAME) + ".</p>" +
          '<div class="spinner" role="status"><span class="visually-hidden">Processing</span></div>' +
          '<p class="form-note">Processing your donation…</p>'
      });

      // BACKEND-HOOK: POST /api/payments/donate — real payment gateway goes here
      setTimeout(function () {
        SP.store.saveDonation({ amount: value, donor: donor });
        SP.ui.closeModal();
        showThanks(value, donor);
      }, 1500);
    });

    function showThanks(value, donor) {
      var wrap = form.parentNode;
      var thanks = document.createElement("div");
      thanks.className = "thanks-state";
      thanks.setAttribute("role", "status");
      thanks.innerHTML =
        '<span class="thanks-state__icon">' +
        '<svg class="i" width="34" height="34" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.8l4.4 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
        "</span>" +
        "<h2>Thank you, " + SP.esc(donor.name) + "</h2>" +
        '<p class="lead">Your donation of <strong>' + SP.fmtINR(value) + "</strong> is recorded.</p>" +
        '<div class="notice notice--success">Thank you for supporting the Foundation\'s work.</div>' +
        '<div class="btn-row">' +
        '<a class="btn btn--primary" href="index.html">Back home</a>' +
        '<a class="btn btn--secondary" href="https://shop.swachhatapukare.com/shop.html">Visit the shop</a>' +
        "</div>";
      wrap.replaceChild(thanks, form);
      thanks.focus && thanks.focus();
      SP.ui.toast("Thank you for your support.");
    }

    refreshLabel();
  }

  /* ========================================================== bulk enquiry */
  function initBulk() {
    var form = document.getElementById("bulk-form");
    if (!form) return;

    var holder = SP.qs("[data-bulk-products]");
    var success = SP.qs("[data-bulk-success]");
    var preselect = SP.param("product");

    if (holder) {
      holder.innerHTML =
        '<ul class="bulk-product-list">' +
        SP.products.map(function (p) {
          var checked = preselect === p.slug;
          return (
            "<li>" +
            '<label class="check">' +
            '<input type="checkbox" name="bulk-product" value="' + SP.esc(p.slug) + '"' + (checked ? " checked" : "") + ">" +
            "<span><strong>" + SP.esc(p.name) + "</strong>" +
            '<span class="bulk-product-list__meta">' + SP.esc(p.category) + " · " +
            SP.fmtINR(SP.minPrice(p)) + " each (excl. print &amp; courier)</span></span>" +
            "</label>" +
            '<label class="field bulk-qty">' +
            '<span class="visually-hidden">Quantity for ' + SP.esc(p.name) + "</span>" +
            '<input class="input" type="number" min="1" max="10000" step="1" inputmode="numeric" ' +
            'data-qty-for="' + SP.esc(p.slug) + '" placeholder="Qty" value="' + (checked ? "10" : "") + '">' +
            "</label>" +
            "</li>"
          );
        }).join("") +
        "</ul>";
    }

    /* logo preview — local only */
    var logoInput = document.getElementById("bk-logo");
    var preview = SP.qs("[data-logo-preview]");
    if (logoInput && preview) {
      logoInput.addEventListener("change", function () {
        var file = logoInput.files && logoInput.files[0];
        if (!file) { preview.hidden = true; return; }
        var reader = new FileReader();
        reader.onload = function (ev) {
          var img = preview.querySelector("img");
          img.src = String(ev.target.result);
          preview.querySelector("[data-logo-name]").textContent = file.name + " (local preview only)";
          preview.hidden = false;
        };
        reader.readAsDataURL(file);
      });
      var remove = SP.qs("[data-logo-remove]");
      if (remove) {
        remove.addEventListener("click", function () {
          logoInput.value = "";
          preview.hidden = true;
        });
      }
    }

    form.addEventListener("input", function (e) {
      if (e.target.name === "phone") e.target.value = e.target.value.replace(/\D/g, "").slice(0, 10);
      SP.clearFieldError(e.target);
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var ok = SP.validateForm(form, SP.rules([
        ["company", { fn: function (v) { return SP.validators.required(v) || "Enter your company or organisation."; } }],
        ["contact", { fn: function (v) { return SP.validators.name(v) || "Enter a contact person."; } }],
        ["phone", { fn: function (v) { return SP.validators.mobile(v) || "Enter a 10-digit Indian mobile number."; } }],
        ["email", { fn: function (v) { return SP.validators.email(v) || "Enter a valid email address."; } }]
      ]));
      if (!ok) {
        SP.ui.toast("Please check the highlighted fields.", "error");
        return;
      }

      var products = [];
      SP.qsa('input[name="bulk-product"]:checked', form).forEach(function (box) {
        var slug = box.value;
        var qtyInput = form.querySelector('[data-qty-for="' + slug + '"]');
        var qty = Number(qtyInput && qtyInput.value) || 1;
        var product = SP.getProduct(slug);
        if (product) products.push({ slug: slug, name: product.name, qty: qty });
      });

      if (!products.length) {
        SP.ui.toast("Select at least one product.", "error");
        if (holder) holder.scrollIntoView({ behavior: SP.prefersReducedMotion() ? "auto" : "smooth", block: "center" });
        return;
      }

      var record = {
        company: form.querySelector('[name="company"]').value.trim(),
        contact: form.querySelector('[name="contact"]').value.trim(),
        phone: SP.digits(form.querySelector('[name="phone"]').value),
        email: form.querySelector('[name="email"]').value.trim(),
        requiredBy: form.querySelector('[name="requiredBy"]').value,
        products: products,
        notes: form.querySelector('[name="notes"]').value.trim(),
        logoName: (logoInput.files && logoInput.files[0]) ? logoInput.files[0].name : ""
      };

      var botcheck = form.querySelector('[name="botcheck"]');
      if (botcheck && botcheck.checked) return;

      if (!cmsForms()) {
        showSuccess(SP.store.saveBulkEnquiry(record).ref, false);
        SP.ui.toast("Quotation request recorded.");
        return;
      }

      var submitBtn = form.querySelector('button[type="submit"]');
      var origLabel = submitBtn ? submitBtn.textContent : "";
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = "Sending\u2026"; }
      postEnquiry({
        kind: "bulk",
        name: record.contact,
        company: record.company,
        phone: record.phone,
        email: record.email,
        required_by: record.requiredBy,
        message: record.notes,
        logo_name: record.logoName,
        products: products.map(function (p) {
          var product = SP.getProduct(p.slug);
          return { name: p.name, sku: product ? product.sku : "", qty: p.qty };
        }),
        botcheck: false
      }).then(function (result) {
        SP.store.saveBulkEnquiry(record);
        showSuccess(result.ref, true);
        SP.ui.toast("Quotation request sent.");
      }, function (err) {
        if (err.fields && err.fields.contact === undefined && err.fields.name) err.fields.contact = err.fields.name;
        showFieldErrors(form, err.fields);
        SP.ui.toast(err.retry
          ? "We couldn't send your request just now. Please try again, or email or WhatsApp us."
          : err.message, "error");
      }).then(function () {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = origLabel; }
      });

      function showSuccess(ref, sent) {
        form.hidden = true;
        if (success) {
          success.hidden = false;
          success.innerHTML =
            '<div class="story-block">' +
            '<span class="eyebrow">Enquiry received</span>' +
            "<h2>Reference " + SP.esc(ref) + "</h2>" +
            '<p class="lead">Thank you, ' + SP.esc(record.contact) + ". We will prepare a quotation for " +
            SP.esc(record.company) + ".</p>" +
            '<div class="notice notice--success">' + (sent
              ? "Sent to the Foundation. A confirmation is on its way to " + SP.esc(record.email) + "."
              : "Saved in this browser.") + "</div>" +
            "<h3>Summary</h3>" +
            '<ul class="check-list muted">' +
            products.map(function (p) {
              return "<li>" + SP.esc(p.name) + " × " + p.qty + "</li>";
            }).join("") +
            (record.requiredBy ? "<li>Required by " + SP.esc(record.requiredBy) + "</li>" : "") +
            (record.logoName ? "<li>Logo file: " + SP.esc(record.logoName) + (sent ? " (reply to the confirmation email with the file attached)" : " (local only)") + "</li>" : "") +
            "</ul>" +
            '<div class="btn-row">' +
            '<a class="btn btn--primary" href="https://shop.swachhatapukare.com/shop.html">Back to the shop</a>' +
            '<a class="btn btn--secondary" href="contact.html">Contact us</a>' +
            "</div></div>";
          success.scrollIntoView({ behavior: SP.prefersReducedMotion() ? "auto" : "smooth", block: "center" });
        }
      }
    });
  }

  function init() {
    initContact();
    initDonate();
    initBulk();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})(window.SP);
