<?php
/**
 * Store settings that must match the shop pages (assets/js/config.js), so the
 * total a customer sees in the cart is the total WooCommerce charges:
 *   courier ₹79, free above ₹999 (after discount), GST 5% on items (not on
 *   courier), prices exclude GST, whole rupees, COD up to ₹5,000,
 *   coupon SWACHH10 = 10% off.
 *
 * WooCommerce → SPF Headless shows each setting and an "Apply" button.
 * If a value changes, change it in BOTH places (or in wp-config.php via the
 * constants below) — the checkout warns the customer if they ever differ.
 */

defined( 'ABSPATH' ) || exit;

function spf_store_values(): array {
	return apply_filters(
		'spf_headless_store_values',
		array(
			'shipping_flat'  => defined( 'SPF_SHIPPING_FLAT' ) ? (float) SPF_SHIPPING_FLAT : 79,
			'free_above'     => defined( 'SPF_FREE_SHIPPING_ABOVE' ) ? (float) SPF_FREE_SHIPPING_ABOVE : 999,
			'gst_percent'    => defined( 'SPF_GST_PERCENT' ) ? (float) SPF_GST_PERCENT : 5,
			'cod_max'        => defined( 'SPF_COD_MAX' ) ? (float) SPF_COD_MAX : 5000,
			'coupons'        => array(
				'SWACHH10' => array( 'type' => 'percent', 'amount' => 10 ),
			),
		)
	);
}

/* COD only up to the limit, enforced on the server (Store API checkout uses this list). */
add_filter(
	'woocommerce_available_payment_gateways',
	static function ( $gateways ) {
		if ( isset( $gateways['cod'] ) && function_exists( 'WC' ) && WC()->cart
			&& (float) WC()->cart->get_total( 'edit' ) > spf_store_values()['cod_max'] ) {
			unset( $gateways['cod'] );
		}
		return $gateways;
	}
);

/* -------------------------------------------------------------- inspection */

function spf_store_find_gst_rate(): ?array {
	global $wpdb;
	$row = $wpdb->get_row(
		"SELECT * FROM {$wpdb->prefix}woocommerce_tax_rates WHERE tax_rate_country = 'IN' AND tax_rate_class = '' ORDER BY tax_rate_order LIMIT 1",
		ARRAY_A
	);
	return $row ?: null;
}

function spf_store_find_zone(): ?WC_Shipping_Zone {
	foreach ( WC_Shipping_Zones::get_zones() as $z ) {
		foreach ( $z['zone_locations'] as $loc ) {
			if ( 'country' === $loc->type && 'IN' === $loc->code ) {
				return new WC_Shipping_Zone( $z['id'] );
			}
		}
	}
	return null;
}

function spf_store_zone_methods( ?WC_Shipping_Zone $zone ): array {
	$out = array( 'flat_rate' => null, 'free_shipping' => null );
	if ( $zone ) {
		foreach ( $zone->get_shipping_methods( true ) as $m ) {
			if ( array_key_exists( $m->id, $out ) && ! $out[ $m->id ] ) {
				$out[ $m->id ] = $m;
			}
		}
	}
	return $out;
}

