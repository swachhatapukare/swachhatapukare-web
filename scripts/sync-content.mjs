#!/usr/bin/env node
/**
 * Pull website content from the CMS (cms.swachhatapukare.com) into the repo.
 *
 *   node scripts/sync-content.mjs            # uses https://cms.swachhatapukare.com
 *   CMS_URL=http://localhost:8099 node scripts/sync-content.mjs
 *
 * Reads GET /wp-json/spf/v1/export (public website content only) and writes:
 *   assets/content/cms.js        SP.cmsContent = { products, categories, posts, copy, … }
 *   assets/images/cms/…          every CMS image, resized and converted to WebP
 *
 * The pages load cms.js after data.js; assets/js/content.js applies it over
 * the built-in defaults. Run by .github/workflows/sync-content.yml, which
 * commits the result and redeploys the sites. Needs `sharp` (npm i --no-save sharp).
 */

import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CMS_URL = (process.env.CMS_URL || "https://cms.swachhatapukare.com").replace(/\/+$/, "");
const CMS_HOST = new URL(CMS_URL).host;
// Media links name the public CMS host; when CMS_URL points elsewhere
// (a local copy), those files are fetched from CMS_URL instead.
const PUBLIC_HOST = "cms.swachhatapukare.com";
const OUT_JS = path.join(ROOT, "assets/content/cms.js");
const IMG_DIR = "assets/images/cms";
const MAX_IMAGE_BYTES = 20 * 1024 * 1024;
const SIZES = { products: 1200, gallery: 1600, pages: 1600, blog: 1600 };

let sharp;
try {
  sharp = (await import("sharp")).default;
} catch {
  console.error("sharp is missing: run `npm install --no-save sharp` first.");
  process.exit(1);
}

/* ------------------------------------------------------------- helpers */
async function getJson(url) {
  const res = await fetch(url, { headers: { Accept: "application/json", "User-Agent": "spf-sync" } });
  if (!res.ok) throw new Error(`${url} → HTTP ${res.status}`);
  return res.json();
}

const written = new Set();
const cache = new Map();

/** Download a CMS image and store it as WebP. Returns the site path. */
async function image(url, kind, name) {
  if (!url) return "";
  if (!/^https?:\/\//i.test(url)) return url; // already a site path (assets/…)
  const u = new URL(url);
  if (u.host === PUBLIC_HOST && CMS_HOST !== PUBLIC_HOST) {
    url = CMS_URL + u.pathname;
  } else if (u.host !== CMS_HOST) {
    console.warn(`  skipped image from another host: ${url}`);
    return "";
  }
  const rel = `${IMG_DIR}/${kind}/${name}.webp`;
  if (cache.has(url + rel)) return cache.get(url + rel);

  const res = await fetch(url, { headers: { "User-Agent": "spf-sync" } });
  if (!res.ok) throw new Error(`image ${url} → HTTP ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_IMAGE_BYTES) throw new Error(`image too large: ${url}`);

  const webp = await sharp(buf, { failOn: "error" })
    .rotate() // respect camera orientation
    .resize({ width: SIZES[kind], height: SIZES[kind], fit: "inside", withoutEnlargement: true })
    .webp({ quality: 80, effort: 5 })
    .toBuffer();

  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  if (!fs.existsSync(abs) || !fs.readFileSync(abs).equals(webp)) fs.writeFileSync(abs, webp);
  written.add(rel);
  cache.set(url + rel, rel);
  return rel;
}

const shortHash = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 10);
const safeName = (s) => String(s).toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "x";

/** The built-in catalogue, to keep its product order and category colours. */
function builtIn() {
  const ctx = { window: {}, console };
  ctx.window = ctx;
  vm.createContext(ctx);
  for (const f of ["assets/js/config.js", "assets/js/data.js"]) {
    try {
      vm.runInContext(fs.readFileSync(path.join(ROOT, f), "utf8"), ctx, { filename: f });
    } catch (e) {
      console.warn(`  could not read ${f}: ${e.message}`);
    }
  }
  const SP = ctx.SP || {};
  return { products: SP.products || [], categories: (SP.config && SP.config.CATEGORIES) || [] };
}

/* ---------------------------------------------------------------- main */
console.log(`Reading ${CMS_URL}/wp-json/spf/v1/export`);
const data = await getJson(`${CMS_URL}/wp-json/spf/v1/export`);
const base = builtIn();

// Products: keep the built-in order for known SKUs, new ones after.
const order = new Map(base.products.map((p, i) => [p.sku, i]));
data.products.sort((a, b) => (order.get(a.sku) ?? 1e6 + a.id) - (order.get(b.sku) ?? 1e6 + b.id));
for (const p of data.products) {
  const imgs = [];
  for (let i = 0; i < p.images.length; i++) {
    imgs.push(await image(p.images[i], "products", `${safeName(p.slug)}-${i + 1}`));
  }
  p.images = imgs.filter(Boolean);
  p.image = p.images[0] || "";
}

// Categories: keep each one's colour; new ones get the office tint.
const tints = new Map(base.categories.map((c) => [c.name.toLowerCase(), c.tint]));
data.categories = data.categories.map((c) => ({ ...c, tint: tints.get(c.name.toLowerCase()) || "--c-cat-office" }));

// Articles
if (Array.isArray(data.posts)) {
  for (const post of data.posts) {
    post.image = await image(post.image, "blog", safeName(post.slug));
  }
}

// Gallery and page images
if (Array.isArray(data.gallery)) {
  for (const g of data.gallery) {
    g.src = await image(g.src, "gallery", shortHash(g.src || ""));
  }
  data.gallery = data.gallery.filter((g) => g.src);
}
for (const [key, page] of Object.entries(data.copy || {})) {
  for (const sec of page.sections || []) {
    if (sec.image) sec.image = await image(sec.image, "pages", `${safeName(key)}-${shortHash(sec.image)}`);
  }
}

// Remove images the CMS no longer uses.
const imgRoot = path.join(ROOT, IMG_DIR);
if (fs.existsSync(imgRoot)) {
  for (const kind of fs.readdirSync(imgRoot)) {
    for (const f of fs.readdirSync(path.join(imgRoot, kind))) {
      const rel = `${IMG_DIR}/${kind}/${f}`;
      if (!written.has(rel)) fs.rmSync(path.join(ROOT, rel));
    }
  }
}

const content = {
  version: data.version,
  products: data.products,
  categories: data.categories,
  posts: data.posts,
  copy: data.copy,
  foundation: data.foundation,
  impact: data.impact,
  gallery: data.gallery,
};
const js =
  "/* Generated by scripts/sync-content.mjs from the CMS. Do not edit: change\n" +
  "   the content in the Operations Portal instead. */\n" +
  "window.SP = window.SP || {};\n" +
  "SP.cmsContent = " + JSON.stringify(content, null, 1) + ";\n";
fs.mkdirSync(path.dirname(OUT_JS), { recursive: true });
const before = fs.existsSync(OUT_JS) ? fs.readFileSync(OUT_JS, "utf8") : "";
if (before !== js) fs.writeFileSync(OUT_JS, js);

console.log(
  `${data.products.length} products, ${data.categories.length} categories, ` +
  `${Array.isArray(data.posts) ? data.posts.length : "built-in"} articles, ` +
  `${Array.isArray(data.gallery) ? data.gallery.length : "built-in"} gallery photos, ` +
  `${Object.keys(data.copy || {}).length} edited pages, ${written.size} images` +
  (before === js ? " (no changes)" : "")
);
