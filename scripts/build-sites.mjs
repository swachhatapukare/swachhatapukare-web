#!/usr/bin/env node
/* build-sites.mjs — turns this one repo into three static sites:
 *
 *   dist/www   → www.swachhatapukare.com           (Foundation site)
 *   dist/shop  → shop.swachhatapukare.com          (marketplace)
 *   dist/tedx  → tedxbistupur.swachhatapukare.com  (TEDxBistupur)
 *
 * Every site gets the same CSS, JS and images, so the design is identical.
 * Per site, the build:
 *   - rewrites links to pages that live on another subdomain into absolute URLs
 *     (HTML and the shared JS in assets/js), and fixes canonical URLs;
 *   - replaces those foreign pages with tiny redirect pages, so old links like
 *     www.swachhatapukare.com/shop.html keep working (query + #hash kept);
 *   - sets SP.config.SITE_ROLE so the shared JS knows where it runs;
 *   - writes CNAME, robots.txt, sitemap.xml, .nojekyll, and an index.html home.
 *
 * No dependencies. Usage: node scripts/build-sites.mjs [outDir]
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.resolve(ROOT, process.argv[2] || "dist");
const conf = JSON.parse(fs.readFileSync(path.join(ROOT, "sites.config.json"), "utf8"));
const SITES = conf.sites;
const ROLES = Object.keys(SITES);
const WWW_HOST = SITES.www.host;

const exclude = new Set(conf.exclude);
const shared = new Set(conf.sharedPages || []);
const wwwOnly = new Set(conf.wwwOnlyFiles || []);

const owner = {};
for (const role of ROLES) for (const p of SITES[role].pages || []) owner[p] = role;
const ownerOf = (page) => owner[page] || "www";

const rootEntries = fs.readdirSync(ROOT).filter((n) => !exclude.has(n));
const pages = rootEntries.filter((n) => n.endsWith(".html"));
for (const p of Object.keys(owner)) {
  if (!pages.includes(p)) throw new Error(`sites.config.json lists ${p}, which does not exist`);
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const urlFor = (page) => `https://${SITES[ownerOf(page)].host}/${page}`;

function transform(text, role) {
  // 1. absolute www URLs of pages that moved to a subdomain
  for (const page of pages) {
    const o = ownerOf(page);
    if (o === "www" || shared.has(page)) continue;
    text = text.split(`https://${WWW_HOST}/${page}`).join(urlFor(page));
  }
  // 2. relative links ("shop.html", '/tedxbistupur.html', url=…) to another site's pages
  const foreign = pages
    .filter((p) => !shared.has(p) && ownerOf(p) !== role)
    .sort((a, b) => b.length - a.length);
  if (foreign.length) {
    const re = new RegExp(`(["'(=]\\s*)\\/?(${foreign.map((p) => esc(p.slice(0, -5))).join("|")})\\.html`, "g");
    text = text.replace(re, (_, pre, name) => pre + urlFor(name + ".html"));
  }
  return text;
}

function stub(page) {
  const target = urlFor(page);
  const t = JSON.stringify(target);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Moved</title>
<meta name="robots" content="noindex">
<link rel="canonical" href="${target}">
<meta http-equiv="refresh" content="0; url=${target}">
<script>window.location.replace(${t} + window.location.search + window.location.hash);</script>
</head>
<body>
<p>This page has moved to <a href="${target}">${target}</a>.</p>
</body>
</html>
`;
}

function copyDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name);
    const d = path.join(dst, e.name);
    if (e.isDirectory()) copyDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function sitemapFor(role) {
  const src = fs.readFileSync(path.join(ROOT, "sitemap.xml"), "utf8");
  const head = src.slice(0, src.indexOf("<url>"));
  const blocks = src.match(/<url>[\s\S]*?<\/url>/g) || [];
  const kept = blocks.filter((b) => {
    const loc = (b.match(/<loc>https?:\/\/[^/]+\/([^<#?]*)/) || [])[1] || "";
    const page = loc === "" ? "index.html" : loc;
    return (shared.has(page) ? "www" : ownerOf(page)) === role;
  });
  if (role !== "www") {
    kept.unshift(`<url>\n    <loc>https://${SITES[role].host}/</loc>\n    <changefreq>weekly</changefreq>\n    <priority>1.0</priority>\n  </url>`);
  }
  const body = kept.map((b) => transform(b, role)).join("\n  ");
  return `${head.replace(/<!--[\s\S]*?-->\s*/g, "")}${body}\n</urlset>\n`;
}

function robotsFor(role) {
  if (role === "www") return fs.readFileSync(path.join(ROOT, "robots.txt"), "utf8");
  const host = SITES[role].host;
  const dis = (SITES[role].robotsDisallow || []).map((p) => `Disallow: ${p}`).join("\n");
  return `User-agent: *\nAllow: /\n${dis ? dis + "\n" : ""}\nSitemap: https://${host}/sitemap.xml\n`;
}

fs.rmSync(OUT, { recursive: true, force: true });

for (const role of ROLES) {
  const site = SITES[role];
  const out = path.join(OUT, role);
  fs.mkdirSync(out, { recursive: true });

  for (const name of rootEntries) {
    const src = path.join(ROOT, name);
    if (name.endsWith(".html")) continue;
    if (role !== "www" && wwwOnly.has(name)) continue;
    if (fs.statSync(src).isDirectory()) copyDir(src, path.join(out, name));
    else if (name.endsWith(".txt")) fs.writeFileSync(path.join(out, name), transform(fs.readFileSync(src, "utf8"), role));
    else fs.copyFileSync(src, path.join(out, name));
  }

  // shared JS: rewrite cross-site links + stamp the site role
  const jsDir = path.join(out, "assets", "js");
  for (const f of fs.readdirSync(jsDir).filter((f) => f.endsWith(".js"))) {
    const p = path.join(jsDir, f);
    let js = transform(fs.readFileSync(p, "utf8"), role);
    if (f === "config.js") {
      const before = js;
      js = js.replace(/SITE_ROLE:\s*"local"/, `SITE_ROLE: "${role}"`);
      if (js === before) throw new Error("config.js: SITE_ROLE marker not found");
    }
    fs.writeFileSync(p, js);
  }
  // published CMS content (page links in calls to action, etc.)
  const contentDir = path.join(out, "assets", "content");
  if (fs.existsSync(contentDir)) {
    for (const f of fs.readdirSync(contentDir).filter((f) => f.endsWith(".js"))) {
      const p = path.join(contentDir, f);
      fs.writeFileSync(p, transform(fs.readFileSync(p, "utf8"), role));
    }
  }

  for (const page of pages) {
    const mine = shared.has(page) || ownerOf(page) === role;
    const html = mine ? transform(fs.readFileSync(path.join(ROOT, page), "utf8"), role) : stub(page);
    fs.writeFileSync(path.join(out, page), html);
  }
  if (site.home !== "index.html") {
    fs.copyFileSync(path.join(out, site.home), path.join(out, "index.html"));
  }

  fs.writeFileSync(path.join(out, "CNAME"), site.host + "\n");
  fs.writeFileSync(path.join(out, ".nojekyll"), "");
  fs.writeFileSync(path.join(out, "robots.txt"), robotsFor(role));
  fs.writeFileSync(path.join(out, "sitemap.xml"), sitemapFor(role));
  console.log(`built ${role.padEnd(4)} → ${path.relative(ROOT, out)}  (${site.host})`);
}