/** @return array<int, array{0:string,1:string,2:string,3:bool}> setting, expected, current, ok */
function spf_store_checks(): array {
	if ( ! class_exists( 'WooCommerce' ) ) {
		return array();
	}
	$v       = spf_store_values();
	$rate    = spf_store_find_gst_rate();
	$zone    = spf_store_find_zone();
	$methods = spf_store_zone_methods( $zone );
	$flat    = $methods['flat_rate'] ? (float) $methods['flat_rate']->get_option( 'cost' ) : null;
	$free    = $methods['free_shipping'];
	$cod     = get_option( 'woocommerce_cod_settings', array() );
	$yes     = static fn( $o ) => 'yes' === get_option( $o );
	$money   = static fn( $n ) => '₹' . wc_format_decimal( $n, 0 );

	$checks = array(
		array( 'Sell and ship to', 'India only', 'specific' === get_option( 'woocommerce_allowed_countries' ) ? implode( ', ', (array) get_option( 'woocommerce_specific_allowed_countries' ) ) : get_option( 'woocommerce_allowed_countries' ), 'specific' === get_option( 'woocommerce_allowed_countries' ) && array( 'IN' ) === array_values( (array) get_option( 'woocommerce_specific_allowed_countries' ) ) ),
		array( 'Taxes enabled', 'Yes', $yes( 'woocommerce_calc_taxes' ) ? 'Yes' : 'No', $yes( 'woocommerce_calc_taxes' ) ),
		array( 'Prices entered', 'Excluding GST', $yes( 'woocommerce_prices_include_tax' ) ? 'Including GST' : 'Excluding GST', ! $yes( 'woocommerce_prices_include_tax' ) ),
		array( 'GST rounding', 'On the subtotal', $yes( 'woocommerce_tax_round_at_subtotal' ) ? 'On the subtotal' : 'Per line', $yes( 'woocommerce_tax_round_at_subtotal' ) ),
		array( 'GST rate (India)', $v['gst_percent'] . '%, not on courier', $rate ? (float) $rate['tax_rate'] . '%' . ( $rate['tax_rate_shipping'] ? ', also on courier' : ', not on courier' ) : 'none', $rate && (float) $rate['tax_rate'] === (float) $v['gst_percent'] && ! $rate['tax_rate_shipping'] ),
		array( 'Shipping zone', 'India', $zone ? $zone->get_zone_name() : 'none', (bool) $zone ),
		array( 'Courier charge (flat rate)', $money( $v['shipping_flat'] ), null === $flat ? 'none' : $money( $flat ), null !== $flat && $flat === (float) $v['shipping_flat'] ),
		array( 'Free courier above', $money( $v['free_above'] ) . ' after discount', $free ? $money( $free->get_option( 'min_amount' ) ) . ( 'yes' === $free->get_option( 'ignore_discounts' ) ? ' before discount' : ' after discount' ) : 'none', $free && (float) $free->get_option( 'min_amount' ) === (float) $v['free_above'] && 'min_amount' === $free->get_option( 'requires' ) && 'yes' !== $free->get_option( 'ignore_discounts' ) ),
		array( 'Cash on delivery', 'On, up to ' . $money( $v['cod_max'] ), ( $cod['enabled'] ?? 'no' ) === 'yes' ? 'On' : 'Off', ( $cod['enabled'] ?? 'no' ) === 'yes' ),
		array( 'Prices in', 'Whole rupees (no paise)', 0 === (int) get_option( 'woocommerce_price_num_decimals', 2 ) ? 'Whole rupees' : get_option( 'woocommerce_price_num_decimals', 2 ) . ' decimals', 0 === (int) get_option( 'woocommerce_price_num_decimals', 2 ) ),
		array( 'Coupons enabled', 'Yes', $yes( 'woocommerce_enable_coupons' ) ? 'Yes' : 'No', $yes( 'woocommerce_enable_coupons' ) ),
	);
	foreach ( $v['coupons'] as $code => $c ) {
		$id     = wc_get_coupon_id_by_code( $code );
		$coupon = $id ? new WC_Coupon( $id ) : null;
		$ok     = $coupon && 'percent' === $coupon->get_discount_type() && (float) $coupon->get_amount() === (float) $c['amount'];
		$checks[] = array( 'Coupon ' . $code, $c['amount'] . '% off', $coupon ? $coupon->get_amount() . ( 'percent' === $coupon->get_discount_type() ? '% off' : ' ' . $coupon->get_discount_type() ) : 'none', $ok );
	}
	$shop     = spf_mail_from( 'shop' );
	$from     = (string) get_option( 'woocommerce_email_from_address' );
	$checks[] = array( 'Order emails sent from', $shop, $from ? $from : 'none', strtolower( $from ) === strtolower( $shop ) );
	foreach ( spf_store_staff_emails() as $id => $label ) {
		$to       = (string) ( ( (array) get_option( 'woocommerce_' . $id . '_settings', array() ) )['recipient'] ?? '' );
		$checks[] = array( $label . ' alert goes to', $shop, $to ? $to : get_option( 'admin_email' ) . ' (site admin)', strtolower( trim( $to ) ) === strtolower( $shop ) );
	}
	return $checks;
}

/** WooCommerce's emails to the team (as opposed to customers). */
function spf_store_staff_emails(): array {
	return array(
		'new_order'       => 'New order',
		'cancelled_order' => 'Cancelled order',
		'failed_order'    => 'Failed order',
	);
}

/* ------------------------------------------------------------------ apply */

