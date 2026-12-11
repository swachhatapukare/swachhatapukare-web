# Operations portal: plan

The Operations Portal (`admin.html` on the shop site) is today a prototype: everything it saves stays in one browser's local storage, and its sign-in is a password written in public JavaScript. This plan makes it the real back office, with **WordPress + WooCommerce on cms.swachhatapukare.com as the single source of truth**. The portal's look and layout stay as they are.

Shiprocket and Razorpay are on hold. Everything here works without them, and both drop in later.

## How it fits together

```
 Staff ──► Operations Portal (shop.swachhatapukare.com/admin.html)
              │  signs in through WordPress (Wordfence two-factor), then calls
              ▼  the WordPress / WooCommerce REST API with that login
         cms.swachhatapukare.com  ── products, stock, orders, invoices,
              │                      blog, gallery, page text, enquiries
              │  on every published change (batched, ~2 min)
              ▼
         GitHub Actions "Sync content": downloads public content, converts
         images to WebP, commits to the repo, rebuilds the three sites
              ▼
         www / shop / tedxbistupur (GitHub Pages)
```

- **Website content is published, not fetched live.** Pages stay fast, are indexed by search engines, and keep working if the CMS is down. A change appears on the sites about 3–5 minutes after saving. The repo history doubles as a content backup, with rollback.
- **Prices and stock on the shop are checked live** against WooCommerce, so "out of stock" shows at once and checkout always charges the real price.
- **Only public content leaves WordPress.** Orders, customers and enquiries never reach the repo.

## Modules

| Portal tab | Backed by | What it does |
| --- | --- | --- |
| Sign-in | WordPress login + Wordfence 2FA | No passwords in the site. Each person has their own account and role: **Shop manager** (orders, inventory, enquiries), **Editor** (website content), **Administrator** (everything). |
| Overview | WooCommerce reports | Revenue, orders, low stock, new enquiries. |
| Billing & Orders | WooCommerce orders | List, search, filter; order details; status changes, including **Packed**, **Shipped** and **Out for delivery**, which drive the customer's tracking page; courier/AWB; CSV export. |
| Invoices | SPF Headless | **GST invoice numbered automatically** when an order is confirmed (e.g. `SPF/2026-27/0001`). CGST + SGST within Jharkhand, IGST elsewhere. Same invoice design as today; customers get a link, and staff print or save it as PDF. |
| Inventory | WooCommerce products | Add or edit products, variants, categories, prices and stock. Low-stock alerts. Stock goes down on each order and back up on cancellation. |
| CMS: Pages | SPF Headless content store | Page text (headings, sections, call-to-action), with version history and undo. |
| CMS: Blog | WordPress posts | Articles with category, author, read time, featured flag and cover image. |
| CMS: Gallery | WordPress media | Upload, caption, categorise, reorder, replace, remove. |
| CMS: Impact / Foundation | SPF Headless content store | Impact numbers; address, GSTIN, phones, hours. |
| Enquiries (CRM) | SPF Headless enquiries | Contact and bulk-order forms land here: status (New / Open / Waiting / Resolved), owner, internal notes, and replies by email with full history. Spam is filtered with a hidden field and rate limits. |
| Backup | cPanel + Git | Database backups stay with MilesWeb; content history is in Git. |

**Images:** uploads are converted to WebP and resized in WordPress. The sync step re-encodes them at the sizes each page uses, and replacing an image swaps it everywhere.

## Needs from the Foundation

- **Zoho SMTP:** an app password for `shop@` (order emails, invoices) and one for `hello@` (enquiries), added to `wp-config.php`.
- A list of **staff accounts** and the role for each.
- **Product details:** stock, weight, box size, GST rate and HSN code.
- **Business values:** confirm the courier charge, free-shipping threshold, GST rate and COD limit.
- Later, **emails into the CRM:** a Zoho mailbox (or alias) the CRM reads over IMAP.

## Order of work

All six steps are built and tested locally (plugin 0.3.0). Shiprocket and Razorpay are on hold.

1. ✓ Sign-in bridge and roles; remove the public passwords.
2. ✓ Inventory and catalogue (products, categories, stock, images).
3. ✓ Orders, statuses and automatic GST invoices.
4. ✓ Content store and blog, gallery, impact and foundation, plus the GitHub sync with WebP.
5. ✓ CRM for the contact and bulk-order forms; email sending through Zoho.
6. ✓ Overview figures from live data, data archive, CRM email intake.

To switch them on: install the 0.3.0 plugin, then add `SPF_GITHUB_TOKEN`, the `shop@` and `hello@` mailbox passwords (`SPF_SHOP_MAIL_*`, `SPF_HELLO_MAIL_*`) and later `SPF_IMAP_ENABLE` to `wp-config.php` (see `backend/README.md`).
