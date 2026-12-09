# Deployment: www, shop and tedxbistupur subdomains

This repo is the single source for three sites. All three use the same CSS, JS and images, so they look identical.

| Site | Address | Published to (branch `gh-pages`) |
| --- | --- | --- |
| Foundation | https://www.swachhatapukare.com | `swachhatapukare/swachhatapukare-web` |
| Shop | https://shop.swachhatapukare.com | `swachhatapukare/swachhatapukare-shop` |
| TEDxBistupur | https://tedxbistupur.swachhatapukare.com | `swachhatapukare/swachhatapukare-tedx` |

Which page lives on which site is set in `sites.config.json`. `scripts/build-sites.mjs` builds the three sites into `dist/`, and `.github/workflows/deploy-sites.yml` publishes them on every push to `main`.

How it behaves:

- Links between sites become absolute URLs at build time. Old links such as `www.swachhatapukare.com/shop.html` or `/tedxbistupur.html` redirect to the new address, keeping `?query` and `#hash`.
- The cart lives on the shop site. On www and tedxbistupur, the cart button and "Add to cart" hand over to the shop. The cart count shows on all three sites through a cookie shared across `*.swachhatapukare.com`.
- Local preview is unchanged: `python -m http.server 8000` serves everything from one origin.
- To preview the built sites: `node scripts/build-sites.mjs`, then open `dist/www`, `dist/shop` or `dist/tedx`.

## One-time setup

Do the steps in this order. The live www site keeps serving from `main` until step 6, so nothing visitors see changes until the new subdomains already work.

### 1. Deploy token (GitHub)

1. GitHub → your profile picture → **Settings** → **Developer settings** → **Personal access tokens** → **Fine-grained tokens** → **Generate new token**.
2. Fill in the token:
   - **Name:** `swachhatapukare-sites-deploy`
   - **Resource owner:** `swachhatapukare`
   - **Expiration:** 1 year (set a calendar reminder to renew it)
3. **Repository access** → **Only select repositories** → `swachhatapukare-shop` and `swachhatapukare-tedx`.
4. **Permissions** → **Repository permissions** → **Contents: Read and write**. Leave everything else at "No access".
5. Generate, then copy the token. Do not paste it anywhere else.
6. Open `swachhatapukare-web` → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**.
   - Name: `SITES_DEPLOY_TOKEN`
   - Value: the token
7. Open `swachhatapukare-web` → **Actions** → **Build and deploy sites** → **Run workflow** on `main`. All three deploy jobs should turn green.

If the organisation requires approval for fine-grained tokens, an organisation owner approves it under organisation **Settings** → **Personal access tokens** → **Pending requests**.

### 2. Turn on Pages for the shop and TEDx repos

Do this for `swachhatapukare-shop` and for `swachhatapukare-tedx`:

1. Repo → **Settings** → **Pages**.
2. **Source:** Deploy from a branch → `gh-pages` / `(root)` → **Save**.
3. **Custom domain:**
   - Shop repo: `shop.swachhatapukare.com`
   - TEDx repo: `tedxbistupur.swachhatapukare.com`

   Click **Save**. The DNS check fails until step 3. That is expected.

### 3. DNS: add two records

DNS for swachhatapukare.com is managed at **GoDaddy** (nameservers `ns41`/`ns42.domaincontrol.com`). The MilesWeb cPanel Zone Editor is ignored, so don't change anything there. In GoDaddy, go to **My Products** → swachhatapukare.com → **DNS** → **DNS Records** → **Add New Record**:

| Name | Type | Value | TTL |
| --- | --- | --- | --- |
| `shop` | CNAME | `swachhatapukare.github.io` | 600 |
| `tedxbistupur` | CNAME | `swachhatapukare.github.io` | 600 |

- Enter only `shop` or `tedxbistupur` as the name; GoDaddy adds `.swachhatapukare.com` itself.
- The value has no path, only `swachhatapukare.github.io`.
- Do not touch the `@`, `www`, `cms`, MX or TXT records (GitHub, Zoho email, SPF, DKIM, DMARC).

### 4. HTTPS

After 10–30 minutes, each repo's **Settings** → **Pages** shows **DNS check successful**. When the **Enforce HTTPS** checkbox becomes available (up to 24 hours), tick it, on both repos.

### 5. Check the new subdomains

Open each of these in a private window:

- https://shop.swachhatapukare.com: the shop loads with a padlock.
- https://shop.swachhatapukare.com/track.html: the tracking page.
- https://tedxbistupur.swachhatapukare.com: the TEDx page.

### 6. Switch www to the built site

Open `swachhatapukare-web` → **Settings** → **Pages** → **Source:** Deploy from a branch → change `main` to `gh-pages` / `(root)` → **Save**. The custom domain stays `www.swachhatapukare.com`.

Then test, in a private window:

- https://www.swachhatapukare.com/shop.html redirects to the shop.
- https://www.swachhatapukare.com/tedxbistupur.html redirects to TEDx.
- On https://www.swachhatapukare.com/water-hyacinth.html, "Add to cart" on a product opens it on the shop with the cart drawer open.
- The menu links between the three sites work.

**Rollback:** set the www source back to `main` / `(root)`. The site returns to its previous state within a minute or two.

### 7. Search Console

Add `https://shop.swachhatapukare.com` and `https://tedxbistupur.swachhatapukare.com` as properties, or add a Domain property for `swachhatapukare.com`, which covers all three. Then submit each site's `/sitemap.xml`.
