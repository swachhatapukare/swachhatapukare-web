/* content.js — apply published CMS content (assets/content/cms.js) over the
   site's built-in defaults. Loaded right after data.js on every page.

   Without CMS content (local previews, or before the first publish) nothing
   changes. Products, categories, articles and gallery come wholly from the
   CMS once it has them; page text and Foundation details override field by
   field, so anything not edited keeps its built-in text. */

(function (SP) {
  "use strict";

  var c = SP.cmsContent;
  var cfg = SP.config;
  if (!c || !cfg) return;

  /* ---------------------------------------------------------- catalogue */
  if (Array.isArray(c.products) && c.products.length) {
    // Carts saved before the switch hold the old built-in ids: map them by SKU.
    var legacy = {};
    var legacyVariants = {};
    (SP.products || []).forEach(function (p) {
      legacy[p.id] = p.sku;
      (p.variants || []).forEach(function (v) { legacyVariants[v.id] = v.name; });
    });
    SP.products = c.products.map(function (p) {
      var images = Array.isArray(p.images) ? p.images : [];
      return Object.assign({}, p, { image: images[0] || p.image || "", images: images });
    });
    var bySku = {};
    SP.products.forEach(function (p) { bySku[p.sku] = p; });
    var byId = SP.getProductById;
    SP.getProductById = function (id) {
      return byId(id) || (legacy[id] ? bySku[legacy[id]] || null : null);
    };
    SP.legacyVariantName = function (variantId) { return legacyVariants[variantId] || ""; };
  }

  if (Array.isArray(c.categories) && c.categories.length) {
    cfg.CATEGORIES = c.categories.map(function (cat) {
      return { name: cat.name, slug: cat.slug, tint: cat.tint || "--c-cat-office" };
    });
  }

  /* --------------------------------------------------------- page text */
  if (c.copy && typeof c.copy === "object") {
    cfg.COPY = cfg.COPY || {};
    Object.keys(c.copy).forEach(function (key) {
      cfg.COPY[key] = Object.assign({}, cfg.COPY[key] || {}, c.copy[key]);
    });
  }

  if (c.foundation && typeof c.foundation === "object") {
    Object.keys(c.foundation).forEach(function (k) {
      var v = c.foundation[k];
      if (v !== "" && v !== null && !(Array.isArray(v) && !v.filter(Boolean).length)) cfg.FOUNDATION[k] = v;
    });
  }

  if (Array.isArray(c.gallery) && c.gallery.length) {
    cfg.GALLERY = c.gallery;
  }

  /* Homepage counters (home.js) and articles (blog-data.js) read these */
  SP.cmsImpact = c.impact || null;
  SP.cmsPosts = Array.isArray(c.posts) ? c.posts : null;
})(window.SP);
