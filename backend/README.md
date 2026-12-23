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
- **Setup checklist** at WooCommerce → SPF Headless, with a **Send a test** button for each mailbox.
- **Two mailboxes.** `shop@` sends order emails and invoices and receives WooCommerce's new, cancelled and failed order alerts (set by **Apply store settings**); invoices show `shop@`. `hello@` handles enquiries only: notices, acknowledgements, CRM replies, and the inbox the CRM reads.

### Operations Portal (since 0.3.0)

Staff work in `shop.swachhatapukare.com/admin.html`. **Sign in** opens the WordPress login here (with Wordfence two-factor), then returns to the portal. Each tab shows only what the account's role allows (see *Staff accounts* below).

- **Orders.** Statuses Processing → Packed → Shipped → Out for delivery → Delivered (Completed), with courier, AWB and tracking link. The customer's tracking page shows each step.
- **GST invoices.** Numbered per financial year (`SPF/2026-27/0001`), issued automatically when an order reaches Processing. CGST + SGST within Jharkhand, IGST elsewhere; HSN per product (Inventory → Edit). The order email links to the invoice; customers open it with their order key.
- **Inventory.** Products, variations, categories, stock and photos. Photos are converted to WebP in the browser before upload, and WordPress saves its resized copies as WebP.
- **Content.** Page text, Foundation details (also used on new invoices), homepage impact counters, gallery and blog articles. Every change is kept in a history (last 30 per section).
- **Publishing.** Any content, product, category or stock change publishes the websites in about 3–5 minutes. WordPress starts the `sync-content` GitHub workflow, which reads `/wp-json/spf/v1/export`, saves the images as WebP, commits `assets/content/cms.js` and redeploys www, shop and TEDx. **Publish now** in the portal skips the wait. The workflow also runs once a day.
- **Enquiries (CRM).** The contact and bulk-order forms create enquiries (`ENQ-123`) with a thread, a status (New, Open, Waiting on customer, Resolved, Spam) and an owner.
  - The Foundation's inbox gets a notice, and the customer an acknowledgement.
  - Staff reply from the portal; the reply is emailed from the Foundation's mailbox with `[ENQ-123]` in the subject.
  - With email intake on, the customer's answer joins the thread, and other emails to the inbox become new enquiries. The inbox reader skips mailing lists, automatic replies and the site's own emails, and never changes the mailbox.
  - The forms are protected by a honeypot, a limit of 8 submissions per 15 minutes per IP, and an allowed-site check.
- **Data & Backups.** Downloads a JSON archive of orders, enquiries, catalogue, articles and content. Full backups of files and database stay with the hosting (cPanel → Backups).
- **How the portal talks to WordPress (since 0.3.2).** The hosting firewall refuses `PUT`, `PATCH`, `DELETE` and `text/plain` bodies, and CORS pre-checks (`OPTIONS`) failed at random on the shared server. So every portal call is a *simple* cross-site request that browsers send without a pre-check:
  - the REST nonce goes in the address (`?_wpnonce=`), not the `X-WP-Nonce` header;
  - edits go as `POST`, with `?_method=PUT|PATCH|DELETE` where the route needs it;
  - a save's JSON goes as one form field, `_spf_json`, which the plugin turns back into the body (`spf_unpack_form_json`);
  - photos go as a multipart form with a `file` field.

  The session reply says `transport: "form"` when the plugin supports this; with an older plugin the portal falls back to the header nonce and JSON bodies. Upload the plugin **before** deploying a portal that needs it. The portal also sends at most two requests at a time, because the server works through them about one at a time.

### Staff accounts

Create each person in wp-admin → **Users** → **Add New User** with their own email, a strong password and two-factor login. Use a username other than "admin".

| Role | Portal tabs |
| --- | --- |
| Shop Manager | Orders, Inventory, Enquiries, Data & Backups |
| Editor | Content, Enquiries |
| Administrator | Everything (keep to one or two people) |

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

