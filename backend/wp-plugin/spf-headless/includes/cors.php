<?php
/**
 * CORS: only the Foundation's own sites may call this API from a browser.
 *
 * WordPress core answers any origin by default. Here, a cross-site request
 * from an origin that isn't in spf_allowed_origins() gets no CORS headers, so
 * browsers block it. The shop's cart travels in a Cart-Token header (no
 * third-party cookies), so those headers are allowed and exposed.
 */

defined( 'ABSPATH' ) || exit;

function spf_is_allowed_origin( string $origin ): bool {
	$origin = untrailingslashit( strtolower( $origin ) );
	if ( '' === $origin ) {
		return false;
	}
	if ( in_array( $origin, spf_allowed_origins(), true ) ) {
		return true;
	}
	// Same site as this install (wp-admin calling its own API).
	return untrailingslashit( strtolower( home_url() ) ) === $origin
		|| untrailingslashit( strtolower( set_url_scheme( home_url(), 'https' ) ) ) === $origin;
}

add_filter(
	'rest_pre_serve_request',
	static function ( $served ) {
		$origin = get_http_origin();
		if ( ! $origin || headers_sent() ) {
			return $served;
		}
		header( 'Vary: Origin', false );
		if ( spf_is_allowed_origin( $origin ) ) {
			header( 'Access-Control-Allow-Origin: ' . esc_url_raw( $origin ), true );
			header( 'Access-Control-Allow-Credentials: true', true );
		} else {
			header_remove( 'Access-Control-Allow-Origin' );
			header_remove( 'Access-Control-Allow-Credentials' );
		}
		return $served;
	},
	99
);

add_filter(
	'rest_allowed_cors_headers',
	static fn( $headers ) => array_values( array_unique( array_merge( $headers, array( 'Cart-Token', 'Nonce', 'X-WC-Store-API-Nonce' ) ) ) )
);

add_filter(
	'rest_exposed_cors_headers',
	static fn( $headers ) => array_values( array_unique( array_merge( $headers, array( 'Cart-Token', 'Nonce', 'X-WC-Store-API-Nonce' ) ) ) )
);
