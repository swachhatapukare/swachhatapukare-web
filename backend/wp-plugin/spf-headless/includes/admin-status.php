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
		array( 'Images saved as WebP', wp_image_editor_supports( array( 'mime_type' => 'image/webp' ) ), 'Ask MilesWeb support to enable WebP in PHP GD or Imagick' ),
		array( 'Website publishing (GitHub token)', defined( 'SPF_GITHUB_TOKEN' ) && SPF_GITHUB_TOKEN, 'Add SPF_GITHUB_TOKEN to wp-config.php (see backend/README.md)' ),
		// Without Zoho SMTP (not on Zoho's free plan) the hosting server sends,
		// which passes SPF, DKIM and DMARC for this domain: that is fine.
		array( 'Shop email (' . spf_mail_from( 'shop' ) . ')' . ( spf_smtp_configured( 'shop' ) ? ' via Zoho' : ' sent by the hosting server' ), true, '' ),
		array( 'Enquiry email (' . spf_mail_from( 'hello' ) . ')' . ( spf_smtp_configured( 'hello' ) ? ' via Zoho' : ' sent by the hosting server' ), true, '' ),
		array( 'Email replies read into the CRM', spf_imap_settings() ? true : null, "Optional: needs a paid Zoho plan with IMAP for hello@, then define( 'SPF_IMAP_ENABLE', true ); and SPF_HELLO_MAIL_USER / SPF_HELLO_MAIL_PASS in wp-config.php" ),
		array( 'Shiprocket API user set', spf_shiprocket_configured() ? true : null, 'On hold: add SPF_SHIPROCKET_EMAIL / SPF_SHIPROCKET_PASSWORD to wp-config.php' ),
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
			null === $ok ? '<span style="color:#646970">&ndash; Off (optional)</span>' : ( $ok ? '<span style="color:#008a20">&#10003; OK</span>' : '<strong style="color:#b32d2e">&#10007; Needs attention</strong>' ),
			true === $ok ? '' : esc_html( $fix )
		);
	}
	echo '</tbody></table>';
	spf_mail_test_section();
	spf_store_section();
	echo '<h2>Sites allowed to call the API</h2><ul>';
	foreach ( spf_allowed_origins() as $o ) {
		echo '<li><code>' . esc_html( $o ) . '</code></li>';
	}
	echo '</ul><p>Order tracking endpoint: <code>' . esc_html( rest_url( 'spf/v1/track' ) ) . '</code></p></div>';
}

/* ------------------------------------------------------------ test email */

function spf_mail_test_section(): void {
	$result = get_transient( 'spf_mail_test_' . get_current_user_id() );
	echo '<h2>Email</h2>';
	if ( is_array( $result ) ) {
		delete_transient( 'spf_mail_test_' . get_current_user_id() );
		printf(
			'<div class="notice notice-%s inline"><p>%s</p></div>',
			$result['ok'] ? 'success' : 'error',
			esc_html( $result['message'] )
		);
	}
	echo '<table class="widefat striped" style="max-width:900px"><tbody>';
	foreach ( spf_mail_accounts() as $key => $acc ) {
		printf(
			'<tr><td>%s</td><td><code>%s</code></td><td>%s</td><td>%s</td></tr>',
			esc_html( 'shop' === $key ? 'Order emails, invoices, everything else' : 'Enquiries: notices, acknowledgements, CRM replies' ),
			esc_html( spf_mail_from( $key ) ),
			esc_html( spf_smtp_configured( $key ) ? 'Zoho SMTP' : 'Hosting server (passes SPF, DKIM, DMARC)' ),
			'<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="margin:0">' .
				wp_nonce_field( 'spf_mail_test', '_wpnonce', true, false ) .
				'<input type="hidden" name="action" value="spf_mail_test"><input type="hidden" name="account" value="' . esc_attr( $key ) . '">' .
				get_submit_button( 'Send a test to ' . wp_get_current_user()->user_email, 'secondary small', 'submit', false ) .
			'</form>'
		);
	}
	echo '</tbody></table>';
	echo '<p>New enquiries are announced to <code>' . esc_html( spf_enquiry_inbox() ) . '</code>.</p>';
	$last = get_option( 'spf_imap_last' );
	if ( is_array( $last ) ) {
		echo '<p>Enquiry inbox last checked ' . esc_html( human_time_diff( (int) $last['at'] ) ) . ' ago: ' .
			esc_html( $last['ok'] ? 'OK' : 'failed' ) . ' — ' . esc_html( (string) end( $last['log'] ) ) . '</p>';
	}
}

add_action(
	'admin_post_spf_mail_test',
	static function () {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( 'Not allowed.' );
		}
		check_admin_referer( 'spf_mail_test' );
		$to   = wp_get_current_user()->user_email;
		$account = isset( $_POST['account'] ) && 'hello' === $_POST['account'] ? 'hello' : 'shop'; // phpcs:ignore WordPress.Security.NonceVerification
		$sent    = spf_send_mail(
			$to,
			'Test email from ' . spf_mail_from( $account ),
			"This is a test.\n\nIf you can read it, the website can send email from " . spf_mail_from( $account ) . ".\n",
			array( 'account' => $account )
		);
		set_transient(
			'spf_mail_test_' . get_current_user_id(),
			array(
				'ok'      => ! is_wp_error( $sent ),
				'message' => is_wp_error( $sent ) ? 'Not sent from ' . spf_mail_from( $account ) . ': ' . $sent->get_error_message() : 'Sent from ' . spf_mail_from( $account ) . ' to ' . $to . '. Check that inbox (and spam).',
			),
			300
		);
		wp_safe_redirect( wp_get_referer() ? wp_get_referer() : admin_url() );
		exit;
	}
);
