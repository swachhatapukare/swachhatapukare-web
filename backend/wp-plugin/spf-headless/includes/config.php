<?php
/**
 * Settings. Every value can be overridden with a constant in wp-config.php;
 * secrets (Shiprocket) live only there, never in the database or the repo.
 */

defined( 'ABSPATH' ) || exit;

/** Shop site (product, cart, checkout, account, tracking pages). */
function spf_shop_url(): string {
	return untrailingslashit( defined( 'SPF_SHOP_URL' ) ? SPF_SHOP_URL : 'https://shop.swachhatapukare.com' );
}

/** Main Foundation site. Visitors who open this backend in a browser are sent here. */
function spf_public_url(): string {
	return untrailingslashit( defined( 'SPF_PUBLIC_URL' ) ? SPF_PUBLIC_URL : 'https://www.swachhatapukare.com' );
}

/**
 * Browser origins allowed to call the REST API (Store API, tracking).
 * SPF_ALLOWED_ORIGINS adds to the defaults: comma-separated, e.g.
 * define( 'SPF_ALLOWED_ORIGINS', 'http://localhost:8000' );
 *
 * @return string[]
 */
function spf_allowed_origins(): array {
	$origins = array(
		'https://www.swachhatapukare.com',
		'https://shop.swachhatapukare.com',
		'https://tedxbistupur.swachhatapukare.com',
		spf_shop_url(),
		spf_public_url(),
	);
	if ( defined( 'SPF_ALLOWED_ORIGINS' ) && is_string( SPF_ALLOWED_ORIGINS ) ) {
		$origins = array_merge( $origins, explode( ',', SPF_ALLOWED_ORIGINS ) );
	}
	$origins = array_map( static fn( $o ) => untrailingslashit( strtolower( trim( $o ) ) ), $origins );
	return array_values( array_unique( array_filter( $origins ) ) );
}

function spf_shiprocket_configured(): bool {
	return defined( 'SPF_SHIPROCKET_EMAIL' ) && defined( 'SPF_SHIPROCKET_PASSWORD' )
		&& SPF_SHIPROCKET_EMAIL && SPF_SHIPROCKET_PASSWORD;
}