function spf_store_apply(): void {
	$v = spf_store_values();

	update_option( 'woocommerce_allowed_countries', 'specific' );
	update_option( 'woocommerce_specific_allowed_countries', array( 'IN' ) );
	update_option( 'woocommerce_ship_to_countries', '' );
	update_option( 'woocommerce_calc_taxes', 'yes' );
	update_option( 'woocommerce_prices_include_tax', 'no' );
	update_option( 'woocommerce_tax_round_at_subtotal', 'yes' );
	update_option( 'woocommerce_tax_display_shop', 'excl' );
	update_option( 'woocommerce_tax_display_cart', 'excl' );
	update_option( 'woocommerce_enable_coupons', 'yes' );
	update_option( 'woocommerce_price_num_decimals', 0 ); // the shop pages show whole rupees
	update_option( 'woocommerce_currency', 'INR' );

	$rate_data = array(
		'tax_rate_country'  => 'IN',
		'tax_rate_state'    => '',
		'tax_rate'          => wc_format_decimal( $v['gst_percent'], 4 ),
		'tax_rate_name'     => 'GST',
		'tax_rate_priority' => 1,
		'tax_rate_compound' => 0,
		'tax_rate_shipping' => 0,
		'tax_rate_order'    => 0,
		'tax_rate_class'    => '',
	);
	$rate = spf_store_find_gst_rate();
	if ( $rate ) {
		WC_Tax::_update_tax_rate( (int) $rate['tax_rate_id'], $rate_data );
	} else {
		WC_Tax::_insert_tax_rate( $rate_data );
	}

	$zone = spf_store_find_zone();
	if ( ! $zone ) {
		$zone = new WC_Shipping_Zone();
		$zone->set_zone_name( 'India' );
		$zone->add_location( 'IN', 'country' );
		$zone->save();
	}
	$methods = spf_store_zone_methods( $zone );
	foreach ( array( 'flat_rate', 'free_shipping' ) as $type ) {
		if ( ! $methods[ $type ] ) {
			$instance_id = $zone->add_shipping_method( $type );
			foreach ( $zone->get_shipping_methods() as $m ) {
				if ( (int) $m->get_instance_id() === (int) $instance_id ) {
					$methods[ $type ] = $m;
				}
			}
		}
	}
	if ( $methods['flat_rate'] ) {
		$key  = $methods['flat_rate']->get_instance_option_key();
		$opts = array_merge(
			(array) get_option( $key, array() ),
			array(
				'title'      => 'Courier',
				'tax_status' => 'none',
				'cost'       => wc_format_decimal( $v['shipping_flat'], 2 ),
			)
		);
		update_option( $key, $opts );
	}
	if ( $methods['free_shipping'] ) {
		$key  = $methods['free_shipping']->get_instance_option_key();
		$opts = array_merge(
			(array) get_option( $key, array() ),
			array(
				'title'            => 'Free courier',
				'requires'         => 'min_amount',
				'min_amount'       => wc_format_decimal( $v['free_above'], 2 ),
				'ignore_discounts' => 'no',
			)
		);
		update_option( $key, $opts );
	}

	// Every shop email goes from, and to, the shop mailbox.
	update_option( 'woocommerce_email_from_address', spf_mail_from( 'shop' ) );
	update_option( 'woocommerce_email_from_name', spf_seller()['name'] );
	foreach ( array_keys( spf_store_staff_emails() ) as $id ) {
		$opts              = (array) get_option( 'woocommerce_' . $id . '_settings', array() );
		$opts['recipient'] = spf_mail_from( 'shop' );
		update_option( 'woocommerce_' . $id . '_settings', $opts );
	}

	$cod            = (array) get_option( 'woocommerce_cod_settings', array() );
	$cod['enabled'] = 'yes';
	$cod['title']   = $cod['title'] ?? 'Cash on delivery';
	update_option( 'woocommerce_cod_settings', $cod );

	foreach ( $v['coupons'] as $code => $c ) {
		$id     = wc_get_coupon_id_by_code( $code );
		$coupon = new WC_Coupon( $id ?: 0 );
		$coupon->set_code( $code );
		$coupon->set_discount_type( 'percent' === $c['type'] ? 'percent' : 'fixed_cart' );
		$coupon->set_amount( $c['amount'] );
		$coupon->save();
	}

	WC_Cache_Helper::invalidate_cache_group( 'taxes' );
	WC_Cache_Helper::get_transient_version( 'shipping', true );
}

add_action(
	'admin_post_spf_store_apply',
	static function () {
		if ( ! current_user_can( 'manage_woocommerce' ) ) {
			wp_die( esc_html__( 'Sorry, you are not allowed to do that.', 'spf-headless' ), 403 );
		}
		check_admin_referer( 'spf_store_apply' );
		spf_store_apply();
		wp_safe_redirect( add_query_arg( array( 'page' => 'spf-headless', 'spf_applied' => 1 ), admin_url( 'admin.php' ) ) );
		exit;
	}
);

function spf_store_section(): void {
	$checks = spf_store_checks();
	if ( ! $checks ) {
		return;
	}
	echo '<h2>Store settings (must match the shop pages)</h2>';
	if ( isset( $_GET['spf_applied'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
		echo '<div class="notice notice-success inline"><p>Store settings applied.</p></div>';
	}
	echo '<table class="widefat striped" style="max-width:900px"><thead><tr><th>Setting</th><th>Shop pages use</th><th>WooCommerce now</th><th></th></tr></thead><tbody>';
	$all_ok = true;
	foreach ( $checks as list( $label, $expected, $current, $ok ) ) {
		$all_ok = $all_ok && $ok;
		printf(
			'<tr><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>',
			esc_html( $label ),
			esc_html( $expected ),
			esc_html( (string) $current ),
			$ok ? '<span style="color:#008a20">&#10003;</span>' : '<strong style="color:#b32d2e">&#10007;</strong>'
		);
	}
	echo '</tbody></table>';
	if ( ! $all_ok ) {
		echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" style="margin-top:12px">';
		wp_nonce_field( 'spf_store_apply' );
		echo '<input type="hidden" name="action" value="spf_store_apply">';
		submit_button( 'Apply these store settings', 'primary', 'submit', false );
		echo ' <span class="description">Sets only the rows above. Existing orders and products are not changed.</span></form>';
	}
}
