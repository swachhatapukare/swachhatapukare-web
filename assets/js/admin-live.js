/* admin-live.js — live data for the Operations Portal (WooCommerce / WordPress).
   Loads into the same shapes the portal already renders (SP.products,
   SP.config.CATEGORIES, …) and saves changes back through SP.ops. */

(function (SP) {
  "use strict";

  if (!SP.ops) return;
  var ops = SP.ops;
  var DEFAULT_TINT = "--c-cat-office";

  function text(html) {
    var div = document.createElement("div");
    div.innerHTML = String(html || "");
    return (div.textContent || "").trim();
  }

  function paragraphsHtml(s) {
    return String(s || "").split(/\n{2,}/).map(function (p) { return p.trim(); }).filter(Boolean)
      .map(function (p) { return "<p>" + SP.esc(p).replace(/\n/g, "<br>") + "</p>"; }).join("\n");
  }

  /* data:image/webp;base64,… → Blob */
  function dataUrlToBlob(dataUrl) {
    var parts = String(dataUrl).split(",");
    var mime = (parts[0].match(/data:([^;]+)/) || [])[1] || "application/octet-stream";
    var bin = atob(parts[1] || "");
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
  }

  function slugify(s) {
    return String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  }

  /* Upload an image (data URL or File) to the media library. → attachment */
  function uploadImage(source, name, alt) {
    var blob = typeof source === "string" ? dataUrlToBlob(source) : source;
    var ext = (blob.type.split("/")[1] || "jpg").replace("jpeg", "jpg");
    var filename = slugify(name || "image") + "." + ext;
    return ops.post("/wp/v2/media", blob, { filename: filename }).then(function (media) {
      if (!alt) return media;
      return ops.post("/wp/v2/media/" + media.id, { alt_text: alt, title: name || "" });
    });
  }

  /* ------------------------------------------------------------ catalogue */
  var catById = {};

  function mapCategory(c, known) {
    var existing = (known || []).filter(function (k) {
      return (k.name || "").toLowerCase() === text(c.name).toLowerCase() || k.slug === c.slug;
    })[0];
    return {
      id: c.id,
      name: text(c.name),
      slug: c.slug,
      count: c.count,
      tint: existing ? existing.tint : DEFAULT_TINT
    };
  }

  function attr(p, name) {
    var a = (p.attributes || []).filter(function (x) { return (x.name || "").toLowerCase() === name.toLowerCase(); })[0];
    return a && a.options && a.options.length ? a.options[0] : "";
  }

  function mapProduct(p, variations) {
    var cat = (p.categories || []).filter(function (c) { return c.slug !== "uncategorized"; })[0];
    var variants = (variations || []).map(function (v) {
      var opt = (v.attributes || []).map(function (a) { return a.option; }).join(" / ");
      return { id: v.id, wc_id: v.id, sku: v.sku, name: opt, price: Number(v.regular_price || v.price || 0) };
    });
    return {
      id: p.id,
      wc: true,
      type: p.type,
      status: p.status,
      sku: p.sku,
      slug: p.slug,
      name: text(p.name),
      category: cat ? text(cat.name) : "",
      categoryId: cat ? cat.id : null,
      short_description: text(p.short_description),
      description: text(p.description),
      price: Number(p.regular_price || p.price || (variants[0] && variants[0].price) || 0),
      variants: variants,
      dimensions: attr(p, "Dimensions"),
      tags: (p.tags || []).map(function (t) { return text(t.name); }),
      stock_qty: p.manage_stock ? Number(p.stock_quantity || 0) : null,
      manage_stock: !!p.manage_stock,
      low_stock: p.low_stock_amount != null ? Number(p.low_stock_amount) : null,
      stock_status: p.stock_status,
      featured: !!p.featured,
      image: p.images && p.images[0] ? p.images[0].src : "",
      images: (p.images || []).map(function (i) { return { id: i.id, src: i.src, alt: i.alt }; }),
      attributes: p.attributes || [],
      hsn: p.spf_hsn || "",
      weight: p.weight,
      wc_dimensions: p.dimensions
    };
  }

  function loadCatalog() {
    var known = (SP.config.CATEGORIES || []).slice();
    return Promise.all([
      ops.getAll("/wc/v3/products/categories?hide_empty=false"),
      ops.getAll("/wc/v3/products?status=any&orderby=id&order=asc")
    ]).then(function (res) {
      var cats = res[0].filter(function (c) { return c.slug !== "uncategorized"; }).map(function (c) { return mapCategory(c, known); });
      catById = {};
      cats.forEach(function (c) { catById[c.id] = c; });
      var variable = res[1].filter(function (p) { return p.type === "variable"; });
      return Promise.all(variable.map(function (p) {
        return ops.getAll("/wc/v3/products/" + p.id + "/variations");
      })).then(function (vars) {
        var varsById = {};
        variable.forEach(function (p, i) { varsById[p.id] = vars[i]; });
        SP.config.CATEGORIES = cats;
        SP.categories = function () { return SP.config.CATEGORIES.slice(); };
        SP.products = res[1].map(function (p) { return mapProduct(p, varsById[p.id]); });
        return SP.products;
      });
    });
  }

  function categoryByName(name) {
    return (SP.config.CATEGORIES || []).filter(function (c) {
      return (c.name || "").toLowerCase() === String(name || "").toLowerCase();
    })[0] || null;
  }

  function createCategory(name) {
    var found = categoryByName(name);
    if (found && found.id) return Promise.resolve(found);
    return ops.post("/wc/v3/products/categories", { name: name }).then(function (c) {
      var cat = mapCategory(c, SP.config.CATEGORIES);
      SP.config.CATEGORIES = (SP.config.CATEGORIES || []).filter(function (x) { return x.name !== cat.name; }).concat([cat]);
      catById[cat.id] = cat;
      return cat;
    });
  }

  function replaceInList(updated) {
    var idx = SP.products.findIndex(function (p) { return p.id === updated.id; });
    if (idx === -1) SP.products.push(updated);
    else SP.products[idx] = updated;
    return updated;
  }

  /* Re-read one product (with variations) after a change */
  function refreshProduct(p) {
    if (p.type !== "variable") return Promise.resolve(replaceInList(mapProduct(p, [])));
    return ops.getAll("/wc/v3/products/" + p.id + "/variations").then(function (vars) {
      return replaceInList(mapProduct(p, vars));
    });
  }

  /* Stock is kept per product (variable products share the parent's stock). */
  function setStock(id, qty) {
    qty = Math.max(0, Math.round(Number(qty) || 0));
    return ops.put("/wc/v3/products/" + id, { manage_stock: true, stock_quantity: qty }).then(refreshProduct);
  }

  /* f: { id?, sku, name, category, price, stock, dimensions, description, image (data URL or URL) } */
  function saveProduct(f) {
    var existing = f.id ? SP.products.filter(function (p) { return p.id === Number(f.id); })[0] : null;
    return createCategory(f.category).then(function (cat) {
      var imageStep = Promise.resolve(null);
      if (f.image && f.image.indexOf("data:") === 0) imageStep = uploadImage(f.image, f.name, f.name);
      return imageStep.then(function (media) {
        var attributes = ((existing && existing.attributes) || []).filter(function (a) {
          return (a.name || "").toLowerCase() !== "dimensions";
        }).map(function (a) {
          return { id: a.id, name: a.name, position: a.position, visible: a.visible, variation: a.variation, options: a.options };
        });
        if (f.dimensions) attributes.push({ name: "Dimensions", visible: true, variation: false, options: [f.dimensions] });

        var body = {
          name: f.name,
          sku: f.sku,
          categories: [{ id: cat.id }],
          description: paragraphsHtml(f.description),
          attributes: attributes,
          spf_hsn: String(f.hsn || "").replace(/\D/g, "")
        };
        // Start tracking stock only when a number is given; editing an
        // untracked product's text must not mark it out of stock.
        if (!existing || existing.manage_stock || Number(f.stock) > 0) {
          body.manage_stock = true;
          body.stock_quantity = Math.max(0, Math.round(Number(f.stock) || 0));
        }
        if (!existing || existing.type !== "variable") body.regular_price = String(Number(f.price) || 0);
        if (!existing) {
          body.type = "simple";
          body.status = "publish";
          body.short_description = paragraphsHtml(String(f.description || "").split(/(?<=\.)\s/)[0]);
          body.tax_status = "taxable";
        }
        if (media) {
          var others = ((existing && existing.images) || []).slice(1).map(function (i) { return { id: i.id }; });
          body.images = [{ id: media.id }].concat(others);
        }
        return existing
          ? ops.put("/wc/v3/products/" + existing.id, body)
          : ops.post("/wc/v3/products", body);
      });
    }).then(refreshProduct);
  }

  /* -------------------------------------------------------------- orders */
  var STATE_NAMES = {};
  Object.keys(SP.config.STATE_CODES || {}).forEach(function (name) { STATE_NAMES[SP.config.STATE_CODES[name]] = name; });

  function mapOrder(o) {
    var b = o.billing || {}, sh = o.shipping || {};
    var addr = sh.address_1 ? sh : b;
    var items = (o.line_items || []).map(function (li) {
      var qty = Number(li.quantity) || 1;
      return {
        name: text(li.name), sku: li.sku, qty: qty,
        unit: Math.round((Number(li.subtotal) / qty) * 100) / 100,
        lineTotal: Number(li.subtotal)
      };
    });
    var spf = o.spf || {};
    return {
      id: String(o.number || o.id),
      wcId: o.id,
      placedAt: o.date_created_gmt ? o.date_created_gmt + "Z" : o.date_created,
      customer: { name: [b.first_name, b.last_name].filter(Boolean).join(" "), phone: b.phone, email: b.email },
      address: {
        line1: addr.address_1, line2: addr.address_2, city: addr.city,
        state: STATE_NAMES[addr.state] || addr.state, pincode: addr.postcode
      },
      items: items,
      subtotal: items.reduce(function (s2, i) { return s2 + i.lineTotal; }, 0),
      discount: Number(o.discount_total) || 0,
      shipping: Number(o.shipping_total) || 0,
      gst: Number(o.total_tax) || 0,
      total: Number(o.total) || 0,
      status: o.status,
      note: o.customer_note || "",
      payment: {
        method: o.payment_method,
        title: o.payment_method_title,
        status: o.date_paid ? "paid" : (o.payment_method === "cod" ? "due_on_delivery" : "unpaid")
      },
      invoiceNo: spf.invoice_no || "",
      shipment: { courier: spf.courier || "", awb: spf.awb || "", tracking_url: spf.tracking_url || "" }
    };
  }

  var orders = [];

  function useOrders() {
    SP.store.getOrders = function () { return orders.slice(); };
    SP.store.getOrder = function (id) {
      return orders.filter(function (o) { return o.id === String(id); })[0] || null;
    };
  }

  function loadOrders() {
    useOrders(); // signed in: never show the orders this browser keeps for the shop
    return ops.getAll("/wc/v3/orders?orderby=date&order=desc", 1000).then(function (list) {
      orders = list.map(mapOrder);
      useOrders();
      return orders;
    });
  }

  function replaceOrder(o) {
    var mapped = mapOrder(o);
    var idx = orders.findIndex(function (x) { return x.wcId === mapped.wcId; });
    if (idx === -1) orders.unshift(mapped); else orders[idx] = mapped;
    return mapped;
  }

  /* changes: { status?, courier?, awb?, tracking_url? } */
  function updateOrder(order, changes) {
    if (!order || !order.wcId) {
      return Promise.reject(new Error("This order didn't load from the CMS. Reload the page and try again."));
    }
    var steps = Promise.resolve();
    var sh = order.shipment || {};
    var shipChanged = ["courier", "awb", "tracking_url"].some(function (k) {
      return changes[k] !== undefined && String(changes[k] || "") !== String(sh[k] || "");
    });
    if (shipChanged) {
      steps = steps.then(function () {
        return ops.post("/spf/v1/orders/" + order.wcId + "/shipment", {
          courier: changes.courier || "", awb: changes.awb || "", tracking_url: changes.tracking_url || ""
        });
      });
    }
    return steps.then(function () {
      if (changes.status && changes.status !== order.status) {
        return ops.put("/wc/v3/orders/" + order.wcId, { status: changes.status });
      }
      return ops.get("/wc/v3/orders/" + order.wcId);
    }).then(replaceOrder);
  }

  /* ------------------------------------------------------------- content */
  var content = { copy: {} };
  var publish = null;
  var postsLive = [];
  var categoriesById = {};

  function publishNote() {
    if (publish && publish.configured === false) {
      return " Saved in the CMS; the website will update once publishing is set up.";
    }
    return " The website updates in about 3\u20135 minutes.";
  }

  function applyContent(doc) {
    content = doc.content || {};
    content.copy = content.copy || {};
    publish = doc.publish || publish;
    var cfg = SP.config;
    Object.keys(content.copy).forEach(function (key) {
      cfg.COPY[key] = Object.assign({}, cfg.COPY[key] || {}, content.copy[key]);
    });
    if (content.foundation) Object.assign(cfg.FOUNDATION, content.foundation);
    if (Array.isArray(content.gallery)) cfg.GALLERY = content.gallery;
    if (content.impact) SP.cmsImpact = content.impact;
  }

  function mapPost(p) {
    var cats = (p._embedded && p._embedded["wp:term"] && p._embedded["wp:term"][0]) || [];
    var tags = (p._embedded && p._embedded["wp:term"] && p._embedded["wp:term"][1]) || [];
    var raw = (p.content && (p.content.raw != null ? p.content.raw : text(p.content.rendered))) || "";
    var meta = p.meta || {};
    return {
      id: meta.spf_legacy_id || ("wp-" + p.id),
      wpId: p.id,
      slug: p.slug,
      status: p.status,
      title: text(p.title && (p.title.raw != null ? p.title.raw : p.title.rendered)),
      category: cats[0] ? text(cats[0].name) : "",
      author: meta.spf_author || "",
      authorRole: meta.spf_author_role || "",
      readTime: meta.spf_read_time || "",
      featured: !!meta.spf_featured,
      tint: meta.spf_tint || "",
      excerpt: text(p.excerpt && (p.excerpt.raw != null ? p.excerpt.raw : p.excerpt.rendered)),
      content: String(raw).split(/\n\s*\n/).map(function (x) { return x.trim(); }).filter(Boolean),
      date: new Date(p.date_gmt ? p.date_gmt + "Z" : p.date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
      tags: tags.map(function (t) { return text(t.name); })
    };
  }

  function usePosts() {
    SP.blog = SP.blog || {};
    SP.blog.getAllPosts = function () { return postsLive.slice(); };
    SP.blog.getPostBySlug = function (slug) {
      return postsLive.filter(function (p) { return p.slug === slug || p.id === slug || String(p.wpId) === String(slug); })[0] || null;
    };
  }

  function loadPosts() {
    return ops.get("/spf/v1/blog-import").then(function (st) {
      if (st.imported) return null;
      // First visit: copy the site's built-in articles into WordPress once.
      return ops.post("/spf/v1/blog-import", { posts: (SP.blog && SP.blog.DEFAULT_POSTS) || [] });
    }).then(function () {
      return ops.getAll("/wp/v2/posts?context=edit&status=publish,draft,future,private&_embed=wp:term");
    }).then(function (list) {
      postsLive = list.map(mapPost);
      usePosts();
      return postsLive;
    });
  }

  function loadContent() {
    return Promise.all([
      ops.get("/spf/v1/content").then(applyContent),
      loadPosts().then(loadPostCategories)
    ]);
  }

  /* after loadPosts: a first import creates categories */
  function loadPostCategories() {
    return ops.getAll("/wp/v2/categories?hide_empty=false").then(function (cats) {
      categoriesById = {};
      cats.forEach(function (c) { categoriesById[c.id] = c; });
    });
  }

  function putSection(section, data) {
    return ops.put("/spf/v1/content/" + section, { data: data }).then(function (r) {
      publish = r.publish || publish;
      if (section.indexOf("copy/") === 0) {
        var key = section.slice(5);
        if (r.data) content.copy[key] = r.data; else delete content.copy[key];
      } else {
        content[section] = r.data;
      }
      return r.data;
    });
  }

  /* Upload any freshly picked (data:) images, then return the URL to store */
  function ensureUploaded(src, name) {
    if (!src || String(src).indexOf("data:") !== 0) return Promise.resolve(src || "");
    return uploadImage(src, name, name).then(function (m) { return m.source_url; });
  }

  function savePageCopy(key, copy) {
    var sections = copy.sections || [];
    return sections.reduce(function (p, sec, i) {
      return p.then(function () {
        return ensureUploaded(sec.image, key + "-" + (i + 1)).then(function (url) { if (sec.image) sec.image = url; });
      });
    }, Promise.resolve()).then(function () {
      return putSection("copy/" + key, copy);
    });
  }

  function saveGallery(list) {
    return list.reduce(function (p, item, i) {
      return p.then(function () {
        return ensureUploaded(item.src, "gallery-" + (item.caption || i)).then(function (url) { item.src = url; });
      });
    }, Promise.resolve()).then(function () {
      return putSection("gallery", list);
    }).then(function (saved) {
      SP.config.GALLERY = saved || [];
      return saved;
    });
  }

  function categoryId(name) {
    if (!name) return Promise.resolve(null);
    var found = Object.keys(categoriesById).map(function (k) { return categoriesById[k]; })
      .filter(function (c) { return text(c.name).toLowerCase() === name.toLowerCase(); })[0];
    if (found) return Promise.resolve(found.id);
    return ops.post("/wp/v2/categories", { name: name }).then(function (c) {
      categoriesById[c.id] = c;
      return c.id;
    }, function (err) {
      var termId = err && err.data && err.data.data && err.data.data.term_id;
      if (err && err.code === "term_exists" && termId) {
        return loadPostCategories().then(function () { return termId; });
      }
      throw err;
    });
  }

  /* article: the portal's article form fields */
  function savePost(article) {
    var existing = SP.blog.getPostBySlug(article.id);
    return categoryId(article.category).then(function (catId) {
      var body = {
        title: article.title,
        excerpt: article.excerpt,
        content: (article.content || []).join("\n\n"),
        status: "publish",
        categories: catId ? [catId] : [],
        meta: {
          spf_author: article.author || "",
          spf_author_role: article.authorRole || "",
          spf_read_time: article.readTime || "",
          spf_featured: !!article.featured
        }
      };
      return existing
        ? ops.post("/wp/v2/posts/" + existing.wpId, body)
        : ops.post("/wp/v2/posts", body);
    }).then(function () {
      return loadPosts();
    });
  }

  function deletePost(id) {
    var existing = SP.blog.getPostBySlug(id);
    if (!existing) return Promise.resolve();
    return ops.del("/wp/v2/posts/" + existing.wpId).then(loadPosts);
  }

  function publishNow() {
    return ops.post("/spf/v1/publish", {}).then(function (st) { publish = st; return st; });
  }

  /* ------------------------------------------------------------ enquiries */
  var enquiries = { items: [], counts: {}, total: 0 };
  var staff = null;
  var mail = null;

  function loadEnquiries(filter) {
    filter = filter || {};
    var q = "?per_page=100&status=" + encodeURIComponent(filter.status || "active") +
      (filter.search ? "&search=" + encodeURIComponent(filter.search) : "");
    return ops.get("/spf/v1/enquiries" + q).then(function (r) {
      enquiries = r;
      return r;
    });
  }

  function loadStaff() {
    if (staff) return Promise.resolve(staff);
    return ops.get("/spf/v1/staff").then(function (list) { staff = list; return list; });
  }

  function loadMailStatus() {
    return ops.get("/spf/v1/mail-intake").then(function (st) { mail = st; return st; }, function () { return null; });
  }

  SP.opsData = {
    loadEnquiries: loadEnquiries,
    enquiries: function () { return enquiries; },
    getEnquiry: function (id) { return ops.get("/spf/v1/enquiries/" + id); },
    updateEnquiry: function (id, change) { return ops.request("PATCH", "/spf/v1/enquiries/" + id, change); },
    replyEnquiry: function (id, body) { return ops.post("/spf/v1/enquiries/" + id + "/reply", { body: body }); },
    noteEnquiry: function (id, body) { return ops.post("/spf/v1/enquiries/" + id + "/notes", { body: body }); },
    deleteEnquiry: function (id) { return ops.del("/spf/v1/enquiries/" + id); },
    loadStaff: loadStaff,
    loadMailStatus: loadMailStatus,
    mailStatus: function () { return mail; },
    checkInbox: function () { return ops.post("/spf/v1/mail-intake", {}); },
    loadContent: loadContent,
    savePageCopy: savePageCopy,
    resetPageCopy: function (key) { return putSection("copy/" + key, null); },
    saveFoundation: function (f) { return putSection("foundation", f); },
    saveImpact: function (i) { return putSection("impact", i).then(function (d) { SP.cmsImpact = d; return d; }); },
    saveGallery: saveGallery,
    savePost: savePost,
    deletePost: deletePost,
    publishNow: publishNow,
    publishNote: publishNote,
    isCustomPage: function (key) { return !!content.copy[key]; },
    impact: function () { return content.impact || SP.cmsImpact || null; },
    loadOrders: loadOrders,
    updateOrder: updateOrder,
    useOrders: useOrders,
    loadCatalog: loadCatalog,
    createCategory: createCategory,
    setStock: setStock,
    saveProduct: saveProduct,
    uploadImage: uploadImage,
    dataUrlToBlob: dataUrlToBlob,
    text: text,
    paragraphsHtml: paragraphsHtml
  };
})(window.SP);
