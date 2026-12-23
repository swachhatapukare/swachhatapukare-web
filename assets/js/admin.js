/* admin.js — Operations suite: Billing, Orders, Inventory, CMS, and Enquiries */

(function (SP) {
  "use strict";

  /* Live mode (published shop): sign-in and data come from WordPress /
     WooCommerce through SP.ops. Demo mode (local preview): sample data in
     this browser only. */
  var LIVE = !!(SP.ops && SP.ops.live());
  var currentTab = "overview";
  var ordersFilter = "all";
  var inventoryFilter = "all";
  var invCategoryFilter = "all";
  var enquiriesFilter = "all";

  // Elements
  var lockOverlay, lockForm, lockSub, lockHint, signinBtn;
  var lockAction = null;
  var navItems, panels, currentTitle;

  function init() {
    lockOverlay = document.getElementById("admin-lock-overlay");
    lockForm = document.getElementById("admin-lock-form");
    lockSub = document.getElementById("admin-lock-sub");
    lockHint = document.getElementById("admin-lock-hint");
    signinBtn = document.getElementById("admin-signin-btn");
    navItems = document.querySelectorAll("[data-admin-tab]");
    panels = document.querySelectorAll(".admin-panel");
    currentTitle = document.getElementById("admin-current-title");

    if (lockForm) {
      lockForm.addEventListener("submit", function (e) {
        e.preventDefault();
        if (lockAction) lockAction();
      });
    }
    if (LIVE) {
      checkSession();
    } else if (sessionStorage.getItem("sp_admin_auth") === "true") {
      unlock();
    } else {
      showLock({
        sub: "Local preview: the console uses sample data kept in this browser only.",
        button: "Open demo console \u2192",
        hint: "Demo mode \u2022 Nothing is saved to the store",
        action: function () {
          sessionStorage.setItem("sp_admin_auth", "true");
          sessionStorage.setItem("sp_admin_user", "demo");
          unlock();
        }
      });
    }

    // Bind tab switching
    navItems.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var tab = btn.getAttribute("data-admin-tab");
        switchTab(tab);
      });
    });

    // Sidebar Collapse / Expand Toggle
    var layoutEl = document.getElementById("admin-layout");
    var sidebarToggleBtn = document.getElementById("sidebar-toggle-btn");
    var topbarToggleBtn = document.getElementById("topbar-sidebar-toggle-btn");

    function toggleSidebar() {
      if (!layoutEl) return;
      var isCollapsed = layoutEl.classList.toggle("sidebar-collapsed");
      try {
        window.localStorage.setItem("sp_admin_sidebar_collapsed", isCollapsed ? "1" : "0");
      } catch (e) { /* ignore */ }
    }

    if (sidebarToggleBtn) {
      sidebarToggleBtn.addEventListener("click", toggleSidebar);
    }
    if (topbarToggleBtn) {
      topbarToggleBtn.addEventListener("click", toggleSidebar);
    }

    // Logout
    var logoutBtn = document.getElementById("admin-logout-btn");
    if (logoutBtn) {
      logoutBtn.addEventListener("click", function () {
        if (LIVE) {
          var sess = SP.ops.session();
          window.location.href = sess && sess.logout_url ? sess.logout_url : window.location.href;
          return;
        }
        sessionStorage.removeItem("sp_admin_auth");
        sessionStorage.removeItem("sp_admin_user");
        if (lockOverlay) {
          lockOverlay.style.display = "flex";
        } else {
          window.location.reload();
        }
        toast("Logged out successfully.", "info");
      });
    }

    // Modal Close buttons
    document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        closeAllModals();
      });
    });

    // Close modal on backdrop click
    document.querySelectorAll(".admin-modal-backdrop").forEach(function (backdrop) {
      backdrop.addEventListener("click", function (e) {
        if (e.target === backdrop) {
          closeAllModals();
        }
      });
    });

    // Close modal on Escape key
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" || e.keyCode === 27) {
        closeAllModals();
      }
    });

    // Always start with all modals closed
    closeAllModals();

    loadCustomCategories();
    refreshCategoryDropdowns();
    bindBillingActions();
    bindInventoryActions();
    bindCmsActions();
    bindEnquiryActions();
    bindBackupActions();
  }

  /* ------------------------------------------------------------ sign-in */
  function showLock(o) {
    if (lockSub && o.sub) lockSub.textContent = o.sub;
    if (signinBtn) {
      signinBtn.textContent = o.button || "";
      signinBtn.hidden = !o.button;
      signinBtn.disabled = !o.action;
    }
    if (lockHint && o.hint) lockHint.textContent = o.hint;
    lockAction = o.action || null;
    if (lockOverlay) lockOverlay.style.display = "flex";
  }

  function checkSession() {
    showLock({ sub: "Checking your sign-in\u2026", button: "Please wait\u2026" });
    SP.ops.loadSession().then(function () {
      unlock();
    }).catch(function (err) {
      var d = err.data || {};
      if (err.status === 401 && d.login_url) {
        showLock({
          sub: "Sign in with your Foundation staff account to manage Billing, Inventory, and CMS controls.",
          button: "Sign In to Console \u2192",
          hint: "Authorized personnel only \u2022 Two-factor sign-in",
          action: function () { window.location.href = d.login_url; }
        });
      } else if (err.status === 403 && d.logout_url) {
        showLock({
          sub: err.message,
          button: "Sign out \u2192",
          action: function () { window.location.href = d.logout_url; }
        });
      } else {
        showLock({
          sub: err.message || "Something went wrong.",
          button: "Try again \u2192",
          action: checkSession
        });
      }
    });
  }

  /* Live mode: read everything this account may see, then draw the tab */
  var liveLoaded = false;
  function loadLiveData() {
    var jobs = [];
    var failed = [];
    // Each part loads on its own: one that fails is named, the rest still show.
    var part = function (name, job) {
      jobs.push(job.catch(function (err) {
        if (err && (err.code === "spf_signed_out" || err.status === 401)) throw err;
        failed.push(name);
      }));
    };
    SP.opsData.useOrders(); // signed in: only the CMS's orders, never this browser's
    if (SP.ops.can("inventory")) part("products", SP.opsData.loadCatalog());
    if (SP.ops.can("orders")) part("orders", SP.opsData.loadOrders());
    if (SP.ops.can("content")) part("website content", SP.opsData.loadContent());
    if (SP.ops.can("enquiries")) {
      part("enquiries", SP.opsData.loadEnquiries({ status: "active" }));
      part("email status", SP.opsData.loadMailStatus());
    }
    if (currentTitle) currentTitle.textContent = "Loading\u2026";
    Promise.all(jobs).then(function () {
      if (failed.length) {
        toast("Couldn't load " + failed.join(", ") + " from the CMS. Reload the page to try again.", "error");
      }
      liveLoaded = true;
      bindPublish();
      refreshCategoryDropdowns();
      // A link from a notice email: admin.html?enquiry=123#enquiries
      var linked = Number(SP.param("enquiry")) || 0;
      if ((linked || window.location.hash === "#enquiries") && SP.ops.can("enquiries")) {
        switchTab("enquiries");
        if (linked) openEnquiry(linked);
        return;
      }
      switchTab(currentTab && currentTab !== "overview" ? currentTab : "overview");
    }).catch(liveError);
  }

  function liveError(err) {
    if (err && (err.code === "spf_signed_out" || err.status === 401)) {
      checkSession();
      return;
    }
    toast((err && err.message) || "Something went wrong. Please try again.", "error");
  }

  function savedToast(what) {
    toast(what + "." + SP.opsData.publishNote(), "success");
  }

  /* Disable a submit button while a save runs */
  function busy(form, on) {
    var btn = form && form.querySelector('[type="submit"]');
    if (!btn) return;
    if (on) { btn._label = btn.textContent; btn.textContent = "Saving\u2026"; btn.disabled = true; }
    else { btn.disabled = false; if (btn._label) btn.textContent = btn._label; }
  }

  function bindPublish() {
    var btn = document.getElementById("publish-now-btn");
    if (!btn || !LIVE || !(SP.ops.can("content") || SP.ops.can("inventory"))) return;
    btn.hidden = false;
    if (btn._bound) return;
    btn._bound = true;
    btn.addEventListener("click", function () {
      btn.disabled = true;
      SP.opsData.publishNow().then(function (st) {
        btn.disabled = false;
        if (st.last && st.last.ok) toast("Publishing started. The website updates in about 3\u20135 minutes.", "success");
        else toast("Publishing failed: " + ((st.last && st.last.error) || "unknown error"), "error");
      }).catch(function (err) { btn.disabled = false; liveError(err); });
    });
  }

  /* Hide the tabs this account can't use */
  function applyPermissions() {
    if (!LIVE) return;
    var areaOf = { billing: "orders", inventory: "inventory", cms: "content", enquiries: "enquiries", backup: "settings" };
    navItems.forEach(function (btn) {
      var area = areaOf[btn.getAttribute("data-admin-tab")];
      if (area && !SP.ops.can(area)) btn.hidden = true;
    });
  }

  function unlock() {
    if (lockOverlay) lockOverlay.style.display = "none";
    var sess = LIVE ? SP.ops.session() : null;
    var user = sess ? sess.user.name : (sessionStorage.getItem("sp_admin_user") || "demo");
    var badge = document.querySelector(".admin-sidebar__badge");
    if (badge) badge.textContent = (LIVE ? "" : "Demo \u2022 ") + user;
    applyPermissions();
    if (LIVE) {
      loadLiveData();
      return;
    }
    loadCustomCategories();
    refreshCategoryDropdowns();
    switchTab("overview");
  }

  function switchTab(tab) {
    currentTab = tab;
    navItems.forEach(function (b) {
      var match = b.getAttribute("data-admin-tab") === tab;
      b.classList.toggle("is-active", match);
    });

    panels.forEach(function (p) {
      var match = p.id === "panel-" + tab;
      p.classList.toggle("is-active", match);
    });

    var titles = {
      overview: "Dashboard Overview",
      billing: "Billing & Order Operations",
      inventory: "Inventory & Catalogue Control",
      cms: "Content Management (CMS)",
      enquiries: "Customer Enquiries & Bulk Leads",
      backup: "System Data & Backups"
    };
    if (currentTitle) currentTitle.textContent = titles[tab] || "Admin Console";

    // Refresh view
    if (tab === "overview") renderOverview();
    else if (tab === "billing") renderOrders();
    else if (tab === "inventory") renderInventory();
    else if (tab === "cms") renderCms();
    else if (tab === "enquiries") renderEnquiries();
  }

  /* ============================================================= 1. OVERVIEW */
  function renderOverview() {
    var orders = (SP.store && SP.store.getOrders()) || [];
    var products = (SP.products) || [];
    var posts = (SP.blog && SP.blog.getAllPosts()) || [];
    var enqs = (SP.store && SP.store.getEnquiries()) || [];
    var bulks = (SP.store && SP.store.getBulkEnquiries()) || [];

    // Calculate revenue
    var rev = orders.reduce(function (sum, o) {
      return sum + (Number(o.total) || 0);
    }, 0);

    var elRev = document.getElementById("kpi-revenue");
    var elOrders = document.getElementById("kpi-orders");
    var elStock = document.getElementById("kpi-inventory");
    var elPosts = document.getElementById("kpi-posts");
    var elLeads = document.getElementById("kpi-leads");

    if (elRev) elRev.textContent = SP.fmtINR ? SP.fmtINR(rev) : "₹" + rev;
    if (elOrders) elOrders.textContent = String(orders.length);
    if (elStock) elStock.textContent = String(products.length);
    if (elPosts) elPosts.textContent = String(posts.length);
    if (elLeads) {
      elLeads.textContent = LIVE
        ? String((SP.opsData.enquiries().counts || {}).active || 0)
        : String(enqs.length + bulks.length);
    }

    // Recent orders preview table (top 5)
    var recentOrdersTable = document.getElementById("overview-recent-orders");
    if (recentOrdersTable) {
      var recent = orders.slice(0, 5);
      if (!recent.length) {
        recentOrdersTable.innerHTML = '<tr><td colspan="5" class="text-center text-muted" style="padding: 2rem;">No orders recorded yet.</td></tr>';
      } else {
        recentOrdersTable.innerHTML = recent.map(function (o) {
          return (
            '<tr>' +
            '<td><strong class="font-mono">' + SP.esc(o.id) + '</strong></td>' +
            '<td>' + SP.esc(o.customer ? o.customer.name : "Guest") + '</td>' +
            '<td>' + SP.esc(o.placedAt ? new Date(o.placedAt).toLocaleDateString() : "") + '</td>' +
            '<td><span class="admin-badge admin-badge--' + getStatusBadgeClass(o.status || "processing") + '">' + SP.esc(statusLabel(o.status || "processing")) + '</span></td>' +
            '<td><strong>' + (SP.fmtINR ? SP.fmtINR(o.total) : "₹" + o.total) + '</strong></td>' +
            '</tr>'
          );
        }).join("");
      }
    }
  }

  /* ==================================================== 2. BILLING & ORDERS */
  function renderOrders() {
    var all = (SP.store && SP.store.getOrders()) || [];
    var aliases = { delivered: "completed", "out-for-delivery": "shipped" };
    var filtered = all.filter(function (o) {
      if (ordersFilter === "all") return true;
      var st = (o.status || "processing").toLowerCase();
      return (aliases[st] || st) === ordersFilter;
    });

    var countEl = document.getElementById("orders-count");
    if (countEl) countEl.textContent = String(filtered.length);

    var tbody = document.getElementById("orders-table-body");
    if (!tbody) return;

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="8" class="text-center text-muted" style="padding: 3rem;">No orders found matching this filter.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (order) {
      var dateStr = order.placedAt ? new Date(order.placedAt).toLocaleDateString() : "—";
      var itemsCount = (order.items || []).reduce(function (acc, it) { return acc + (it.qty || 1); }, 0);
      var status = order.status || "processing";
      var payStatus = (order.payment && order.payment.status) || "due_on_delivery";

      return (
        '<tr>' +
        '<td><strong class="font-mono">' + SP.esc(order.id) + '</strong></td>' +
        '<td>' + SP.esc(dateStr) + '</td>' +
        '<td><strong>' + SP.esc(order.customer ? order.customer.name : "Guest") + '</strong><br><span class="text-xs text-muted">' + SP.esc(order.customer ? order.customer.phone : "") + '</span></td>' +
        '<td>' + itemsCount + ' items</td>' +
        '<td><span class="admin-badge admin-badge--' + (payStatus === "paid" ? "success" : "warning") + '">' + SP.esc(payStatus.replace(/_/g, " ")) + '</span></td>' +
        '<td><span class="admin-badge admin-badge--' + getStatusBadgeClass(status) + '">' + SP.esc(statusLabel(status)) + '</span></td>' +
        '<td><strong>' + (SP.fmtINR ? SP.fmtINR(order.total) : "₹" + order.total) + '</strong></td>' +
        '<td class="td-actions">' +
        '<div class="adm-table-actions">' +
        '<button class="adm-icon-btn" data-view-order="' + SP.esc(order.id) + '" title="Manage Order & Fulfillment" aria-label="Manage Order">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>' +
        '</button>' +
        '<a class="adm-icon-btn" href="' + SP.esc(invoiceLink(order)) + '" target="_blank" title="Print Official Invoice" aria-label="Print Invoice">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>' +
        '</a>' +
        '</div>' +
        '</td>' +
        '</tr>'
      );
    }).join("");

    // Bind view buttons
    tbody.querySelectorAll("[data-view-order]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-view-order");
        openOrderModal(id);
      });
    });
  }

  function bindBillingActions() {
    // Filter pills
    document.querySelectorAll("[data-orders-filter]").forEach(function (pill) {
      pill.addEventListener("click", function () {
        document.querySelectorAll("[data-orders-filter]").forEach(function (p) { p.classList.remove("is-active"); });
        pill.classList.add("is-active");
        ordersFilter = pill.getAttribute("data-orders-filter");
        renderOrders();
      });
    });

    // Export CSV
    var exportBtn = document.getElementById("orders-export-csv");
    if (exportBtn) {
      exportBtn.addEventListener("click", function () {
        var orders = (SP.store && SP.store.getOrders()) || [];
        if (!orders.length) {
          toast("No orders to export.", "error");
          return;
        }
        var csv = "Order ID,Date,Customer Name,Phone,Email,Items Count,Total,Payment Method,Payment Status,Order Status\n";
        orders.forEach(function (o) {
          var c = o.customer || {};
          var itemsCount = (o.items || []).reduce(function (acc, it) { return acc + (it.qty || 1); }, 0);
          csv += [
            o.id,
            o.placedAt || "",
            '"' + (c.name || "").replace(/"/g, '""') + '"',
            c.phone || "",
            c.email || "",
            itemsCount,
            o.total || 0,
            (o.payment && o.payment.method) || "",
            (o.payment && o.payment.status) || "",
            o.status || "processing"
          ].join(",") + "\n";
        });
        downloadBlob(csv, "swachhatapukare_orders.csv", "text/csv;charset=utf-8;");
        toast("Orders CSV exported successfully.");
      });
    }

    // Order Modal Form submission
    var statusSelect = document.getElementById("order-status-select");
    var saveStatusBtn = document.getElementById("save-order-status-btn");
    if (saveStatusBtn && statusSelect) {
      saveStatusBtn.addEventListener("click", function () {
        var orderId = saveStatusBtn.getAttribute("data-order-id");
        var newStatus = statusSelect.value;
        if (LIVE) {
          var order = SP.store.getOrder(orderId);
          if (!order) return;
          saveStatusBtn.disabled = true;
          SP.opsData.updateOrder(order, {
            status: newStatus,
            courier: document.getElementById("order-courier").value.trim(),
            awb: document.getElementById("order-awb").value.trim(),
            tracking_url: document.getElementById("order-tracking-url").value.trim()
          }).then(function (o) {
            saveStatusBtn.disabled = false;
            toast("Order " + o.id + " saved: " + statusLabel(o.status) + (o.invoiceNo ? " \u00b7 invoice " + o.invoiceNo : ""));
            closeAllModals();
            renderOrders();
            renderOverview();
          }).catch(function (err) { saveStatusBtn.disabled = false; liveError(err); });
          return;
        }
        if (orderId && SP.store && SP.store.updateOrder) {
          SP.store.updateOrder(orderId, { status: newStatus });
          toast("Order " + orderId + " updated to " + newStatus);
          closeAllModals();
          renderOrders();
          renderOverview();
        }
      });
    }
  }

  function openOrderModal(id) {
    var order = SP.store.getOrder(id);
    if (!order) return;

    var modal = document.getElementById("order-detail-modal");
    if (!modal) return;

    document.getElementById("modal-order-id").textContent = order.id;
    document.getElementById("modal-order-date").textContent = order.placedAt ? new Date(order.placedAt).toLocaleString() : "";
    document.getElementById("modal-order-customer").textContent = (order.customer && order.customer.name) || "Guest";
    document.getElementById("modal-order-phone").textContent = (order.customer && order.customer.phone) || "—";
    document.getElementById("modal-order-email").textContent = (order.customer && order.customer.email) || "—";
    
    var addr = order.address || {};
    document.getElementById("modal-order-address").textContent = [addr.line1, addr.line2, addr.city, addr.state, addr.pincode].filter(Boolean).join(", ") || "—";

    var itemsBody = document.getElementById("modal-order-items");
    if (itemsBody) {
      itemsBody.innerHTML = (order.items || []).map(function (it) {
        return (
          '<tr>' +
          '<td><strong>' + SP.esc(it.name) + '</strong><br><span class="text-xs text-muted">' + SP.esc(it.sku) + '</span></td>' +
          '<td>' + (SP.fmtINR ? SP.fmtINR(it.unit) : "₹" + it.unit) + '</td>' +
          '<td>' + it.qty + '</td>' +
          '<td><strong>' + (SP.fmtINR ? SP.fmtINR(it.lineTotal) : "₹" + it.lineTotal) + '</strong></td>' +
          '</tr>'
        );
      }).join("");
    }

    document.getElementById("modal-order-subtotal").textContent = SP.fmtINR ? SP.fmtINR(order.subtotal) : "₹" + order.subtotal;
    document.getElementById("modal-order-shipping").textContent = SP.fmtINR ? SP.fmtINR(order.shipping) : "₹" + order.shipping;
    document.getElementById("modal-order-total").textContent = SP.fmtINR ? SP.fmtINR(order.total) : "₹" + order.total;

    var statusSelect = document.getElementById("order-status-select");
    if (statusSelect) statusSelect.value = order.status === "delivered" ? "completed" : (order.status || "processing");

    var saveBtn = document.getElementById("save-order-status-btn");
    if (saveBtn) saveBtn.setAttribute("data-order-id", order.id);

    var invLink = document.getElementById("modal-invoice-link");
    if (invLink) invLink.href = invoiceLink(order);

    var ship = order.shipment || {};
    var shipBox = document.getElementById("modal-order-shipment");
    if (shipBox) shipBox.hidden = !LIVE;
    ["courier", "awb", "tracking_url"].forEach(function (k) {
      var input = document.getElementById("order-" + k.replace("_", "-"));
      if (input) input.value = ship[k] || "";
    });

    openModal(modal);
  }

  /* ==================================================== 3. INVENTORY & CATEGORIES */
  var lastSelectedCategory = "";

  function normalizeCategory(raw) {
    if (!raw) return null;
    if (typeof raw === "string") {
      var trimmed = raw.trim();
      if (!trimmed) return null;
      return {
        name: trimmed,
        slug: trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
        tint: "--c-cat-office"
      };
    }
    if (typeof raw === "object" && raw.name) {
      var n = String(raw.name).trim();
      if (!n) return null;
      return {
        name: n,
        slug: raw.slug || n.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, ""),
        tint: raw.tint || "--c-cat-office"
      };
    }
    return null;
  }

  function loadCustomCategories() {
    if (LIVE) return;
    try {
      var custom = JSON.parse(window.localStorage.getItem("sp_custom_categories") || "[]");
      if (Array.isArray(custom)) {
        custom.forEach(function (raw) {
          var cat = normalizeCategory(raw);
          if (cat && !SP.config.CATEGORIES.some(function (c) { return (c.name || "").toLowerCase() === cat.name.toLowerCase(); })) {
            SP.config.CATEGORIES.push(cat);
          }
        });
      }
    } catch (e) { /* ignore */ }
  }

  function refreshCategoryDropdowns() {
    loadCustomCategories();
    var categories = (SP.categories && SP.categories()) || SP.config.CATEGORIES || [];

    var seen = {};
    var uniqueCategories = [];
    categories.forEach(function (c) {
      var cat = normalizeCategory(c);
      if (cat && !seen[cat.name.toLowerCase()]) {
        seen[cat.name.toLowerCase()] = true;
        uniqueCategories.push(cat);
      }
    });

    // 1. Product Modal category selector (#prod-category)
    var prodCat = document.getElementById("prod-category");
    if (prodCat) {
      var currentVal = prodCat.value;
      prodCat.innerHTML = uniqueCategories.map(function (c) {
        return '<option value="' + SP.esc(c.name) + '">' + SP.esc(c.name) + '</option>';
      }).join("");

      var matchedIndex = -1;
      if (lastSelectedCategory) {
        for (var i = 0; i < prodCat.options.length; i++) {
          if (prodCat.options[i].value.toLowerCase() === lastSelectedCategory.toLowerCase()) {
            matchedIndex = i;
            break;
          }
        }
      }
      if (matchedIndex === -1 && currentVal) {
        for (var j = 0; j < prodCat.options.length; j++) {
          if (prodCat.options[j].value.toLowerCase() === currentVal.toLowerCase()) {
            matchedIndex = j;
            break;
          }
        }
      }
      if (matchedIndex >= 0) {
        prodCat.selectedIndex = matchedIndex;
      }
    }

    // 2. Inventory panel category filter
    var filterCat = document.getElementById("inv-category-filter");
    if (filterCat) {
      var currentFilter = filterCat.value || invCategoryFilter || "all";
      var counts = {};
      (SP.products || []).forEach(function (p) {
        if (p.category) counts[p.category] = (counts[p.category] || 0) + 1;
      });

      var options = '<option value="all">All Categories (' + (SP.products || []).length + ')</option>';
      options += uniqueCategories.map(function (c) {
        var cnt = counts[c.name] || 0;
        return '<option value="' + SP.esc(c.name) + '">' + SP.esc(c.name) + ' (' + cnt + ')</option>';
      }).join("");

      filterCat.innerHTML = options;
      filterCat.value = currentFilter;
    }
  }

  /* Convert any uploaded image file (JPG, PNG, GIF, BMP, etc.) into optimized WebP */
  function convertFileToWebP(file, maxDim, quality, onDone) {
    if (!file) return;
    maxDim = maxDim || 1200;
    quality = quality != null ? quality : 0.82;

    var reader = new FileReader();
    reader.onload = function (e) {
      var img = new Image();
      img.onload = function () {
        var w = img.width;
        var h = img.height;

        if (w > maxDim || h > maxDim) {
          if (w > h) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
        }

        var canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        var ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);

        var webpDataUrl = canvas.toDataURL("image/webp", quality);
        var isWebp = webpDataUrl.indexOf("data:image/webp") === 0;
        var sizeBytes = Math.round((webpDataUrl.length * 3) / 4);
        var sizeKb = Math.round(sizeBytes / 1024);

        onDone(webpDataUrl, {
          isWebp: isWebp,
          format: isWebp ? "WebP" : "Optimized",
          width: w,
          height: h,
          sizeKb: sizeKb,
          originalName: file.name
        });
      };
      img.onerror = function () {
        var rawUrl = e.target.result;
        var sizeKb = Math.round(file.size / 1024);
        onDone(rawUrl, { isWebp: false, format: "Original", sizeKb: sizeKb, originalName: file.name });
      };
      img.src = e.target.result;
    };
    reader.onerror = function () {
      toast("Error reading image file.", "error");
    };
    reader.readAsDataURL(file);
  }

  function renderInventory() {
    var products = SP.products || [];

    // Calculate full stock statistics
    var totalStockUnits = 0;
    var lowStockCount = 0;
    var outOfStockCount = 0;
    var categoriesMap = {};

    products.forEach(function (p) {
      if (LIVE && p.stock_qty == null) { // stock not tracked in WooCommerce
        if (p.stock_status === "outofstock") outOfStockCount++;
        if (p.category) categoriesMap[p.category] = true;
        return;
      }
      var q = p.stock_qty != null ? p.stock_qty : 25;
      totalStockUnits += q;
      if (q <= 0 || p.stock_status === "outofstock") {
        outOfStockCount++;
      } else if (q <= 5) {
        lowStockCount++;
      }
      if (p.category) categoriesMap[p.category] = true;
    });

    var elStockUnits = document.getElementById("inv-kpi-stock-units");
    var elLowCount = document.getElementById("inv-kpi-low-count");
    var elOutCount = document.getElementById("inv-kpi-out-count");
    var elTotalSkus = document.getElementById("inv-kpi-total-skus");
    var elCatsMeta = document.getElementById("inv-kpi-categories-meta");

    if (elStockUnits) elStockUnits.textContent = totalStockUnits.toLocaleString();
    if (elLowCount) elLowCount.textContent = String(lowStockCount);
    if (elOutCount) elOutCount.textContent = String(outOfStockCount);
    if (elTotalSkus) elTotalSkus.textContent = String(products.length);
    if (elCatsMeta) elCatsMeta.textContent = "Across " + Object.keys(categoriesMap).length + " categories";

    // Filter products
    var filtered = products.filter(function (p) {
      var qty = p.stock_qty != null ? p.stock_qty : (LIVE ? (p.stock_status === "outofstock" ? 0 : 999) : 25);
      var matchesStatus = true;
      if (inventoryFilter === "low") matchesStatus = (qty <= 5 && qty > 0);
      else if (inventoryFilter === "out") matchesStatus = (qty <= 0 || p.stock_status === "outofstock");
      else if (inventoryFilter === "in") matchesStatus = (qty > 5);

      var matchesCat = true;
      if (invCategoryFilter && invCategoryFilter !== "all") {
        matchesCat = (p.category === invCategoryFilter);
      }

      return matchesStatus && matchesCat;
    });

    var countEl = document.getElementById("inventory-count");
    if (countEl) countEl.textContent = String(filtered.length);

    var tbody = document.getElementById("inventory-table-body");
    if (!tbody) return;

    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding: 3rem;">No products found matching these filters.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (prod) {
      var untracked = LIVE && prod.stock_qty == null;
      var qty = prod.stock_qty != null ? prod.stock_qty : (untracked ? 0 : 25); // demo: default healthy stock
      var isLow = !untracked && qty <= 5 && qty > 0;
      var isOut = (!untracked && qty <= 0) || prod.stock_status === "outofstock";
      var badgeClass = isOut ? "danger" : (isLow ? "warning" : (untracked ? "muted" : "success"));
      var badgeLabel = isOut ? "Out of Stock" : (isLow ? "Low Stock (" + qty + ")" : (untracked ? "Not tracked" : "In Stock (" + qty + ")"));

      var imgUrl = SP.productImage(prod, 1);
      return (
        '<tr>' +
        '<td><strong class="font-mono">' + SP.esc(prod.sku) + '</strong></td>' +
        '<td>' +
        '  <div style="display:flex;align-items:center;gap:0.75rem;cursor:pointer;" data-edit-prod="' + prod.id + '" title="Click to edit product and change photo">' +
        '    <div style="position:relative;width:44px;height:44px;flex-shrink:0;">' +
        '      <img src="' + SP.esc(imgUrl) + '" alt="' + SP.esc(prod.name) + '" style="width:44px;height:44px;border-radius:6px;object-fit:cover;border:1px solid var(--adm-border);background:#F1F5F9;" onerror="this.onerror=null;this.src=\'assets/logo-full.png\';">' +
        '    </div>' +
        '    <div>' +
        '      <div style="font-weight:600;color:var(--adm-text);">' + SP.esc(prod.name) + '</div>' +
        '      <div class="text-xs text-muted font-mono">' + SP.esc(prod.dimensions || "") + '</div>' +
        '    </div>' +
        '  </div>' +
        '</td>' +
        '<td><span class="admin-badge admin-badge--muted">' + SP.esc(prod.category) + '</span></td>' +
        '<td><strong>₹' + (SP.hasVariant(prod) ? SP.minPrice(prod) + "+" : prod.price) + '</strong>' +
        (LIVE && prod.status && prod.status !== "publish" ? ' <span class="admin-badge admin-badge--muted">' + SP.esc(prod.status) + '</span>' : '') + '</td>' +
        '<td>' +
        '<div style="display:inline-flex;align-items:center;gap:0.4rem;">' +
        '<button class="btn btn--outline btn--xs" data-stock-mod="' + prod.id + '" data-delta="-1" aria-label="Decrease stock">-</button>' +
        '<span style="min-width: 2.2rem; text-align: center; font-weight: 600;">' + (untracked ? "\u2014" : qty) + '</span>' +
        '<button class="btn btn--outline btn--xs" data-stock-mod="' + prod.id + '" data-delta="1" aria-label="Increase stock">+</button>' +
        '</div>' +
        '</td>' +
        '<td><span class="admin-badge admin-badge--' + badgeClass + '">' + badgeLabel + '</span></td>' +
        '<td class="td-actions">' +
        '<div class="adm-table-actions">' +
        '<button class="btn btn--outline btn--xs" data-edit-prod="' + prod.id + '" style="display:inline-flex;align-items:center;gap:4px;" title="Edit product information and photo">' +
        '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>' +
        '<span>Edit / Photo</span>' +
        '</button>' +
        '</div>' +
        '</td>' +
        '</tr>'
      );
    }).join("");

    // Bind stock modifier buttons
    tbody.querySelectorAll("[data-stock-mod]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = Number(btn.getAttribute("data-stock-mod"));
        var delta = Number(btn.getAttribute("data-delta"));
        modifyStock(id, delta);
      });
    });

    // Bind edit buttons
    tbody.querySelectorAll("[data-edit-prod]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = Number(btn.getAttribute("data-edit-prod"));
        openProductModal(id);
      });
    });
  }

  function modifyStock(prodId, delta) {
    var prod = SP.products.find(function (p) { return p.id === prodId; });
    if (!prod) return;
    if (LIVE) {
      var target = Math.max(0, (prod.stock_qty || 0) + delta);
      SP.opsData.setStock(prodId, target).then(function (p) {
        renderInventory();
        toast(p.name + " stock set to " + p.stock_qty);
      }).catch(liveError);
      return;
    }
    var current = prod.stock_qty != null ? prod.stock_qty : 25;
    var next = Math.max(0, current + delta);
    prod.stock_qty = next;
    prod.stock_status = next > 0 ? "instock" : "outofstock";

    persistProductChange(prod);
    renderInventory();
    renderOverview();
    toast(prod.name + " stock adjusted to " + next);
  }

  function persistProductChange(product) {
    try {
      var custom = JSON.parse(window.localStorage.getItem("sp_custom_products") || "[]");
      var idx = custom.findIndex(function (p) { return p.id === product.id; });
      if (idx !== -1) custom[idx] = product;
      else custom.push(product);
      window.localStorage.setItem("sp_custom_products", JSON.stringify(custom));
    } catch (e) { /* ignore */ }
  }

  function closeAllDropdowns() {
    document.querySelectorAll(".admin-dropdown-menu").forEach(function (m) {
      m.style.display = "none";
    });
    document.querySelectorAll("[aria-haspopup=true]").forEach(function (b) {
      b.setAttribute("aria-expanded", "false");
    });
  }

  function bindInventoryActions() {
    // Inventory filter pills
    document.querySelectorAll("[data-inv-filter]").forEach(function (pill) {
      pill.addEventListener("click", function () {
        document.querySelectorAll("[data-inv-filter]").forEach(function (p) { p.classList.remove("is-active"); });
        pill.classList.add("is-active");
        inventoryFilter = pill.getAttribute("data-inv-filter");
        renderInventory();
      });
    });

    // Category filter dropdown
    var filterCat = document.getElementById("inv-category-filter");
    if (filterCat) {
      filterCat.addEventListener("change", function () {
        invCategoryFilter = filterCat.value;
        renderInventory();
      });
    }

    // Dropdown toggles for "+ Add New"
    function setupDropdown(triggerId, menuId) {
      var btn = document.getElementById(triggerId);
      var menu = document.getElementById(menuId);
      if (!btn || !menu) return;

      btn.addEventListener("click", function (e) {
        e.stopPropagation();
        var isOpen = menu.style.display === "block";
        closeAllDropdowns();
        if (!isOpen) {
          menu.style.display = "block";
          btn.setAttribute("aria-expanded", "true");
        }
      });
    }

    setupDropdown("add-new-btn", "add-new-menu");
    setupDropdown("inv-add-new-btn", "inv-add-new-menu");

    // Close dropdowns on outside click
    document.addEventListener("click", function (e) {
      if (!e.target.closest(".admin-dropdown-wrap")) {
        closeAllDropdowns();
      }
    });

    // "Product" option handlers
    ["add-new-opt-product", "inv-opt-product"].forEach(function (id) {
      var btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener("click", function () {
          closeAllDropdowns();
          openProductModal(null);
        });
      }
    });

    // "Category" option handlers
    ["add-new-opt-category", "inv-opt-category"].forEach(function (id) {
      var btn = document.getElementById(id);
      if (btn) {
        btn.addEventListener("click", function () {
          closeAllDropdowns();
          openCategoryModal();
        });
      }
    });

    // Quick Add Category button inside Product Modal
    var quickCatBtn = document.getElementById("prod-quick-cat-btn");
    if (quickCatBtn) {
      quickCatBtn.addEventListener("click", function () {
        var catName = prompt("Enter new category name (e.g. Eco Gift Hampers, Storage Baskets):");
        if (!catName || !catName.trim()) return;
        catName = catName.trim();

        if (LIVE) {
          SP.opsData.createCategory(catName).then(function (cat) {
            lastSelectedCategory = cat.name;
            refreshCategoryDropdowns();
            var sel = document.getElementById("prod-category");
            if (sel) sel.value = cat.name;
            toast("Category '" + cat.name + "' created and selected!");
          }).catch(liveError);
          return;
        }

        var existing = (SP.categories && SP.categories()) || SP.config.CATEGORIES || [];
        var found = existing.find(function (c) { return (c.name || "").toLowerCase() === catName.toLowerCase(); });
        if (!found) {
          var slug = catName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "cat-" + Date.now();
          var newCat = { name: catName, slug: slug, tint: "--c-cat-office" };
          SP.config.CATEGORIES.push(newCat);
          try {
            var custom = JSON.parse(window.localStorage.getItem("sp_custom_categories") || "[]");
            custom.push(newCat);
            window.localStorage.setItem("sp_custom_categories", JSON.stringify(custom));
          } catch (e) { /* ignore */ }
        }

        lastSelectedCategory = catName;
        refreshCategoryDropdowns();
        var catSelect = document.getElementById("prod-category");
        if (catSelect) {
          for (var k = 0; k < catSelect.options.length; k++) {
            if (catSelect.options[k].value.toLowerCase() === catName.toLowerCase()) {
              catSelect.selectedIndex = k;
              break;
            }
          }
        }
        toast("Category '" + catName + "' created and selected!");
      });
    }

    // Save Product Form
    var form = document.getElementById("product-form");
    if (form) {
      form.addEventListener("submit", function (e) {
        e.preventDefault();
        var id = document.getElementById("prod-id").value;
        var sku = document.getElementById("prod-sku").value.trim();
        var name = document.getElementById("prod-name").value.trim();
        var category = document.getElementById("prod-category").value;
        var price = Number(document.getElementById("prod-price").value) || 0;
        var stock = Number(document.getElementById("prod-stock").value) || 0;
        var dimensions = document.getElementById("prod-dimensions").value.trim();
        var desc = document.getElementById("prod-desc").value.trim();
        var image = (document.getElementById("prod-image") && document.getElementById("prod-image").value.trim()) || "";

        if (LIVE) {
          if (!name || !sku || !category) { toast("Name, SKU and category are required.", "error"); return; }
          busy(form, true);
          SP.opsData.saveProduct({
            id: id, sku: sku, name: name, category: category, price: price, stock: stock,
            dimensions: dimensions, description: desc, image: image,
            hsn: (document.getElementById("prod-hsn") || {}).value || ""
          }).then(function (p) {
            busy(form, false);
            closeAllModals();
            refreshCategoryDropdowns();
            renderInventory();
            toast((id ? "Saved " : "Added ") + p.name + ". The shop updates in a few minutes.");
          }).catch(function (err) { busy(form, false); liveError(err); });
          return;
        }

        if (id) {
          // Editing existing
          var prod = SP.products.find(function (p) { return p.id === Number(id); });
          if (prod) {
            prod.sku = sku;
            prod.name = name;
            prod.category = category;
            prod.price = price;
            prod.stock_qty = stock;
            prod.stock_status = stock > 0 ? "instock" : "outofstock";
            prod.dimensions = dimensions;
            prod.description = desc;
            if (image) prod.image = image;
            persistProductChange(prod);
            toast("Product updated successfully.");
          }
        } else {
          // New product
          var newId = Date.now();
          var slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
          var newProd = {
            id: newId,
            sku: sku || "SP-" + Date.now().toString().slice(-4),
            name: name,
            slug: slug,
            category: category,
            price: price,
            stock_qty: stock,
            stock_status: stock > 0 ? "instock" : "outofstock",
            dimensions: dimensions,
            description: desc,
            short_description: desc.slice(0, 100),
            image: image,
            featured: false,
            tags: ["Handcrafted", "Water Hyacinth"]
          };
          SP.products.push(newProd);
          persistProductChange(newProd);
          toast("New product added to catalog.");
        }

        closeAllModals();
        refreshCategoryDropdowns();
        renderInventory();
        renderOverview();
      });
    }

    // Category Modal Form setup
    var catForm = document.getElementById("category-form");
    if (catForm) {
      catForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var catNameInput = document.getElementById("cat-name");
        var name = (catNameInput && catNameInput.value ? catNameInput.value : "").trim();
        if (!name) return;

        var existing = (SP.categories && SP.categories()) || SP.config.CATEGORIES || [];
        if (existing.some(function (c) { return (c.name || "").toLowerCase() === name.toLowerCase(); })) {
          toast("Category '" + name + "' already exists.", "error");
          return;
        }

        if (LIVE) {
          busy(catForm, true);
          SP.opsData.createCategory(name).then(function (cat) {
            busy(catForm, false);
            closeAllModals();
            lastSelectedCategory = cat.name;
            refreshCategoryDropdowns();
            renderInventory();
            toast("Category '" + cat.name + "' saved.", "success");
          }).catch(function (err) { busy(catForm, false); liveError(err); });
          return;
        }

        var slug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "cat-" + Date.now();
        var newCat = { name: name, slug: slug, tint: "--c-cat-office" };

        // 1. Add to in-memory SP.config.CATEGORIES
        SP.config.CATEGORIES.push(newCat);

        // 2. Persist to localStorage
        try {
          var custom = JSON.parse(window.localStorage.getItem("sp_custom_categories") || "[]");
          if (!custom.some(function (c) {
            var cName = typeof c === "string" ? c : (c.name || "");
            return cName.toLowerCase() === name.toLowerCase();
          })) {
            custom.push(newCat);
            window.localStorage.setItem("sp_custom_categories", JSON.stringify(custom));
          }
        } catch (err) { /* ignore */ }

        // 3. Close modal & show toast
        closeAllModals();
        toast("Category '" + name + "' saved successfully!", "success");

        // 4. Remember as active category so it auto-selects in Product modal
        lastSelectedCategory = name;
        invCategoryFilter = "all";

        // 5. Refresh dropdowns and inventory view (keep all items visible)
        refreshCategoryDropdowns();
        var filterEl = document.getElementById("inv-category-filter");
        if (filterEl) filterEl.value = "all";
        renderInventory();

        // 6. Convenience: Ask if they want to add a product in this category now
        setTimeout(function () {
          if (confirm("Category '" + name + "' created successfully! Would you like to add a product under this category now?")) {
            openProductModal(null);
          }
        }, 150);
      });
    }
  }

  function openCategoryModal() {
    var modal = document.getElementById("category-modal");
    if (!modal) return;
    var nameInput = document.getElementById("cat-name");
    if (nameInput) {
      nameInput.value = "";
      setTimeout(function () { nameInput.focus(); }, 60);
    }
    openModal(modal);
  }

  function openProductModal(prodId) {
    refreshCategoryDropdowns();

    var modal = document.getElementById("product-modal");
    if (!modal) return;

    var titleEl = document.getElementById("product-modal-title");
    var idInput = document.getElementById("prod-id");
    var skuInput = document.getElementById("prod-sku");
    var nameInput = document.getElementById("prod-name");
    var catInput = document.getElementById("prod-category");
    var priceInput = document.getElementById("prod-price");
    var stockInput = document.getElementById("prod-stock");
    var dimInput = document.getElementById("prod-dimensions");
    var descInput = document.getElementById("prod-desc");
    var imgInput = document.getElementById("prod-image");
    var imgPreview = document.getElementById("prod-photo-preview");
    var imgPh = document.getElementById("prod-photo-ph");

    function updatePreview(src) {
      if (imgPreview && imgPh) {
        if (src) {
          imgPreview.src = src;
          imgPreview.style.display = "block";
          imgPh.style.display = "none";
        } else {
          imgPreview.src = "";
          imgPreview.style.display = "none";
          imgPh.style.display = "block";
        }
      }
    }

    if (prodId) {
      var prod = SP.products.find(function (p) { return p.id === prodId; });
      if (!prod) return;
      titleEl.textContent = "Edit Product: " + prod.name;
      idInput.value = prod.id;
      skuInput.value = prod.sku;
      nameInput.value = prod.name;
      if (catInput) catInput.value = prod.category;
      priceInput.value = prod.price;
      var perVariant = SP.hasVariant(prod);
      priceInput.disabled = perVariant;
      priceInput.title = perVariant ? "This product has variants; their prices are set in WooCommerce \u2192 Products." : "";
      stockInput.value = prod.stock_qty != null ? prod.stock_qty : (LIVE ? 0 : 25);
      dimInput.value = prod.dimensions || "";
      var hsnEdit = document.getElementById("prod-hsn");
      if (hsnEdit) hsnEdit.value = prod.hsn || "";
      descInput.value = prod.description || "";
      var existingImg = SP.productImage(prod, 1);
      if (imgInput) imgInput.value = prod.image || "";
      updatePreview(existingImg);
    } else {
      titleEl.textContent = "Add New Handcrafted Product";
      idInput.value = "";
      skuInput.value = "SP-OE-" + Math.floor(100 + Math.random() * 900);
      nameInput.value = "";
      if (catInput) {
        if (lastSelectedCategory && Array.from(catInput.options).some(function (o) { return o.value.toLowerCase() === lastSelectedCategory.toLowerCase(); })) {
          catInput.value = lastSelectedCategory;
        } else if (invCategoryFilter && invCategoryFilter !== "all" && Array.from(catInput.options).some(function (o) { return o.value === invCategoryFilter; })) {
          catInput.value = invCategoryFilter;
        } else if (catInput.options && catInput.options.length) {
          catInput.selectedIndex = 0;
        }
      }
      priceInput.disabled = false;
      priceInput.title = "";
      priceInput.value = 250;
      stockInput.value = 20;
      dimInput.value = '10" x 8"';
      var hsnNew = document.getElementById("prod-hsn");
      if (hsnNew) hsnNew.value = "";
      descInput.value = "";
      if (imgInput) imgInput.value = "";
      updatePreview("");
    }

    // Bind image file picker once - converts ANY image format to WebP
    var photoFile = document.getElementById("prod-photo-file");
    if (photoFile && !photoFile._bound) {
      photoFile._bound = true;
      photoFile.addEventListener("change", function () {
        var file = photoFile.files && photoFile.files[0];
        if (file) {
          var statusEl = document.getElementById("prod-photo-status");
          if (statusEl) statusEl.textContent = "Converting image to WebP format...";
          convertFileToWebP(file, 1200, 0.82, function (webpDataUrl, meta) {
            if (imgInput) imgInput.value = webpDataUrl;
            updatePreview(webpDataUrl);
            if (statusEl) {
              statusEl.innerHTML = '<span style="color:#10B981;font-weight:600;">&check; Auto-converted to ' + meta.format + ' (' + meta.sizeKb + ' KB)</span>';
            }
            toast("Product image converted to WebP (" + meta.sizeKb + " KB)!");
          });
        }
      });
    }

    if (imgInput && !imgInput._bound) {
      imgInput._bound = true;
      imgInput.addEventListener("input", function () {
        updatePreview(imgInput.value.trim());
      });
    }

    openModal(modal);
  }

  /* ========================================================== 4. CMS PANEL */
  var CMS_PAGES = [
    { key: "home", name: "Home", file: "index.html", category: "Core", desc: "Main landing page, hero mission statement, and pillar overview." },
    { key: "about", name: "About Us", file: "about.html", category: "Core", desc: "Foundation background, vision, team, and story." },
    { key: "water-hyacinth", name: "Water Hyacinth Craft", file: "water-hyacinth.html", category: "Initiative", desc: "Ecological upcycling, women artisan empowerment, and product craft." },
    { key: "river-cleaning", name: "River Cleaning Drives", file: "river-cleaning.html", category: "Initiative", desc: "Weekly Subarnarekha & Kharkai cleanup campaigns and community drives." },
    { key: "solar-power", name: "Solar Power Systems", file: "solar-power.html", category: "Initiative", desc: "Rooftop and micro-grid renewable solar energy installations." },
    { key: "sewage-treatment", name: "Sewage Treatment (STP)", file: "sewage-treatment.html", category: "Initiative", desc: "Decentralized Johkasou STP wastewater recovery technology." },
    { key: "rural-smart-village-centres", name: "Rural Smart Village Centres", file: "rural-smart-village-centres.html", category: "Initiative", desc: "Decentralized rural innovation, artisan workshops, and sustainable village hubs." },
    { key: "tedxbistupur", name: "TEDxBistupur Platform", file: "https://tedxbistupur.swachhatapukare.com/tedxbistupur.html", category: "Community", desc: "Ideas worth spreading, conference speaker platform, and changemaker summit." },
    { key: "contact", name: "Contact & Headquarters", file: "contact.html", category: "Legal", desc: "Corporate inquiries, office address, map location, and contact routing." },
    { key: "policies", name: "Policies & Terms", file: "policies.html", category: "Legal", desc: "Statutory compliance, terms of service, payment, and refund policies." },
    { key: "gallery", name: "Living Gallery & Field Archive", file: "gallery.html", category: "Community", desc: "Living archive of cleanup drives, artisan workshops, and field photography." }
  ];

  var cmsFilter = "all";
  var BASELINE_COPY = null;

  function getBaselineCopy() {
    if (!BASELINE_COPY && window.SP && window.SP.config && window.SP.config.COPY) {
      BASELINE_COPY = JSON.parse(JSON.stringify(window.SP.config.COPY));
    }
    return BASELINE_COPY || {};
  }

  function renderCms() {
    getBaselineCopy();

    // 1. Render Website Pages CMS table
    renderCmsPages();

    // 2. Render Living Gallery photos
    renderCmsGallery();

    // 3. Blog posts table
    var posts = (SP.blog && SP.blog.getAllPosts()) || [];
    var tbody = document.getElementById("cms-posts-table-body");
    if (tbody) {
      tbody.innerHTML = posts.map(function (post) {
        return (
          '<tr>' +
          '<td><strong>' + SP.esc(post.title) + '</strong></td>' +
          '<td><span class="admin-badge admin-badge--info">' + SP.esc(post.category) + '</span></td>' +
          '<td>' + SP.esc(post.author || "Team") + '</td>' +
          '<td>' + SP.esc(post.date || "") + '</td>' +
          '<td class="td-actions">' +
          '<div class="adm-table-actions">' +
          '<button class="adm-icon-btn" data-edit-post="' + SP.esc(post.id) + '" title="Edit Article" aria-label="Edit Article">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>' +
          '</button>' +
          '<a class="adm-icon-btn" href="blog.html?post=' + encodeURIComponent(post.slug) + '" target="_blank" title="View Published Article" aria-label="View Published Article">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>' +
          '</a>' +
          '<button class="adm-icon-btn adm-icon-btn--danger" data-delete-post="' + SP.esc(post.id) + '" title="Delete Article" aria-label="Delete Article">' +
          '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>' +
          '</button>' +
          '</div>' +
          '</td>' +
          '</tr>'
        );
      }).join("");

      tbody.querySelectorAll("[data-edit-post]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var id = btn.getAttribute("data-edit-post");
          openArticleModal(id);
        });
      });

      tbody.querySelectorAll("[data-delete-post]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var id = btn.getAttribute("data-delete-post");
          if (confirm("Are you sure you want to delete this article?")) {
            if (LIVE) {
              SP.opsData.deletePost(id).then(function () {
                renderCms();
                renderOverview();
                savedToast("Article moved to the bin");
              }).catch(liveError);
              return;
            }
            if (SP.blog && SP.blog.deletePost) SP.blog.deletePost(id);
            toast("Article removed.");
            renderCms();
            renderOverview();
          }
        });
      });
    }

    // 3. Load custom impact metrics if stored
    try {
      var savedImpact = LIVE ? SP.opsData.impact() : JSON.parse(window.localStorage.getItem("sp_custom_impact") || "null");
      if (savedImpact) {
        if (savedImpact.drives) document.getElementById("impact-drives").value = savedImpact.drives;
        if (savedImpact.csr) document.getElementById("impact-csr").value = savedImpact.csr;
        if (savedImpact.tedx) document.getElementById("impact-tedx").value = savedImpact.tedx;
        if (savedImpact.solar) document.getElementById("impact-solar").value = savedImpact.solar;
      }
    } catch (e) { /* ignore */ }

    // 4. Load Headquarters & Foundation info
    var f = (SP.config && SP.config.FOUNDATION) || {};
    var elName = document.getElementById("fdn-name");
    if (elName && f.name) elName.value = f.name;
    var elAddr1 = document.getElementById("fdn-addr1");
    if (elAddr1 && f.addressLines && f.addressLines[0]) elAddr1.value = f.addressLines[0];
    var elAddr2 = document.getElementById("fdn-addr2");
    if (elAddr2 && f.addressLines && f.addressLines[1]) elAddr2.value = f.addressLines[1];
    var elGst = document.getElementById("fdn-gst");
    if (elGst && f.gst) elGst.value = f.gst;
    var elPhone = document.getElementById("fdn-phone");
    if (elPhone && f.phone) elPhone.value = f.phone;
    var elWa = document.getElementById("fdn-whatsapp");
    if (elWa && f.whatsapp) elWa.value = f.whatsapp;
    var elEmail = document.getElementById("fdn-email");
    if (elEmail && f.email) elEmail.value = f.email;
    var elHours = document.getElementById("fdn-hours");
    if (elHours && f.hours) elHours.value = f.hours;
  }

  function renderCmsPages() {
    var tbody = document.getElementById("cms-pages-table-body");
    if (!tbody) return;

    var customCopy = {};
    try {
      customCopy = JSON.parse(window.localStorage.getItem("sp_custom_copy") || "{}");
    } catch (e) { /* ignore */ }

    var editable = CMS_PAGES.filter(function (p) { return !(LIVE && p.key === "about"); }).length;
    SP.qsa("[data-cms-page-count]").forEach(function (el) { el.textContent = String(editable); });

    var list = CMS_PAGES.filter(function (p) {
      // about.html is a fixed layout with no editable text slots, so in the
      // live portal its entry would save text the website never shows.
      if (LIVE && p.key === "about") return false;
      if (cmsFilter === "all") return true;
      return p.category === cmsFilter;
    });

    tbody.innerHTML = list.map(function (p) {
      var copy = (SP.config && SP.config.COPY && SP.config.COPY[p.key]) || {};
      var isCustom = LIVE ? SP.opsData.isCustomPage(p.key) : !!customCopy[p.key];
      var secCount = (copy.sections && copy.sections.length) || 0;
      var headline = (copy.title || "—").replace(/\n/g, " ");

      var statusBadge = isCustom
        ? '<span class="admin-badge admin-badge--success" style="background:rgba(16,185,129,0.12);color:#059669;border:1px solid rgba(16,185,129,0.25);">Customized</span>'
        : '<span class="admin-badge admin-badge--neutral">Default</span>';

      return (
        '<tr>' +
        '<td>' +
        '  <div style="font-weight:600;color:var(--adm-text);">' + SP.esc(p.name) + '</div>' +
        // the published build turns file names into full links; show the file only
        '  <div class="text-xs text-muted font-mono" style="margin-top:2px;">' + SP.esc(String(p.file).replace(/^https?:\/\/[^/]+\//, "")) + '</div>' +
        '</td>' +
        '<td><span class="admin-badge admin-badge--info">' + SP.esc(p.category) + '</span></td>' +
        '<td>' +
        '  <div class="text-sm font-medium" style="max-width:240px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;" title="' + SP.esc(headline) + '">' +
        SP.esc(headline) +
        '  </div>' +
        '</td>' +
        '<td><span class="admin-badge admin-badge--neutral">' + secCount + ' section' + (secCount === 1 ? '' : 's') + '</span></td>' +
        '<td>' + statusBadge + '</td>' +
        '<td class="td-actions">' +
        '  <div class="adm-table-actions">' +
        '    <button class="btn btn--outline btn--xs" data-edit-page-cms="' + SP.esc(p.key) + '" style="display:inline-flex;align-items:center;gap:4px;">' +
        '      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>' +
        '      <span>Edit Page</span>' +
        '    </button>' +
        '  </div>' +
        '</td>' +
        '</tr>'
      );
    }).join("");

    tbody.querySelectorAll("[data-edit-page-cms]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var key = btn.getAttribute("data-edit-page-cms");
        openPageCmsModal(key);
      });
    });
  }

  function addCmsSectionCard(heading, paragraphs, image, caption) {
    var container = document.getElementById("cms-sections-container");
    if (!container) return;

    var card = document.createElement("div");
    card.className = "cms-section-card";
    card.innerHTML =
      '<div class="cms-section-card__head">' +
      '  <strong class="text-xs cms-sec-number" style="text-transform:uppercase;letter-spacing:0.04em;">Section</strong>' +
      '  <button type="button" class="btn btn--outline btn--xs cms-remove-sec-btn" style="color:var(--adm-danger);border-color:rgba(239,68,68,0.25);padding:2px 8px;font-size:11px;">Remove</button>' +
      '</div>' +
      '<div class="adm-form-grid">' +
      '  <div class="adm-form-group adm-form-group--full">' +
      '    <label class="adm-label">Section Heading</label>' +
      '    <input type="text" class="adm-input cms-sec-h" placeholder="e.g. 01 · Background & Purpose">' +
      '  </div>' +
      '  <div class="adm-form-group adm-form-group--full">' +
      '    <label class="adm-label">Section Paragraphs <span class="text-xs text-muted" style="font-weight:normal;">(Separate multiple paragraphs with blank lines)</span></label>' +
      '    <textarea class="adm-textarea cms-sec-p" rows="3" placeholder="Enter paragraph copy here..."></textarea>' +
      '  </div>' +
      '  <div class="adm-form-group adm-form-group--full" style="border-top:1px dashed var(--adm-border);padding-top:0.75rem;margin-top:0.25rem;">' +
      '    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:0.35rem;">' +
      '      <label class="adm-label" style="margin:0;">Section Image (Optional &mdash; Auto-converts to WebP)</label>' +
      '      <span class="text-xs text-muted">Empty = normal text layout; With image = 2-column layout</span>' +
      '    </div>' +
      '    <div style="display:flex;gap:0.5rem;align-items:center;">' +
      '      <input type="text" class="adm-input cms-sec-img" placeholder="assets/images/... or upload image" style="flex:1;">' +
      '      <label class="btn btn--outline btn--sm" style="cursor:pointer;white-space:nowrap;margin:0;display:inline-flex;align-items:center;gap:4px;">' +
      '        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>' +
      '        <span>Upload</span>' +
      '        <input type="file" class="cms-sec-file" accept="image/*" style="display:none;">' +
      '      </label>' +
      '      <button type="button" class="btn btn--outline btn--sm cms-sec-clear-btn" style="color:var(--adm-danger);display:none;padding:0.4rem 0.65rem;" title="Remove image">&times; Clear</button>' +
      '    </div>' +
      '    <div class="cms-sec-preview-wrap" style="margin-top:0.5rem;display:none;align-items:center;gap:0.75rem;background:#F8FAFC;border:1px solid var(--adm-border);border-radius:6px;padding:0.5rem 0.65rem;">' +
      '      <div style="width:68px;height:50px;border-radius:4px;border:1px solid var(--adm-border);background:#FFFFFF;overflow:hidden;flex-shrink:0;">' +
      '        <img class="cms-sec-preview-img" src="" alt="Section preview" style="width:100%;height:100%;object-fit:cover;">' +
      '      </div>' +
      '      <div style="flex:1;min-width:0;">' +
      '        <input type="text" class="adm-input cms-sec-caption" placeholder="Optional image caption / description..." style="font-size:0.82rem;padding:0.35rem 0.55rem;background:#FFFFFF;">' +
      '        <div class="text-xs text-muted cms-sec-status" style="margin-top:2px;">Layout: 2-column split (Story + Media)</div>' +
      '      </div>' +
      '    </div>' +
      '  </div>' +
      '</div>';

    var hInput = card.querySelector(".cms-sec-h");
    var pInput = card.querySelector(".cms-sec-p");
    var imgInput = card.querySelector(".cms-sec-img");
    var fileInput = card.querySelector(".cms-sec-file");
    var clearBtn = card.querySelector(".cms-sec-clear-btn");
    var previewWrap = card.querySelector(".cms-sec-preview-wrap");
    var previewImg = card.querySelector(".cms-sec-preview-img");
    var captionInput = card.querySelector(".cms-sec-caption");
    var statusEl = card.querySelector(".cms-sec-status");

    hInput.value = heading || "";
    pInput.value = paragraphs || "";
    if (captionInput) captionInput.value = caption || "";

    function updateImgPreview(src) {
      if (src) {
        previewImg.src = src;
        previewWrap.style.display = "flex";
        clearBtn.style.display = "inline-flex";
      } else {
        previewImg.src = "";
        previewWrap.style.display = "none";
        clearBtn.style.display = "none";
      }
    }

    if (image) {
      imgInput.value = image;
      updateImgPreview(image);
    }

    imgInput.addEventListener("input", function () {
      updateImgPreview(imgInput.value.trim());
    });

    fileInput.addEventListener("change", function () {
      var file = fileInput.files && fileInput.files[0];
      if (file) {
        if (statusEl) statusEl.textContent = "Converting image to WebP...";
        convertFileToWebP(file, 1400, 0.84, function (webpUrl, meta) {
          imgInput.value = webpUrl;
          updateImgPreview(webpUrl);
          if (statusEl) {
            statusEl.innerHTML = '<span style="color:#10B981;font-weight:600;">✓ Converted to WebP (' + meta.sizeKb + ' KB) — 2-Column layout active</span>';
          }
          toast("Section photo converted to WebP (" + meta.sizeKb + " KB)!");
        });
      }
    });

    clearBtn.addEventListener("click", function () {
      imgInput.value = "";
      if (captionInput) captionInput.value = "";
      updateImgPreview("");
      if (fileInput) fileInput.value = "";
      if (statusEl) statusEl.textContent = "Layout: Default text-only (No image)";
      toast("Section image removed. Default normal layout restored.");
    });

    card.querySelector(".cms-remove-sec-btn").addEventListener("click", function () {
      card.remove();
      refreshCmsSectionNumbers();
    });

    container.appendChild(card);
    refreshCmsSectionNumbers();

    [hInput, pInput, imgInput, captionInput].forEach(function (inp) {
      if (inp) inp.addEventListener("input", updatePageCmsLivePreview);
    });
    updatePageCmsLivePreview();
  }

  function refreshCmsSectionNumbers() {
    var cards = document.querySelectorAll("#cms-sections-container .cms-section-card");
    cards.forEach(function (c, idx) {
      var numEl = c.querySelector(".cms-sec-number");
      if (numEl) numEl.textContent = "Section " + (idx + 1);
    });
  }

  function updatePageCmsLivePreview() {
    var container = document.getElementById("cms-live-preview-container");
    if (!container) return;

    var eyebrow = (document.getElementById("cms-eyebrow") && document.getElementById("cms-eyebrow").value) || "";
    var title = (document.getElementById("cms-title") && document.getElementById("cms-title").value) || "Untitled Page";
    var lead = (document.getElementById("cms-lead") && document.getElementById("cms-lead").value) || "";
    var note = (document.getElementById("cms-note") && document.getElementById("cms-note").value) || "";

    var ctaTitle = (document.getElementById("cms-cta-title") && document.getElementById("cms-cta-title").value) || "";
    var ctaLabel = (document.getElementById("cms-cta-label") && document.getElementById("cms-cta-label").value) || "";
    var ctaText = (document.getElementById("cms-cta-text") && document.getElementById("cms-cta-text").value) || "";

    var secCards = document.querySelectorAll("#cms-sections-container .cms-section-card");
    var sectionsHtml = "";

    if (secCards.length) {
      secCards.forEach(function (card, idx) {
        var h = (card.querySelector(".cms-sec-h") && card.querySelector(".cms-sec-h").value) || "";
        var pRaw = (card.querySelector(".cms-sec-p") && card.querySelector(".cms-sec-p").value) || "";
        var pArr = pRaw.split("\n\n").map(function (s) { return s.trim(); }).filter(Boolean);
        var img = (card.querySelector(".cms-sec-img") && card.querySelector(".cms-sec-img").value) || "";
        var caption = (card.querySelector(".cms-sec-caption") && card.querySelector(".cms-sec-caption").value) || "";

        var parasHtml = pArr.map(function (p) {
          return '<p style="color:#475569;line-height:1.65;margin:0 0 0.65rem;font-size:0.9rem;">' + SP.esc(p) + '</p>';
        }).join("");

        if (!img) {
          sectionsHtml +=
            '<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:1.25rem;margin-bottom:1rem;">' +
            '  <h3 style="font-family:var(--font-serif);font-size:1.15rem;color:#061B2E;margin:0 0 0.65rem;">' + SP.esc(h || "Section " + (idx + 1)) + '</h3>' +
            (parasHtml || '<p style="color:#94A3B8;font-style:italic;margin:0;font-size:0.85rem;">No paragraphs entered.</p>') +
            '</div>';
        } else {
          var isEven = (idx % 2 === 1);
          var mediaBlock =
            '<div style="flex:1;min-width:200px;border-radius:8px;overflow:hidden;border:1px solid #E2E8F0;background:#FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.06);">' +
            '  <img src="' + SP.esc(img) + '" alt="' + SP.esc(h) + '" style="width:100%;height:140px;object-fit:cover;display:block;" onerror="this.onerror=null;this.src=\'assets/logo-full.png\';">' +
            (caption ? '<div style="padding:0.4rem 0.6rem;font-size:0.75rem;color:#64748B;background:#F8FAFC;border-top:1px solid #E2E8F0;font-style:italic;">' + SP.esc(caption) + '</div>' : '') +
            '</div>';

          var textBlock =
            '<div style="flex:1.2;min-width:200px;">' +
            '  <h3 style="font-family:var(--font-serif);font-size:1.15rem;color:#061B2E;margin:0 0 0.65rem;">' + SP.esc(h || "Section " + (idx + 1)) + '</h3>' +
            (parasHtml || '<p style="color:#94A3B8;font-style:italic;margin:0;font-size:0.85rem;">No paragraphs entered.</p>') +
            '</div>';

          sectionsHtml +=
            '<div style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;padding:1.25rem;margin-bottom:1rem;display:flex;gap:1.25rem;flex-wrap:wrap;align-items:center;">' +
            (isEven ? (mediaBlock + textBlock) : (textBlock + mediaBlock)) +
            '</div>';
        }
      });
    } else {
      sectionsHtml = '<div class="text-center text-muted" style="padding:1.5rem;font-style:italic;">No sections added yet.</div>';
    }

    var ctaHtml = "";
    if (ctaTitle || ctaLabel || ctaText) {
      ctaHtml =
        '<div style="background:linear-gradient(135deg, #0B2B4A 0%, #061B2E 100%);color:#FFFFFF;border-radius:8px;padding:1.25rem 1.5rem;display:flex;justify-content:space-between;align-items:center;gap:1rem;flex-wrap:wrap;margin-top:1rem;">' +
        '  <div>' +
        '    <h4 style="font-family:var(--font-serif);font-size:1.1rem;margin:0 0 0.25rem;color:#FFFFFF;">' + SP.esc(ctaTitle || "Ready to connect?") + '</h4>' +
        '    <p style="margin:0;font-size:0.84rem;color:#CBD5E1;">' + SP.esc(ctaText || "") + '</p>' +
        '  </div>' +
        (ctaLabel ? '  <span class="btn btn--amber btn--sm" style="pointer-events:none;white-space:nowrap;">' + SP.esc(ctaLabel) + '</span>' : '') +
        '</div>';
    }

    container.innerHTML =
      '<div style="font-family:var(--font-body);">' +
      '  <div style="border-bottom:1px solid #E2E8F0;padding-bottom:1.25rem;margin-bottom:1.25rem;">' +
      (eyebrow ? '    <span style="font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#176BAE;display:block;margin-bottom:0.35rem;">' + SP.esc(eyebrow) + '</span>' : '') +
      '    <h2 style="font-family:var(--font-serif);font-size:1.6rem;color:#061B2E;margin:0 0 0.5rem;line-height:1.2;">' + SP.esc(title) + '</h2>' +
      (lead ? '    <p style="font-size:0.95rem;color:#475569;line-height:1.6;margin:0 0 0.5rem;">' + SP.esc(lead) + '</p>' : '') +
      (note ? '    <div style="font-size:0.8rem;background:#FEF3C7;color:#92400E;padding:0.35rem 0.65rem;border-radius:4px;display:inline-block;">' + SP.esc(note) + '</div>' : '') +
      '  </div>' +
      '  <div>' +
      '    <div style="font-size:0.75rem;font-weight:700;text-transform:uppercase;letter-spacing:0.06em;color:#64748B;margin-bottom:0.75rem;">Page Sections &amp; Story Layout (' + secCards.length + ')</div>' +
      sectionsHtml +
      '  </div>' +
      ctaHtml +
      '</div>';
  }

  function openPageCmsModal(pageKey) {
    var modal = document.getElementById("page-cms-modal");
    if (!modal) return;

    var page = CMS_PAGES.find(function (p) { return p.key === pageKey; });
    if (!page) return;

    var titleEl = document.getElementById("page-cms-title");
    var subtitleEl = document.getElementById("page-cms-subtitle");
    var keyInput = document.getElementById("cms-page-key");
    var eyebrowInput = document.getElementById("cms-eyebrow");
    var headlineInput = document.getElementById("cms-title");
    var leadInput = document.getElementById("cms-lead");
    var noteInput = document.getElementById("cms-note");

    if (titleEl) titleEl.textContent = "Edit " + page.name + " Content";
    if (subtitleEl) subtitleEl.textContent = "Target file: " + String(page.file).replace(/^https?:\/\/[^/]+\//, "") + " · Category: " + page.category + " · " + page.desc;
    if (keyInput) keyInput.value = pageKey;

    var copy = (SP.config && SP.config.COPY && SP.config.COPY[pageKey]) || {};

    if (eyebrowInput) eyebrowInput.value = copy.eyebrow || "";
    if (headlineInput) headlineInput.value = copy.title || "";
    if (leadInput) leadInput.value = copy.lead || "";
    if (noteInput) noteInput.value = copy.placeholderNote || "";

    // Clear and build section cards
    var secContainer = document.getElementById("cms-sections-container");
    if (secContainer) {
      secContainer.innerHTML = "";
      if (copy.sections && copy.sections.length) {
        copy.sections.forEach(function (sec) {
          var pText = Array.isArray(sec.p) ? sec.p.join("\n\n") : (sec.p || "");
          addCmsSectionCard(sec.h, pText, sec.image, sec.caption);
        });
      } else {
        addCmsSectionCard("", "", "", "");
      }
    }

    // CTA fields
    var cta = copy.cta || {};
    var ctaTitle = document.getElementById("cms-cta-title");
    var ctaLabel = document.getElementById("cms-cta-label");
    var ctaText = document.getElementById("cms-cta-text");
    var ctaHref = document.getElementById("cms-cta-href");

    if (ctaTitle) ctaTitle.value = cta.title || "";
    if (ctaLabel) ctaLabel.value = cta.label || "";
    if (ctaText) ctaText.value = cta.text || "";
    if (ctaHref) ctaHref.value = cta.href || "";

    updatePageCmsLivePreview();

    // Auto-update live preview on any input
    ["cms-eyebrow", "cms-title", "cms-lead", "cms-note", "cms-cta-title", "cms-cta-label", "cms-cta-text", "cms-cta-href"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el && !el._boundPreview) {
        el._boundPreview = true;
        el.addEventListener("input", updatePageCmsLivePreview);
      }
    });

    openModal(modal);
  }

  function renderCmsGallery() {
    var grid = document.getElementById("cms-gallery-grid");
    var tabCount = document.getElementById("cms-gallery-tab-count");
    var gallery = (SP.config && SP.config.GALLERY) || [];
    if (tabCount) tabCount.textContent = String(gallery.length);
    if (!grid) return;

    if (!gallery.length) {
      grid.innerHTML = '<div class="text-center text-muted" style="grid-column: 1 / -1; padding: 3rem;">No photos in living archive yet. Click "+ Add Field Photo" above.</div>';
      return;
    }

    grid.innerHTML = gallery.map(function (item, idx) {
      var src = item.src || "";
      var caption = item.caption || "Field Photo";
      var category = item.category || "General Archive";

      return (
        '<div class="admin-card" style="margin:0; overflow:hidden; display:flex; flex-direction:column; border: 1px solid var(--adm-border);">' +
        '  <div style="position:relative; width:100%; height:160px; background:#F1F5F9; overflow:hidden;">' +
        '    <img src="' + SP.esc(src) + '" alt="' + SP.esc(caption) + '" style="width:100%; height:100%; object-fit:cover;" onerror="this.onerror=null;this.src=\'assets/logo-full.png\';">' +
        '    <span class="admin-badge admin-badge--info" style="position:absolute; top:8px; left:8px; background:rgba(6,27,46,0.85); color:#fff; backdrop-filter:blur(4px);">' + SP.esc(category) + '</span>' +
        '  </div>' +
        '  <div style="padding: 1rem; flex: 1; display: flex; flex-direction: column; justify-content: space-between; gap: 0.75rem;">' +
        '    <div style="font-size: 0.88rem; font-weight: 600; color: #0F172A; line-height: 1.4;">' + SP.esc(caption) + '</div>' +
        '    <div style="display: flex; gap: 0.5rem; justify-content: flex-end; border-top: 1px solid #F1F5F9; padding-top: 0.65rem;">' +
        '      <button type="button" class="btn btn--outline btn--xs" data-edit-gal="' + idx + '">Edit</button>' +
        '      <button type="button" class="btn btn--outline btn--xs text-danger" data-del-gal="' + idx + '" style="color:var(--adm-danger); border-color:rgba(239,68,68,0.25);">Delete</button>' +
        '    </div>' +
        '  </div>' +
        '</div>'
      );
    }).join("");

    grid.querySelectorAll("[data-edit-gal]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-edit-gal"));
        openGalleryPhotoModal(idx);
      });
    });

    grid.querySelectorAll("[data-del-gal]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var idx = Number(btn.getAttribute("data-del-gal"));
        if (!confirm("Are you sure you want to remove this photo from the living gallery?")) return;
        if (LIVE) {
          var remaining = SP.config.GALLERY.filter(function (g, i) { return i !== idx; });
          SP.opsData.saveGallery(remaining).then(function () {
            renderCmsGallery();
            savedToast("Photo removed from the gallery");
          }).catch(liveError);
          return;
        }
        SP.config.GALLERY.splice(idx, 1);
        try {
          window.localStorage.setItem("sp_custom_gallery", JSON.stringify(SP.config.GALLERY));
        } catch (e) { /* ignore */ }
        toast("Photo removed from gallery.");
        renderCmsGallery();
      });
    });
  }

  /* Gallery categories come from the site's own filter list */
  function fillGalleryCategories() {
    var sel = document.getElementById("gal-photo-category");
    var cats = (SP.config.GALLERY_CATEGORIES || []).filter(function (c) { return c.id !== "all"; });
    if (!sel || !cats.length) return;
    sel.innerHTML = cats.map(function (c) {
      return '<option value="' + SP.esc(c.id) + '">' + SP.esc(c.label) + "</option>";
    }).join("");
  }

  function openGalleryPhotoModal(idx) {
    fillGalleryCategories();
    var modal = document.getElementById("gallery-photo-modal");
    if (!modal) return;

    var titleEl = document.getElementById("gallery-photo-modal-title");
    var idxInput = document.getElementById("gal-photo-index");
    var srcInput = document.getElementById("gal-photo-src");
    var preview = document.getElementById("gal-photo-preview");
    var placeholder = document.getElementById("gal-photo-preview-ph");
    var captionInput = document.getElementById("gal-photo-caption");
    var catSelect = document.getElementById("gal-photo-category");

    function updatePreview(src) {
      if (preview && placeholder) {
        if (src) {
          preview.src = src;
          preview.style.display = "block";
          placeholder.style.display = "none";
        } else {
          preview.src = "";
          preview.style.display = "none";
          placeholder.style.display = "block";
        }
      }
    }

    if (idx != null && SP.config.GALLERY && SP.config.GALLERY[idx]) {
      var item = SP.config.GALLERY[idx];
      if (titleEl) titleEl.textContent = "Edit Field Photo";
      if (idxInput) idxInput.value = String(idx);
      if (srcInput) srcInput.value = item.src || "";
      if (captionInput) captionInput.value = item.caption || "";
      if (catSelect && item.category) catSelect.value = item.category;
      updatePreview(item.src || "");
    } else {
      if (titleEl) titleEl.textContent = "Add Field Photo to Gallery";
      if (idxInput) idxInput.value = "";
      if (srcInput) srcInput.value = "";
      if (captionInput) captionInput.value = "";
      updatePreview("");
    }

    // Bind file picker once - converts ANY gallery image format to WebP
    var galFile = document.getElementById("gal-photo-file");
    if (galFile && !galFile._bound) {
      galFile._bound = true;
      galFile.addEventListener("change", function () {
        var file = galFile.files && galFile.files[0];
        if (file) {
          var statusEl = document.getElementById("gal-photo-status");
          if (statusEl) statusEl.textContent = "Converting photo to WebP format...";
          convertFileToWebP(file, 1600, 0.84, function (webpDataUrl, meta) {
            if (srcInput) srcInput.value = webpDataUrl;
            updatePreview(webpDataUrl);
            if (statusEl) {
              statusEl.innerHTML = '<span style="color:#10B981;font-weight:600;">&check; Auto-converted to ' + meta.format + ' (' + meta.sizeKb + ' KB)</span>';
            }
            toast("Gallery photo converted to WebP (" + meta.sizeKb + " KB)!");
          });
        }
      });
    }

    if (srcInput && !srcInput._bound) {
      srcInput._bound = true;
      srcInput.addEventListener("input", function () {
        updatePreview(srcInput.value.trim());
      });
    }

    openModal(modal);
  }

  function bindCmsActions() {
    // CMS Sub-navigation Tabs switching
    document.querySelectorAll("[data-cms-tab]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var targetTab = btn.getAttribute("data-cms-tab");
        document.querySelectorAll("[data-cms-tab]").forEach(function (b) {
          b.classList.toggle("is-active", b === btn);
        });
        document.querySelectorAll(".cms-tab-pane").forEach(function (pane) {
          var match = pane.id === "cms-pane-" + targetTab;
          pane.classList.toggle("is-active", match);
          pane.style.display = match ? "block" : "none";
        });
      });
    });

    // CMS Category Filter Pills
    document.querySelectorAll("[data-cms-filter]").forEach(function (pill) {
      pill.addEventListener("click", function () {
        document.querySelectorAll("[data-cms-filter]").forEach(function (p) {
          p.classList.remove("is-active");
        });
        pill.classList.add("is-active");
        cmsFilter = pill.getAttribute("data-cms-filter");
        renderCmsPages();
      });
    });

    // Scroll to Live Preview button
    var scrollPrevBtn = document.getElementById("cms-scroll-preview-btn");
    if (scrollPrevBtn) {
      scrollPrevBtn.addEventListener("click", function () {
        updatePageCmsLivePreview();
        var prevBox = document.getElementById("cms-preview-box");
        if (prevBox) {
          prevBox.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      });
    }

    // Refresh Live Preview button
    var refreshPrevBtn = document.getElementById("cms-refresh-preview-btn");
    if (refreshPrevBtn) {
      refreshPrevBtn.addEventListener("click", function () {
        updatePageCmsLivePreview();
        toast("Page preview updated!");
      });
    }

    // Add Section button in modal
    var addSecBtn = document.getElementById("cms-add-section-btn");
    if (addSecBtn) {
      addSecBtn.addEventListener("click", function () {
        addCmsSectionCard("", "");
      });
    }

    // Page CMS Form Submit (Save & Publish)
    var pageCmsForm = document.getElementById("page-cms-form");
    if (pageCmsForm) {
      pageCmsForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var pageKey = document.getElementById("cms-page-key").value;
        var page = CMS_PAGES.find(function (p) { return p.key === pageKey; });
        if (!page) return;

        var eyebrow = document.getElementById("cms-eyebrow").value.trim();
        var title = document.getElementById("cms-title").value.trim();
        var lead = document.getElementById("cms-lead").value.trim();
        var note = document.getElementById("cms-note").value.trim();

        var sections = [];
        var secCards = document.querySelectorAll("#cms-sections-container .cms-section-card");
        secCards.forEach(function (card) {
          var h = (card.querySelector(".cms-sec-h").value || "").trim();
          var pRaw = (card.querySelector(".cms-sec-p").value || "").trim();
          var pArr = pRaw.split("\n\n").map(function (s) { return s.trim(); }).filter(Boolean);
          var img = (card.querySelector(".cms-sec-img") && card.querySelector(".cms-sec-img").value || "").trim();
          var caption = (card.querySelector(".cms-sec-caption") && card.querySelector(".cms-sec-caption").value || "").trim();

          if (h || pArr.length || img) {
            var secObj = { h: h, p: pArr };
            if (img) secObj.image = img;
            if (caption) secObj.caption = caption;
            sections.push(secObj);
          }
        });

        var ctaTitle = document.getElementById("cms-cta-title").value.trim();
        var ctaLabel = document.getElementById("cms-cta-label").value.trim();
        var ctaText = document.getElementById("cms-cta-text").value.trim();
        var ctaHref = document.getElementById("cms-cta-href").value.trim();

        var updatedCopy = {
          eyebrow: eyebrow,
          title: title,
          lead: lead,
          placeholderNote: note,
          sections: sections,
          cta: {
            title: ctaTitle,
            label: ctaLabel,
            text: ctaText,
            href: ctaHref
          }
        };

        if (LIVE) {
          busy(pageCmsForm, true);
          SP.opsData.savePageCopy(pageKey, updatedCopy).then(function (saved) {
            busy(pageCmsForm, false);
            SP.config.COPY[pageKey] = Object.assign({}, getBaselineCopy()[pageKey] || {}, saved);
            closeAllModals();
            savedToast("Saved " + page.name);
            renderCmsPages();
          }).catch(function (err) { busy(pageCmsForm, false); liveError(err); });
          return;
        }

        if (!SP.config.COPY) SP.config.COPY = {};
        SP.config.COPY[pageKey] = Object.assign({}, SP.config.COPY[pageKey] || {}, updatedCopy);

        try {
          var customCopy = JSON.parse(window.localStorage.getItem("sp_custom_copy") || "{}");
          customCopy[pageKey] = updatedCopy;
          window.localStorage.setItem("sp_custom_copy", JSON.stringify(customCopy));
        } catch (err) {
          console.error("Failed to save custom copy to localStorage", err);
        }

        closeAllModals();
        toast("Content saved & published for " + page.name + "!");
        renderCmsPages();
      });
    }

    // Page CMS Reset to Default button
    var cmsResetBtn = document.getElementById("cms-reset-btn");
    if (cmsResetBtn) {
      cmsResetBtn.addEventListener("click", function () {
        var pageKey = document.getElementById("cms-page-key").value;
        var page = CMS_PAGES.find(function (p) { return p.key === pageKey; });
        if (!page) return;

        if (!confirm("Reset '" + page.name + "' to factory default content? This will discard your custom changes.")) return;

        if (LIVE) {
          SP.opsData.resetPageCopy(pageKey).then(function () {
            var base = getBaselineCopy();
            if (base[pageKey]) SP.config.COPY[pageKey] = JSON.parse(JSON.stringify(base[pageKey]));
            closeAllModals();
            savedToast("'" + page.name + "' restored to its default text");
            renderCmsPages();
          }).catch(liveError);
          return;
        }

        try {
          var customCopy = JSON.parse(window.localStorage.getItem("sp_custom_copy") || "{}");
          delete customCopy[pageKey];
          window.localStorage.setItem("sp_custom_copy", JSON.stringify(customCopy));
        } catch (err) { /* ignore */ }

        var baseline = getBaselineCopy();
        if (baseline && baseline[pageKey]) {
          SP.config.COPY[pageKey] = JSON.parse(JSON.stringify(baseline[pageKey]));
        }

        closeAllModals();
        toast("'" + page.name + "' content restored to defaults.");
        renderCmsPages();
      });
    }

    // Foundation Info Form Submit
    var fdnForm = document.getElementById("foundation-info-form");
    if (fdnForm) {
      fdnForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var name = document.getElementById("fdn-name").value.trim();
        var addr1 = document.getElementById("fdn-addr1").value.trim();
        var addr2 = document.getElementById("fdn-addr2").value.trim();
        var gst = document.getElementById("fdn-gst").value.trim();
        var phone = document.getElementById("fdn-phone").value.trim();
        var whatsapp = document.getElementById("fdn-whatsapp").value.trim().replace(/\D/g, "");
        var email = document.getElementById("fdn-email").value.trim();
        var hours = document.getElementById("fdn-hours").value.trim();

        var fdnObj = {
          name: name,
          addressLines: [addr1, addr2],
          addressOneLine: addr1 + ", " + addr2,
          gst: gst,
          phone: phone,
          phoneTel: phone.replace(/\s+/g, ""),
          whatsapp: whatsapp,
          email: email,
          hours: hours
        };

        if (LIVE) {
          busy(fdnForm, true);
          SP.opsData.saveFoundation(fdnObj).then(function (saved) {
            busy(fdnForm, false);
            Object.assign(SP.config.FOUNDATION, saved || fdnObj);
            savedToast("Foundation details saved (also used on new invoices)");
          }).catch(function (err) { busy(fdnForm, false); liveError(err); });
          return;
        }

        if (!SP.config.FOUNDATION) SP.config.FOUNDATION = {};
        Object.assign(SP.config.FOUNDATION, fdnObj);
        window.localStorage.setItem("sp_custom_foundation", JSON.stringify(fdnObj));
        toast("Headquarters & statutory details updated successfully.");
      });
    }

    // New Gallery Photo button
    var newGalBtn = document.getElementById("new-gallery-photo-btn");
    if (newGalBtn) {
      newGalBtn.addEventListener("click", function () {
        openGalleryPhotoModal(null);
      });
    }

    // Gallery Photo Form Submit
    var galForm = document.getElementById("gallery-photo-form");
    if (galForm) {
      galForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var idxVal = document.getElementById("gal-photo-index").value;
        var src = document.getElementById("gal-photo-src").value.trim();
        var caption = document.getElementById("gal-photo-caption").value.trim();
        var category = document.getElementById("gal-photo-category").value;

        if (!src || !caption) return;

        var photoObj = {
          src: src,
          caption: caption,
          category: category,
          tint: "--c-cat-office"
        };

        if (LIVE) {
          var list = (SP.config.GALLERY || []).map(function (g) { return Object.assign({}, g); });
          if (idxVal !== "" && !isNaN(Number(idxVal))) list[Number(idxVal)] = photoObj;
          else list.unshift(photoObj);
          busy(galForm, true);
          SP.opsData.saveGallery(list).then(function () {
            busy(galForm, false);
            closeAllModals();
            renderCmsGallery();
            savedToast(idxVal !== "" ? "Photo updated" : "Photo added to the gallery");
          }).catch(function (err) { busy(galForm, false); liveError(err); });
          return;
        }

        if (!SP.config.GALLERY) SP.config.GALLERY = [];

        if (idxVal !== "" && !isNaN(Number(idxVal))) {
          SP.config.GALLERY[Number(idxVal)] = photoObj;
          toast("Gallery photo updated successfully.");
        } else {
          SP.config.GALLERY.unshift(photoObj);
          toast("New photo added to Living Gallery!");
        }

        try {
          window.localStorage.setItem("sp_custom_gallery", JSON.stringify(SP.config.GALLERY));
        } catch (err) { /* ignore */ }

        closeAllModals();
        renderCmsGallery();
      });
    }

    // New Article button
    var newPostBtn = document.getElementById("new-post-btn");
    if (newPostBtn) {
      newPostBtn.addEventListener("click", function () {
        openArticleModal(null);
      });
    }

    // Article Form Submit
    var postForm = document.getElementById("article-form");
    if (postForm) {
      postForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var id = document.getElementById("post-id").value;
        var title = document.getElementById("post-title").value.trim();
        var cat = document.getElementById("post-category").value;
        var author = document.getElementById("post-author").value.trim();
        var role = document.getElementById("post-role").value.trim();
        var time = document.getElementById("post-readtime").value.trim();
        var excerpt = document.getElementById("post-excerpt").value.trim();
        var bodyRaw = document.getElementById("post-body").value.trim();

        var paragraphs = bodyRaw.split("\n\n").map(function (s) { return s.trim(); }).filter(Boolean);

        var article = {
          id: id || "post-" + Date.now(),
          title: title,
          category: cat,
          author: author,
          authorRole: role,
          readTime: time,
          excerpt: excerpt,
          content: paragraphs.length ? paragraphs : [excerpt],
          date: new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
          featured: document.getElementById("post-featured").checked
        };

        if (LIVE) {
          busy(postForm, true);
          SP.opsData.savePost(article).then(function () {
            busy(postForm, false);
            closeAllModals();
            renderCms();
            renderOverview();
            savedToast("Article published");
          }).catch(function (err) { busy(postForm, false); liveError(err); });
          return;
        }

        if (SP.blog && SP.blog.savePost) {
          SP.blog.savePost(article);
          toast("Article published successfully.");
        }

        closeAllModals();
        renderCms();
        renderOverview();
      });
    }

    // Save Impact Metrics Form
    var impactForm = document.getElementById("impact-metrics-form");
    if (impactForm) {
      impactForm.addEventListener("submit", function (e) {
        e.preventDefault();
        var data = {
          drives: document.getElementById("impact-drives").value,
          csr: document.getElementById("impact-csr").value,
          tedx: document.getElementById("impact-tedx").value,
          solar: document.getElementById("impact-solar").value
        };
        if (LIVE) {
          busy(impactForm, true);
          SP.opsData.saveImpact(data).then(function () {
            busy(impactForm, false);
            savedToast("Impact counters saved");
          }).catch(function (err) { busy(impactForm, false); liveError(err); });
          return;
        }
        window.localStorage.setItem("sp_custom_impact", JSON.stringify(data));
        toast("Homepage impact counters updated successfully.");
      });
    }
  }

  function openArticleModal(id) {
    var modal = document.getElementById("article-modal");
    if (!modal) return;

    var titleEl = document.getElementById("article-modal-title");
    var idInput = document.getElementById("post-id");
    var titleInput = document.getElementById("post-title");
    var catInput = document.getElementById("post-category");
    var authorInput = document.getElementById("post-author");
    var roleInput = document.getElementById("post-role");
    var timeInput = document.getElementById("post-readtime");
    var excerptInput = document.getElementById("post-excerpt");
    var bodyInput = document.getElementById("post-body");
    var featInput = document.getElementById("post-featured");

    if (id) {
      var post = SP.blog.getPostBySlug(id);
      if (!post) return;
      titleEl.textContent = "Edit Article";
      idInput.value = post.id;
      titleInput.value = post.title;
      catInput.value = post.category;
      authorInput.value = post.author || "";
      roleInput.value = post.authorRole || "";
      timeInput.value = post.readTime || "5 min read";
      excerptInput.value = post.excerpt || "";
      bodyInput.value = Array.isArray(post.content) ? post.content.join("\n\n") : (post.content || "");
      featInput.checked = !!post.featured;
    } else {
      titleEl.textContent = "Compose New Field Story";
      idInput.value = "";
      titleInput.value = "";
      catInput.value = "River Conservation";
      authorInput.value = "SwachhataPukare Team";
      roleInput.value = "Field Operations";
      timeInput.value = "5 min read";
      excerptInput.value = "";
      bodyInput.value = "";
      featInput.checked = false;
    }

    openModal(modal);
  }

  /* ==================================================== 5. ENQUIRIES PANEL */
  function renderEnquiries() {
    if (LIVE) { renderEnquiriesLive(); return; }
    var general = (SP.store && SP.store.getEnquiries && SP.store.getEnquiries()) || [];
    var bulk = (SP.store && SP.store.getBulkEnquiries && SP.store.getBulkEnquiries()) || [];

    // Combine both streams
    var combined = [];
    general.forEach(function (g) {
      combined.push({
        type: "General Enquiry",
        id: g.id,
        date: g.at,
        name: (g.data && g.data.name) || "Customer",
        email: (g.data && g.data.email) || "",
        phone: (g.data && g.data.phone) || "",
        details: (g.data && g.data.message) || (g.data && g.data.topic) || "General Query",
        status: g.status || "New"
      });
    });
    bulk.forEach(function (b) {
      combined.push({
        type: "Corporate Bulk",
        id: b.ref,
        date: b.at,
        name: (b.data && b.data.name) || (b.data && b.data.org) || "Corporate",
        email: (b.data && b.data.email) || "",
        phone: (b.data && b.data.phone) || "",
        details: (b.data && b.data.org ? b.data.org + " • " : "") + ((b.data && b.data.notes) || "Bulk requirement"),
        status: b.status || "New"
      });
    });

    var countEl = document.getElementById("enquiries-count");
    if (countEl) countEl.textContent = String(combined.length);

    var tbody = document.getElementById("enquiries-table-body");
    if (!tbody) return;

    if (!combined.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding: 3rem;">No customer enquiries or corporate requests yet.</td></tr>';
      return;
    }

    tbody.innerHTML = combined.map(function (item) {
      return (
        '<tr>' +
        '<td><span class="admin-badge admin-badge--' + (item.type.indexOf("Bulk") !== -1 ? "warning" : "info") + '">' + SP.esc(item.type) + '</span></td>' +
        '<td><strong class="font-mono">' + SP.esc(item.id) + '</strong></td>' +
        '<td><strong>' + SP.esc(item.name) + '</strong><br><span class="text-xs text-muted">' + SP.esc(item.email) + '</span></td>' +
        '<td>' + SP.esc(item.phone || "—") + '</td>' +
        '<td><span class="text-sm">' + SP.esc(item.details.slice(0, 75)) + (item.details.length > 75 ? "..." : "") + '</span></td>' +
        '<td><span class="admin-badge admin-badge--' + (item.status === "Closed" ? "muted" : "success") + '">' + SP.esc(item.status) + '</span></td>' +
        '<td class="td-actions">' +
        '<div class="adm-table-actions">' +
        '<button class="btn btn--outline btn--xs" data-toggle-enquiry="' + SP.esc(item.id) + '" data-type="' + SP.esc(item.type) + '" style="white-space:nowrap;">' +
        (item.status === "Closed" ? "Re-open" : "Mark Closed") +
        '</button>' +
        '</div>' +
        '</td>' +
        '</tr>'
      );
    }).join("");

    tbody.querySelectorAll("[data-toggle-enquiry]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var id = btn.getAttribute("data-toggle-enquiry");
        var type = btn.getAttribute("data-type");
        var isBulk = type.indexOf("Bulk") !== -1;
        var newStatus = btn.textContent.indexOf("Closed") !== -1 ? "Closed" : "In Progress";
        if (isBulk && SP.store.updateBulkEnquiry) {
          SP.store.updateBulkEnquiry(id, { status: newStatus });
        } else if (SP.store.updateEnquiry) {
          SP.store.updateEnquiry(id, { status: newStatus });
        }
        toast("Enquiry " + id + " marked as " + newStatus);
        renderEnquiries();
        renderOverview();
      });
    });
  }

  /* ------------------------------------------- live CRM (WordPress) */
  var ENQ_STATUS = { "new": "New", open: "Open", waiting: "Waiting on customer", resolved: "Resolved", spam: "Spam" };
  var ENQ_KIND = { contact: "Contact form", bulk: "Corporate Bulk", email: "Email" };
  var ENQ_BADGE = { "new": "info", open: "warning", waiting: "muted", resolved: "success", spam: "danger" };
  var enqFilter = { status: "active", search: "" };
  var enqOpen = null;

  function when(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) + ", " +
      d.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" });
  }

  function renderEnquiriesLive() {
    var data = SP.opsData.enquiries();
    var counts = data.counts || {};
    var bar = document.getElementById("enquiries-filter-bar");
    if (bar) bar.hidden = false;
    var sub = document.getElementById("enquiries-sub");
    if (sub) sub.textContent = "Contact form, bulk-order requests and emails to the Foundation's inbox. Newest activity first.";
    var inboxBtn = document.getElementById("enquiries-check-inbox");
    var mail = SP.opsData.mailStatus();
    if (inboxBtn) inboxBtn.hidden = !(mail && mail.enabled);
    SP.qsa("[data-enq-count]").forEach(function (el) {
      var n = counts[el.getAttribute("data-enq-count")] || 0;
      el.textContent = n ? "(" + n + ")" : "";
    });
    SP.qsa("[data-enq-filter]").forEach(function (b) {
      b.classList.toggle("is-active", b.getAttribute("data-enq-filter") === enqFilter.status);
    });
    var countEl = document.getElementById("enquiries-count");
    if (countEl) countEl.textContent = String(counts["new"] || 0);

    var tbody = document.getElementById("enquiries-table-body");
    if (!tbody) return;
    var items = data.items || [];
    if (!items.length) {
      tbody.innerHTML = '<tr><td colspan="7" class="text-center text-muted" style="padding: 3rem;">' +
        (enqFilter.search ? "No enquiries match that search." : "Nothing here.") + "</td></tr>";
      return;
    }
    tbody.innerHTML = items.map(function (e) {
      var waitingOnUs = e.last_from === "in" && e.status !== "resolved" && e.status !== "spam";
      return (
        "<tr>" +
        '<td><span class="admin-badge admin-badge--' + (e.kind === "bulk" ? "warning" : "info") + '">' + SP.esc(ENQ_KIND[e.kind] || e.kind) + "</span>" +
        '<br><span class="text-xs text-muted">' + SP.esc(when(e.updated)) + "</span></td>" +
        '<td style="white-space:nowrap;"><strong class="font-mono">' + SP.esc(e.ref) + "</strong></td>" +
        "<td><strong>" + SP.esc(e.name) + '</strong><br><span class="text-xs text-muted">' + SP.esc(e.company || e.email) + "</span></td>" +
        '<td style="white-space:nowrap;">' + SP.esc(e.phone || "\u2014") + "</td>" +
        '<td><span class="text-sm"><strong>' + SP.esc(e.subject) + "</strong><br>" + SP.esc(e.summary.slice(0, 90)) + (e.summary.length > 90 ? "\u2026" : "") + "</span></td>" +
        '<td><span class="admin-badge admin-badge--' + (ENQ_BADGE[e.status] || "muted") + '">' + SP.esc(ENQ_STATUS[e.status] || e.status) + "</span>" +
        (waitingOnUs && e.messages > 1 ? '<br><span class="text-xs" style="color:#B45309;">Customer replied</span>' : "") +
        (e.owner ? '<br><span class="text-xs text-muted">' + SP.esc(e.owner.name) + "</span>" : "") + "</td>" +
        '<td class="td-actions"><div class="adm-table-actions">' +
        '<button class="adm-icon-btn" data-open-enquiry="' + e.id + '" title="Open conversation" aria-label="Open ' + SP.esc(e.ref) + '">' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>' +
        "</button>" +
        "</div></td>" +
        "</tr>"
      );
    }).join("");
    tbody.querySelectorAll("[data-open-enquiry]").forEach(function (btn) {
      btn.addEventListener("click", function () { openEnquiry(Number(btn.getAttribute("data-open-enquiry"))); });
    });
  }

  function reloadEnquiries() {
    return SP.opsData.loadEnquiries(enqFilter).then(function () {
      renderEnquiriesLive();
      renderOverview();
    }, liveError);
  }

  function threadMarkup(t) {
    var styles = {
      "in": "background:#F8FAFC;border:1px solid var(--adm-border);",
      out: "background:#EFF6FF;border:1px solid #BFDBFE;margin-left:2rem;",
      note: "background:#FFFBEB;border:1px dashed #FCD34D;"
    };
    if (t.type === "event") {
      return '<div class="text-xs text-muted" style="text-align:center;">' + SP.esc(when(t.at)) + " \u00b7 " +
        SP.esc(t.body) + (t.by ? " (" + SP.esc(t.by) + ")" : "") + "</div>";
    }
    var label = t.type === "in" ? (t.by || "Customer") + (t.channel === "email" ? " \u00b7 by email" : " \u00b7 website form")
      : t.type === "out" ? "Reply by " + (t.by || "staff") : "Internal note \u00b7 " + (t.by || "staff");
    return (
      '<div style="' + (styles[t.type] || "") + 'border-radius:8px;padding:0.7rem 0.9rem;">' +
      '<div class="text-xs text-muted" style="display:flex;justify-content:space-between;gap:1rem;margin-bottom:0.3rem;">' +
      "<strong>" + SP.esc(label) + "</strong><span>" + SP.esc(when(t.at)) + "</span></div>" +
      '<div class="text-sm" style="white-space:pre-wrap;word-break:break-word;">' + SP.esc(t.body) + "</div></div>"
    );
  }

  function fillEnquiry(e) {
    enqOpen = e;
    var set = function (id, value) { var el = document.getElementById(id); if (el) el.textContent = value; };
    set("enq-ref", e.ref);
    set("enq-received", when(e.received));
    set("enq-name", e.name);
    set("enq-company", e.company || "\u2014");
    set("enq-kind", ENQ_KIND[e.kind] || e.kind);
    var email = document.getElementById("enq-email");
    email.textContent = e.email || "\u2014";
    if (e.email) email.href = "mailto:" + e.email; else email.removeAttribute("href");
    var phone = document.getElementById("enq-phone");
    phone.textContent = e.phone || "\u2014";
    if (e.phone) phone.href = "tel:+91" + e.phone; else phone.removeAttribute("href");

    var d = e.details || {};
    var lines = [];
    (d.products || []).forEach(function (p) { lines.push(SP.esc(p.name) + " \u00d7 " + Number(p.qty)); });
    if (d.required_by) lines.push("Required by " + SP.esc(d.required_by));
    if (d.logo_name) lines.push("Logo file chosen: " + SP.esc(d.logo_name) + " (ask the customer to email it)");
    document.getElementById("enq-details-wrap").hidden = !lines.length;
    document.getElementById("enq-details").innerHTML = lines.join("<br>");

    var thread = document.getElementById("enq-thread");
    thread.innerHTML = (e.thread || []).map(threadMarkup).join("");
    thread.scrollTop = thread.scrollHeight;

    document.getElementById("enq-status").value = e.status;
    var owner = document.getElementById("enq-owner");
    owner.value = String(e.owner ? e.owner.id : 0);
  }

  function openEnquiry(id) {
    var modal = document.getElementById("enquiry-modal");
    Promise.all([SP.opsData.getEnquiry(id), SP.opsData.loadStaff()]).then(function (r) {
      var owner = document.getElementById("enq-owner");
      owner.innerHTML = '<option value="0">Unassigned</option>' + r[1].map(function (u) {
        return '<option value="' + u.id + '">' + SP.esc(u.name) + "</option>";
      }).join("");
      document.getElementById("enq-message").value = "";
      fillEnquiry(r[0]);
      openModal(modal);
    }).catch(liveError);
  }

  function enqAction(btn, label, job, done) {
    if (!enqOpen || btn.disabled) return;
    var orig = btn.textContent;
    btn.disabled = true;
    btn.textContent = label;
    job().then(function (e) {
      if (e && e.ref) fillEnquiry(e);
      if (done) done(e);
      reloadEnquiries();
    }).catch(liveError).then(function () {
      btn.disabled = false;
      btn.textContent = orig;
    });
  }

  function bindEnquiryActions() {
    if (!LIVE) return;
    SP.qsa("[data-enq-filter]").forEach(function (b) {
      b.addEventListener("click", function () {
        enqFilter.status = b.getAttribute("data-enq-filter");
        reloadEnquiries();
      });
    });
    var search = document.getElementById("enquiries-search");
    var timer = null;
    if (search) {
      search.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          enqFilter.search = search.value.trim();
          reloadEnquiries();
        }, 350);
      });
    }
    var inboxBtn = document.getElementById("enquiries-check-inbox");
    if (inboxBtn) {
      inboxBtn.addEventListener("click", function () {
        inboxBtn.disabled = true;
        SP.opsData.checkInbox().then(function (r) {
          var log = (r.log || []).filter(function (l) { return /added|new ENQ/.test(l); });
          toast(r.ok ? (log.length ? log.length + " email(s) filed." : "No new enquiries in the inbox.") : "Inbox check failed: " + r.message, r.ok ? "success" : "error");
          return reloadEnquiries();
        }).catch(liveError).then(function () { inboxBtn.disabled = false; });
      });
    }

    var message = document.getElementById("enq-message");
    document.getElementById("enq-send-reply").addEventListener("click", function () {
      var body = message.value.trim();
      if (!body) { toast("Write the reply first.", "error"); return; }
      if (!confirm("Send this reply by email to " + enqOpen.email + "?")) return;
      enqAction(this, "Sending\u2026", function () { return SP.opsData.replyEnquiry(enqOpen.id, body); }, function () {
        message.value = "";
        toast("Reply sent to " + enqOpen.email + ".", "success");
      });
    });
    document.getElementById("enq-add-note").addEventListener("click", function () {
      var body = message.value.trim();
      if (!body) { toast("Write the note first.", "error"); return; }
      enqAction(this, "Saving\u2026", function () { return SP.opsData.noteEnquiry(enqOpen.id, body); }, function () {
        message.value = "";
        toast("Note saved.", "success");
      });
    });
    document.getElementById("enq-save").addEventListener("click", function () {
      var change = {
        status: document.getElementById("enq-status").value,
        owner: Number(document.getElementById("enq-owner").value) || 0
      };
      enqAction(this, "Saving\u2026", function () { return SP.opsData.updateEnquiry(enqOpen.id, change); }, function () {
        toast("Enquiry " + enqOpen.ref + " updated.", "success");
      });
    });
    document.getElementById("enq-delete").addEventListener("click", function () {
      if (!confirm("Delete " + enqOpen.ref + "? To keep it out of the list but on record, set the status to Spam or Resolved instead.")) return;
      var ref = enqOpen.ref;
      enqAction(this, "Deleting\u2026", function () { return SP.opsData.deleteEnquiry(enqOpen.id); }, function () {
        closeAllModals();
        toast(ref + " deleted.", "success");
      });
    });
  }

  /* ======================================================= 6. BACKUP PANEL */
  function bindBackupActions() {
    // Export complete backup
    var downloadBtn = document.getElementById("backup-download-btn");
    if (LIVE) {
      // Live: the archive comes from WordPress; demo data has no place here.
      var seed = document.getElementById("backup-seed-btn");
      if (seed) seed.hidden = true;
      var intro = document.querySelector("#panel-backup .admin-card__body > p");
      if (intro) {
        intro.textContent = "Download a JSON archive of the live data: orders, enquiries with their conversations, products, articles and site content. " +
          "Full backups of the website files and database are made by the hosting (cPanel \u2192 Backups).";
      }
      if (downloadBtn) {
        downloadBtn.addEventListener("click", function () {
          var label = downloadBtn.textContent;
          downloadBtn.disabled = true;
          downloadBtn.textContent = "Preparing\u2026";
          SP.ops.get("/spf/v1/backup").then(function (dump) {
            downloadBlob(JSON.stringify(dump, null, 2), "swachhatapukare_backup_" + new Date().toISOString().slice(0, 10) + ".json", "application/json");
            toast("Backup downloaded: " + dump.orders.length + " orders, " + dump.enquiries.length + " enquiries.", "success");
          }).catch(liveError).then(function () {
            downloadBtn.disabled = false;
            downloadBtn.textContent = label;
          });
        });
      }
      return;
    }
    if (downloadBtn) {
      downloadBtn.addEventListener("click", function () {
        var dump = {
          timestamp: new Date().toISOString(),
          orders: SP.store ? SP.store.getOrders() : [],
          custom_products: JSON.parse(window.localStorage.getItem("sp_custom_products") || "[]"),
          custom_impact: JSON.parse(window.localStorage.getItem("sp_custom_impact") || "{}"),
          blog_posts: JSON.parse(window.localStorage.getItem("sp_blog_posts") || "[]"),
          custom_copy: JSON.parse(window.localStorage.getItem("sp_custom_copy") || "{}"),
          custom_foundation: JSON.parse(window.localStorage.getItem("sp_custom_foundation") || "{}"),
          custom_categories: JSON.parse(window.localStorage.getItem("sp_custom_categories") || "[]"),
          gallery_photos: (SP.config && SP.config.GALLERY) || [],
          enquiries: SP.store ? SP.store.getEnquiries() : [],
          bulk_enquiries: SP.store ? SP.store.getBulkEnquiries() : []
        };
        var jsonStr = JSON.stringify(dump, null, 2);
        downloadBlob(jsonStr, "swachhatapukare_backup_" + new Date().toISOString().slice(0, 10) + ".json", "application/json");
        toast("Full backup archive downloaded.");
      });
    }

    // Seed Demo Data button
    var seedBtn = document.getElementById("backup-seed-btn");
    if (seedBtn) {
      seedBtn.addEventListener("click", function () {
        if (!confirm("This will load demo orders and customer leads for testing. Proceed?")) return;
        seedDemoData();
        toast("Demo store and billing data loaded successfully.");
        renderOverview();
        renderOrders();
        renderEnquiries();
      });
    }
  }

  function seedDemoData() {
    var demoOrders = [
      {
        id: "SPF-20261024-0012",
        placedAt: new Date(Date.now() - 3600000 * 48).toISOString(),
        items: [
          { id: 1, sku: "SP-OE-001", name: "File-Folder", category: "Office Essentials", qty: 4, unit: 180, lineTotal: 720 },
          { id: 2, sku: "SP-OE-002", name: "Note Book", category: "Office Essentials", qty: 2, unit: 220, lineTotal: 440 }
        ],
        subtotal: 1160,
        shipping: 0,
        total: 1160,
        status: "processing",
        payment: { method: "upi", status: "paid" },
        customer: { name: "Ananya Sharma", email: "ananya.s@tatasteel.com", phone: "+91 98351 22440" },
        address: { line1: "Flat 4B, Circuit House Area", city: "Jamshedpur", state: "Jharkhand", pincode: "831001" }
      },
      {
        id: "SPF-20261022-0009",
        placedAt: new Date(Date.now() - 3600000 * 96).toISOString(),
        items: [
          { id: 3, sku: "SP-OE-003", name: "Writing Pad", category: "Office Essentials", qty: 10, unit: 150, lineTotal: 1500 }
        ],
        subtotal: 1500,
        shipping: 0,
        total: 1500,
        status: "delivered",
        payment: { method: "cod", status: "paid" },
        customer: { name: "Rajesh Murmu", email: "rajesh.murmu@gmail.com", phone: "+91 94311 88720" },
        address: { line1: "Plot 12, Bistupur Main Road", city: "Jamshedpur", state: "Jharkhand", pincode: "831001" }
      }
    ];

    var demoBulk = [
      {
        ref: "SPB-20261025-0004",
        at: new Date(Date.now() - 3600000 * 24).toISOString(),
        data: {
          name: "Siddharth Sen",
          org: "Tata Motors CSR Wing",
          email: "ssen@tatamotors.com",
          phone: "+91 99343 11200",
          notes: "Need 250 units of conference file folders and desk organizers for upcoming sustainability summit."
        },
        status: "New"
      }
    ];

    try {
      window.localStorage.setItem("sp_orders", JSON.stringify(demoOrders));
      window.localStorage.setItem("sp_bulk_enquiries", JSON.stringify(demoBulk));
    } catch (e) { /* ignore */ }
  }

  /* ============================================================== UTILITIES */
  function openModal(modal) {
    if (!modal) return;
    modal.hidden = false;
    modal.classList.add("is-open");
    modal.style.display = "flex";
    document.body.classList.add("modal-open");
  }

  function closeAllModals() {
    document.querySelectorAll(".admin-modal-backdrop").forEach(function (m) {
      m.hidden = true;
      m.classList.remove("is-open");
      m.style.display = "none";
    });
    document.body.classList.remove("modal-open");
  }

  function getStatusBadgeClass(status) {
    status = (status || "").toLowerCase();
    if (status === "delivered" || status === "completed") return "success";
    if (status === "shipped" || status === "packed" || status === "out-for-delivery") return "info";
    if (status === "processing" || status === "pending" || status === "on-hold") return "warning";
    if (status === "cancelled" || status === "refunded" || status === "failed") return "danger";
    return "muted";
  }

  var STATUS_LABELS = {
    pending: "Pending payment", "on-hold": "On hold", processing: "Processing", packed: "Packed",
    shipped: "Shipped", "out-for-delivery": "Out for delivery", completed: "Delivered", delivered: "Delivered",
    cancelled: "Cancelled", refunded: "Refunded", failed: "Failed"
  };
  function statusLabel(status) {
    return STATUS_LABELS[status] || status;
  }

  /* Live orders open the GST invoice; demo orders the in-browser one */
  function invoiceLink(order) {
    return LIVE ? "https://shop.swachhatapukare.com/invoice.html?order=" + encodeURIComponent(order.id) : "https://shop.swachhatapukare.com/invoice.html?id=" + encodeURIComponent(order.id);
  }

  function toast(message, type) {
    var el = document.getElementById("admin-toast");
    if (!el) return;
    el.textContent = message;
    el.style.borderLeft = type === "error" ? "4px solid var(--adm-danger)" : "4px solid var(--adm-success)";
    el.classList.add("is-visible");
    setTimeout(function () {
      el.classList.remove("is-visible");
    }, 3200);
  }

  function downloadBlob(content, filename, contentType) {
    var blob = new Blob([content], { type: contentType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  document.addEventListener("DOMContentLoaded", init);

})(window.SP);

