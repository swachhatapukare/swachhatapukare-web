<?php
/**
 * Security hardening for a backend-only WordPress.
 */

defined( 'ABSPATH' ) || exit;

/* XML-RPC: off entirely (a common brute-force and DDoS target). */
add_filter( 'xmlrpc_enabled', '__return_false' );
add_filter( 'xmlrpc_methods', static fn() => array() );
add_filter( 'pings_open', '__return_false' );
add_filter(
	'wp_headers',
	static function ( $headers ) {
		unset( $headers['X-Pingback'] );
		return $headers;
	}
);
add_action(
	'plugins_loaded',
	static function () {
		if ( defined( 'XMLRPC_REQUEST' ) && XMLRPC_REQUEST ) {
			status_header( 403 );
			exit;
		}
	},
	0
);

/* No WordPress version in page source or feeds. */
remove_action( 'wp_head', 'wp_generator' );
add_filter( 'the_generator', '__return_empty_string' );

/* Login errors don't reveal whether a username exists. */
add_filter( 'login_errors', static fn() => __( 'Incorrect username or password.', 'spf-headless' ) );

/* Application passwords: off unless explicitly enabled (SPF_ALLOW_APP_PASSWORDS). */
if ( ! ( defined( 'SPF_ALLOW_APP_PASSWORDS' ) && SPF_ALLOW_APP_PASSWORDS ) ) {
	add_filter( 'wp_is_application_passwords_available', '__return_false' );
}

/* REST: the user list is for logged-in staff only (stops username harvesting). */
add_filter(
	'rest_pre_dispatch',
	static function ( $result, $server, $request ) {
		if ( null === $result
			&& preg_match( '#^/wp/v2/users#', $request->get_route() )
			&& ! current_user_can( 'list_users' ) ) {
			return new WP_Error( 'rest_forbidden', __( 'Sorry, you are not allowed to do that.', 'spf-headless' ), array( 'status' => 401 ) );
		}
		return $result;
	},
	10,
	3
);

/* oEmbed responses don't name the author. */
add_filter(
	'oembed_response_data',
	static function ( $data ) {
		unset( $data['author_name'], $data['author_url'] );
		return $data;
	}
);

/* Keep this backend out of search engines. */
add_filter( 'robots_txt', static fn() => "User-agent: *\nDisallow: /\n", 99 );

/* Security headers on every response: admin, login, REST and front end. */
function spf_send_security_headers(): void {
	if ( headers_sent() ) {
		return;
	}
	header( 'X-Robots-Tag: noindex, nofollow', true );
	header( 'X-Content-Type-Options: nosniff', true );
	header( 'Referrer-Policy: strict-origin-when-cross-origin', true );
	if ( ! ( defined( 'REST_REQUEST' ) && REST_REQUEST ) ) {
		header( 'X-Frame-Options: SAMEORIGIN', true );
	}
}
add_action( 'send_headers', 'spf_send_security_headers' );
add_action( 'admin_init', 'spf_send_security_headers' );
add_action( 'login_init', 'spf_send_security_headers' );
add_action( 'rest_api_init', 'spf_send_security_headers' );
