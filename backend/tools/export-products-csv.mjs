#!/usr/bin/env node
/* export-products-csv.mjs — writes the current catalogue (assets/js/data.js)
 * as a WooCommerce product import CSV (WooCommerce → Products → Import).
 *
 * - Simple products, plus variable products with one variation per variant.
 * - SKUs are kept, so the shop pages can match WooCommerce products by SKU.
 * - Images point at the live shop site; WooCommerce downloads them on import.
 * - Weight, box size and stock are left blank on purpose: fill them in from
 *   real measurements before enabling shipping.
 *
 * Usage: node backend/tools/export-products-csv.mjs [out.csv]
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.resolve(process.argv[2] || path.join(ROOT, "backend/woocommerce-products.csv"));
const IMAGE_BASE = "https://shop.swachhatapukare.com/assets/images/products/";

const sandbox = { window: { localStorage: { getItem: () => null } } };
sandbox.window.SP = {};
sandbox.SP = sandbox.window.SP;
vm.runInNewContext(fs.readFileSync(path.join(ROOT, "assets/js/data.js"), "utf8"), sandbox);
const products = sandbox.SP.products;

const COLUMNS = [
  "Type", "SKU", "Name", "Published", "Is featured?", "Visibility in catalog",
  "Short description", "Description", "Tax status", "Tax class", "In stock?", "Stock",
  "Weight (kg)", "Length (cm)", "Width (cm)", "Height (cm)",
  "Regular price", "Categories", "Tags", "Images", "Parent",
  "Attribute 1 name", "Attribute 1 value(s)", "Attribute 1 visible", "Attribute 1 global",
  "Attribute 2 name", "Attribute 2 value(s)", "Attribute 2 visible", "Attribute 2 global",
  "Position"
];

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const csv = (v) => {
  const s = v === undefined || v === null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
const images = (slug) =>
  [1, 2, 3]
    .filter((n) => fs.existsSync(path.join(ROOT, `assets/images/products/${slug}-${n}.jpg`)))
    .map((n) => `${IMAGE_BASE}${slug}-${n}.jpg`)
    .join(", ");
const optionName = (variants) => {
  const names = variants.map((v) => v.name.toLowerCase());
  if (names.every((n) => n.endsWith("design"))) return "Design";
  if (names.every((n) => n.endsWith("size"))) return "Size";
  return "Option";
};

const rows = [];
for (const p of products) {
  const variable = Array.isArray(p.variants) && p.variants.length > 1;
  const attrs = [];
  if (variable) attrs.push([optionName(p.variants), p.variants.map((v) => v.name).join(", "), 1, 0]);
  if (p.dimensions) attrs.push(["Dimensions", p.dimensions, 1, 0]);

  rows.push({
    "Type": variable ? "variable" : "simple",
    "SKU": p.sku,
    "Name": p.name,
    "Published": 1,
    "Is featured?": p.featured ? 1 : 0,
    "Visibility in catalog": "visible",
    "Short description": p.short_description,
    "Description": p.description,
    "Tax status": "taxable",
    "In stock?": p.stock_status === "instock" ? 1 : 0,
    "Regular price": variable ? "" : p.price,
    "Categories": p.category,
    "Tags": (p.tags || []).join(", "),
    "Images": images(p.slug),
    ...Object.fromEntries(attrs.flatMap((a, i) => [
      [`Attribute ${i + 1} name`, a[0]], [`Attribute ${i + 1} value(s)`, a[1]],
      [`Attribute ${i + 1} visible`, a[2]], [`Attribute ${i + 1} global`, a[3]]
    ]))
  });

  if (variable) {
    p.variants.forEach((v, i) => {
      rows.push({
        "Type": "variation",
        "SKU": `${p.sku}-${slugify(v.name).toUpperCase()}`,
        "Name": `${p.name} - ${v.name}`,
        "Published": 1,
        "Visibility in catalog": "visible",
        "Tax status": "taxable",
        "Tax class": "parent",
        "In stock?": 1,
        "Regular price": v.price,
        "Parent": p.sku,
        "Attribute 1 name": attrs[0][0],
        "Attribute 1 value(s)": v.name,
        "Attribute 1 global": 0,
        "Position": i + 1
      });
    });
  }
}

const out = [COLUMNS.join(",")].concat(rows.map((r) => COLUMNS.map((c) => csv(r[c])).join(","))).join("\n") + "\n";
fs.writeFileSync(OUT, out);
console.log(`${products.length} products, ${rows.length} rows → ${path.relative(ROOT, OUT)}`);
