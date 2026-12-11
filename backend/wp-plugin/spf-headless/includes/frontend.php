<?php
/**
 * The public side of this install is never shown. Page views go to the
 * matching page on the static sites (a product to its shop page, the cart to
 * the shop cart, anything else to the Foundation home page). wp-admin, login,
 * the REST API, cron, AJAX and payment callbacks (wc-api) are unaffected.
 */

defined( 'ABSPATH' ) || exit;

function spf_frontend_target(): string {
	$shop = spf_shop_url();

	if ( function_exists( 'is_product' ) ) {
		if ( is_product() ) {
			$slug = get_post_field( 'post_name', get_queried_object_id() );
			return $shop . '/product.html?slug=' . rawurlencode( (string) $slug );
		}
		if ( is_shop() || is_product_taxonomy() ) {
			return $shop . '/shop.html';
		}
		if ( is_cart() ) {
			return $shop . '/cart.html';
		}
		if ( is_checkout() ) {
			return $shop . '/checkout.html';
		}
		if ( is_account_page() ) {
			return $shop . '/account.html';
		}
	}
	return spf_public_url() . '/';
}

add_action(
	'template_redirect',
	static function () {
		if ( is_robots() || is_favicon() ) {
			return;
		}
		/**
		 * Return true to let a front-end request render normally
		 * (e.g. a payment page a gateway needs later).
		 */
		if ( apply_filters( 'spf_headless_allow_frontend', false ) ) {
			return;
		}
		wp_redirect( spf_frontend_target(), 302, 'SPF Headless' ); // phpcs:ignore WordPress.Security.SafeRedirect -- external by design
		exit;
	},
	1
);