The portal and CRM (0.3.0) were tested the same way, with Playwright against the local install:
- sign-in through the WordPress login for an administrator, an editor and a customer (locked out), and every `spf/v1` staff route refusing signed-out requests;
- stock changes, a WebP photo upload, a new category and product, HSN, order status and shipment, invoice numbering and the GST split;
- page text, Foundation details, impact counters, a gallery upload and a new article; the publishing script run against that install, and the built pages showing the new content with WebP images; carts saved with the old product ids still checking out;
- both website forms creating enquiries (honeypot, validation, duplicates, rate limit, foreign sites refused), notices and acknowledgements sent through SMTP to a local mail catcher, a reply, a note, status and owner changes, search, filters and the email link into the portal;
- email intake against a local IMAP server: a Gmail-style reply (quoted text removed), an Outlook reply with an attachment, a new email in Latin-1 HTML, and a newsletter, an automatic reply and the site's own notice all skipped; a second run importing nothing twice.

The live Shiprocket API calls are untested until the API user exists (on hold). Zoho's own SMTP and IMAP servers are untested until the app passwords are in `wp-config.php`; use the **Send a test** buttons and the portal's **Check inbox** to confirm them.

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

// Website publishing: a GitHub fine-grained token (see below).
// define( 'SPF_GITHUB_TOKEN', 'github_pat_...' );

// Email through Zoho (optional): two mailboxes, one app password each
// (Zoho Mail → Settings → Security → App Passwords, signed in as that mailbox).
// Zoho's free plan has no SMTP or IMAP, so leave these out while the
// mailboxes are on it: the hosting server then sends as shop@ and hello@,
// which passes SPF, DKIM and DMARC (checked December 2026). Inbox reading
// (SPF_IMAP_ENABLE) needs a paid plan for hello@.
// shop@ sends order emails, invoices and everything else WordPress sends:
// define( 'SPF_SHOP_MAIL_USER', 'shop@swachhatapukare.com' );
// define( 'SPF_SHOP_MAIL_PASS', '...' );
// hello@ sends enquiry notices, acknowledgements and CRM replies:
// define( 'SPF_HELLO_MAIL_USER', 'hello@swachhatapukare.com' );
// define( 'SPF_HELLO_MAIL_PASS', '...' );
// define( 'SPF_SMTP_HOST', 'smtp.zoho.in' );        // default, for both

// Email replies into the CRM: reads the hello@ inbox with its app password above
// (IMAP must be on: Zoho Mail → Settings → Mail Accounts → IMAP Access).
// define( 'SPF_IMAP_ENABLE', true );
// define( 'SPF_IMAP_MODE', 'replies' ); // only [ENQ-…] replies; default 'all' also files new emails

// Invoices (defaults shown):
// define( 'SPF_INVOICE_PREFIX', 'SPF' );

// On hold — Shiprocket API user (Shiprocket → Settings → API → Create API User):
// define( 'SPF_SHIPROCKET_EMAIL', 'api-user@example.com' );
// define( 'SPF_SHIPROCKET_PASSWORD', '...' );
```

**The GitHub token for publishing.** On GitHub, as an owner of the `swachhatapukare` organisation: Settings → Developer settings → Personal access tokens → **Fine-grained tokens** → **Generate new token**.
- Resource owner: `swachhatapukare`.
- Repository access: **Only select repositories** → `swachhatapukare-web`.
- Permissions: **Actions: Read and write** (nothing else).
- Expiry: one year. Put a reminder in the calendar to renew it.

The token can only start the publishing workflow. The workflow commits to `main` with the repository's own token, so a branch rule that blocks direct pushes to `main` would stop publishing.

**Email intake runs on WP-Cron**, which only fires when someone uses the site. For a steady five-minute check, add a cPanel cron job (cPanel → Cron Jobs, every 5 minutes):

```
wget -q -O /dev/null https://cms.swachhatapukare.com/wp-cron.php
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
