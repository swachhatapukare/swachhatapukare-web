# Backend: WordPress + WooCommerce on cms.swachhatapukare.com

The public sites (www, shop, tedxbistupur) are static files on GitHub Pages. Orders, products, customers and shipping live in a WordPress + WooCommerce install on the Foundation's MilesWeb hosting at **https://cms.swachhatapukare.com**. That install is used only as a backend: staff log in at `/wp-admin`, and the shop pages talk to it through the WooCommerce Store API.

| What | Where |
| --- | --- |
| Admin | https://cms.swachhatapukare.com/wp-admin |
| Hosting | MilesWeb cPanel (server IP `103.86.176.182`), PHP 8.3 |
| DNS | GoDaddy: `cms` A record → `103.86.176.182` |
| Plugins | WooCommerce, Wordfence Security (firewall + two-factor login), SPF Headless (this folder) |

Nothing in `backend/` is published to the static sites.

## SPF Headless plugin

`wp-plugin/spf-headless/` turns the install into a locked-down backend:

- **Hardening.**
  - XML-RPC is off (blocked with 403).
  - The REST user list is visible to staff only.
  - The file editor in wp-admin is disabled.
  - The WordPress version isn't shown, and login errors don't reveal usernames.
  - Every response carries `noindex` and security headers; `robots.txt` disallows everything.
- **No public website.** Opening any WordPress page redirects to the static sites. A product goes to its shop page, the cart and checkout to the shop's pages, and anything else to www. wp-admin, login, the REST API, cron and payment callbacks are untouched.
- **CORS.** Only `www.`, `shop.` and `tedxbistupur.swachhatapukare.com` may call the API from a browser. The cart travels in the `Cart-Token` header, so no third-party cookies are needed.
- **Order tracking.** `GET /wp-json/spf/v1/track?order=<number>&contact=<email or phone>` returns status, items, total and the shipment.
  - The customer must give the email or phone used at checkout.
  - "Not found" and "wrong contact" get the same answer.
  - Each IP gets 15 lookups per 15 minutes.
  - The answer contains no address, email or phone.
- **Shipment box** on the order screen: courier, AWB and tracking link, shown on the tracking page. Staff can fill it by hand before Shiprocket is connected.
- **Shiprocket tracking.** Once API credentials are set, live courier status and scan history are added to the tracking answer, cached for 30 minutes.
- **Store settings.** The checklist also compares WooCommerce with the shop's prices and rules: India only, prices in whole rupees before GST, GST 5% on goods (not on shipping), ₹79 courier with free shipping from ₹999 after discount, Cash on Delivery up to ₹5,000, and the coupon `SWACHH10` (10% off). **Apply these store settings** sets them all in one click; clicking it again changes nothing. Different values can be set in `wp-config.php` (below).
- **Setup checklist** at WooCommerce → SPF Headless.

Tested on WordPress 7.2 with WooCommerce 11.3.2 (the same versions as the live install) and PHP 8.3 (local install):
- redirects, `robots.txt`, XML-RPC 403 and the user-list block;
- CORS for allowed and foreign origins, including preflight;
- a Store API cart with `Cart-Token`: simple and variable products;
- Cash on Delivery checkout creating an order;
- tracking by email and by phone, wrong details, and the rate limit;
- the shipment box save, including nonce and URL checks;
- the Shiprocket response parser, against a sample response;
- applying the store settings, twice, with every check passing.

The shop pages were also tested end to end against that install, with Playwright (`assets/js/api.js`):
- Cash on Delivery checkout creating a real order, with the server total matching the page (with and without the coupon);
- orders above the COD limit are blocked;
- tracking by order number and mobile, including a courier and AWB entered in the Shipment box.

The live Shiprocket API calls themselves are untested until the API user exists (phase 3).

### Install or update

1. Build the zip: `backend/build-plugin-zip.sh` gives `backend/spf-headless-<version>.zip`.
2. Go to wp-admin → **Plugins** → **Add New Plugin** → **Upload Plugin**, choose the zip, then **Install Now** → **Activate**. For an update, WordPress offers **Replace current with uploaded**.
3. Open **WooCommerce → SPF Headless** and work through anything marked "Needs attention".

### Settings (optional, in `wp-config.php`)

Add them above the line `/* That's all, stop editing! */`, using cPanel → File Manager → the `cms.swachhatapukare.com` folder → `wp-config.php` → Edit.

```php
// Extra browser origins allowed to call the API (comma-separated), e.g. for local testing:
// define( 'SPF_ALLOWED_ORIGINS', 'http://localhost:8000' );

// Store values (defaults shown; the shop pages show the same numbers from assets/js/config.js):
// define( 'SPF_SHIPPING_FLAT', 79 );
// define( 'SPF_FREE_SHIPPING_ABOVE', 999 );
// define( 'SPF_GST_PERCENT', 5 );
// define( 'SPF_COD_MAX', 5000 );

// Phase 3 — Shiprocket API user (Shiprocket → Settings → API → Create API User):
// define( 'SPF_SHIPROCKET_EMAIL', 'api-user@example.com' );
// define( 'SPF_SHIPROCKET_PASSWORD', '...' );
```

Secrets go only in `wp-config.php`: never in the repo, the database or chat.

## Products

`woocommerce-products.csv` is the current catalogue (`assets/js/data.js`) in WooCommerce's import format: 13 products and 4 variations, with SKUs, categories, tags, images and a "Dimensions" attribute. Regenerate it with `node backend/tools/export-products-csv.mjs` after catalogue changes.

To import, go to wp-admin → **Products** → **Import** → choose the CSV → **Continue**. Leave the column mapping as WooCommerce suggests → **Run the importer**. Images are downloaded from the live shop site.

Left blank on purpose, to fill in per product before shipping goes live:
- **Stock**
- **Weight** (kg) and **box size** (cm)
- **GST rate and HSN code**

The shop pages match WooCommerce products by **SKU**, so don't change SKUs.
