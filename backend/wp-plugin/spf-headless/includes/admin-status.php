<?php
/**
 * WooCommerce → SPF Headless: a read-only checklist of the setup.
 */

defined( 'ABSPATH' ) || exit;

add_action(
	'admin_menu',
	static function () {
		add_submenu_page( 'woocommerce', 'SPF Headless', 'SPF Headless', 'manage_woocommerce', 'spf-headless', 'spf_status_page' );
	},
	99
);

/** @return array<int, array{0:string,1:bool,2:string}> label, ok, how to fix */
function spf_status_checks(): array {
	if ( ! function_exists( 'is_plugin_active' ) ) {
		require_once ABSPATH . 'wp-admin/includes/plugin.php';
	}
	$active = static fn( string $file ) => is_plugin_active( $file );
	return array(
		array( 'Site address uses HTTPS', 0 === strpos( home_url(), 'https://' ), 'Settings → General: both addresses should start with https://' ),
		array( 'Pretty permalinks', (bool) get_option( 'permalink_structure' ), 'Settings → Permalinks → Post name → Save' ),
		array( 'Hidden from search engines', '0' === (string) get_option( 'blog_public' ), 'Settings → Reading → tick "Discourage search engines"' ),
		array( 'WooCommerce active', class_exists( 'WooCommerce' ), 'Plugins → Add New → WooCommerce' ),
		array( 'Currency is INR', function_exists( 'get_woocommerce_currency' ) && 'INR' === get_woocommerce_currency(), 'WooCommerce → Settings → General → Currency' ),
		array( 'Two-factor login available', $active( 'wordfence/wordfence.php' ) || $active( 'two-factor/two-factor.php' ), 'Install Wordfence Security, then Wordfence → Login Security → set up 2FA for every admin' ),
		array( 'PHP 8.2 or newer', version_compare( PHP_VERSION, '8.2', '>=' ), 'cPanel → MultiPHP Manager → PHP 8.3 for this domain (PHP ' . PHP_VERSION . ' gets no more security fixes)' ),
		array( 'Firewall plugin active (Wordfence)', $active( 'wordfence/wordfence.php' ), 'Plugins → Add New → "Wordfence Security"' ),
		array( 'File editor disabled', defined( 'DISALLOW_FILE_EDIT' ) && DISALLOW_FILE_EDIT, '' ),
		array( 'XML-RPC disabled', ! apply_filters( 'xmlrpc_enabled', true ), '' ),
		array( 'Shiprocket API user set', spf_shiprocket_configured(), 'Phase 3: add SPF_SHIPROCKET_EMAIL / SPF_SHIPROCKET_PASSWORD to wp-config.php' ),
	);
}

function spf_status_page(): void {
	echo '<div class="wrap"><h1>SPF Headless <small>v' . esc_html( SPF_HEADLESS_VERSION ) . '</small></h1>';
	echo '<p>This WordPress is the backend of the static sites. Visitors who open it in a browser are sent to ' .
		'<a href="' . esc_url( spf_public_url() ) . '">' . esc_html( spf_public_url() ) . '</a>.</p>';
	echo '<table class="widefat striped" style="max-width:900px"><thead><tr><th>Check</th><th>Status</th><th>How to fix</th></tr></thead><tbody>';
	foreach ( spf_status_checks() as list( $label, $ok, $fix ) ) {
		printf(
			'<tr><td>%s</td><td>%s</td><td>%s</td></tr>',
			esc_html( $label ),
			$ok ? '<span style="color:#008a20">&#10003; OK</span>' : '<strong style="color:#b32d2e">&#10007; Needs attention</strong>',
			$ok ? '' : esc_html( $fix )
		);
	}
	echo '</tbody></table>';
	spf_store_section();
	echo '<h2>Sites allowed to call the API</h2><ul>';
	foreach ( spf_allowed_origins() as $o ) {
		echo '<li><code>' . esc_html( $o ) . '</code></li>';
	}
	echo '</ul><p>Order tracking endpoint: <code>' . esc_html( rest_url( 'spf/v1/track' ) ) . '</code></p></div>';
}
