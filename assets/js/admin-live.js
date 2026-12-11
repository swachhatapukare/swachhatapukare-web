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
          attributes: attributes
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

  SP.opsData = {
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
