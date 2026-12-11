<?php
/**
 * Plugin Name:       SPF Headless
 * Description:       Runs this WordPress + WooCommerce install as the backend of the SwachhataPukare static sites: locks down the public side, lets only the Foundation's sites call the shop API, and runs the Operations Portal: orders, inventory, GST invoices, content publishing and the enquiries CRM.
 * Version:           0.3.0
 * Requires at least: 6.5
 * Requires PHP:      8.1
 * Author:            RIED Private Limited
 * License:           GPL-2.0-or-later
 * Text Domain:       spf-headless
 *
 * WC requires at least: 9.0
 *
 * Settings are optional constants in wp-config.php (see backend/README.md):
 *   SPF_SHOP_URL, SPF_PUBLIC_URL, SPF_ALLOWED_ORIGINS,
 *   SPF_SHIPROCKET_EMAIL, SPF_SHIPROCKET_PASSWORD, SPF_ALLOW_APP_PASSWORDS
 */

defined( 'ABSPATH' ) || exit;

define( 'SPF_HEADLESS_VERSION', '0.3.0' );
define( 'SPF_HEADLESS_DIR', __DIR__ );

// Must run before WordPress computes capabilities, so it lives at file load.
if ( ! defined( 'DISALLOW_FILE_EDIT' ) ) {
	define( 'DISALLOW_FILE_EDIT', true );
}

require_once __DIR__ . '/includes/config.php';
require_once __DIR__ . '/includes/hardening.php';
require_once __DIR__ . '/includes/frontend.php';
require_once __DIR__ . '/includes/cors.php';
require_once __DIR__ . '/includes/portal.php';
require_once __DIR__ . '/includes/shiprocket.php';
require_once __DIR__ . '/includes/tracking.php';
require_once __DIR__ . '/includes/order-shipment.php';
require_once __DIR__ . '/includes/orders.php';
require_once __DIR__ . '/includes/invoices.php';
require_once __DIR__ . '/includes/content.php';
require_once __DIR__ . '/includes/blog.php';
require_once __DIR__ . '/includes/publish.php';
require_once __DIR__ . '/includes/export.php';
require_once __DIR__ . '/includes/media.php';
require_once __DIR__ . '/includes/mail.php';
require_once __DIR__ . '/includes/enquiries.php';
require_once __DIR__ . '/includes/mail-intake.php';
require_once __DIR__ . '/includes/backup.php';
require_once __DIR__ . '/includes/store-setup.php';
require_once __DIR__ . '/includes/admin-status.php';

// Declare compatibility with WooCommerce's order tables (HPOS).
add_action(
	'before_woocommerce_init',
	static function () {
		if ( class_exists( \Automattic\WooCommerce\Utilities\FeaturesUtil::class ) ) {
			\Automattic\WooCommerce\Utilities\FeaturesUtil::declare_compatibility( 'custom_order_tables', __FILE__, true );
		}
	}
);
