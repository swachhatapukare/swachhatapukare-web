<?php
/**
 * GST tax invoices.
 *
 * - Each confirmed order gets the next invoice number for the financial year
 *   (April–March), e.g. SPF/2026-27/0001, at the moment it is confirmed.
 * - Line details (HSN, GST rate) are frozen into the order when the invoice is
 *   issued, so editing a product later never changes an issued invoice.
 * - Within Jharkhand, GST is split into CGST + SGST; elsewhere it is IGST.
 * - The invoice page (shop/invoice.html) reads GET /spf/v1/invoice:
 *   customers with the order number and the order's secret key (sent in their
 *   emails and kept by their browser), staff with their portal sign-in.
 */

defined( 'ABSPATH' ) || exit;

/** Seller details printed on invoices. SPF_SELLER_* constants override. */
function spf_seller(): array {
	$defaults = array(
		'name'    => 'SwachhataPukare Foundation',
		'address' => array( 'HIG-276, Ward No-15, Near Bank Of Baroda', 'Adityapur, Jamshedpur, Jharkhand 831013' ),
		'gstin'   => '20ABHCS8922N1ZZ',
		'state'   => 'JH',
		'email'   => 'shop@swachhatapukare.com',
		'phone'   => '+91 92345 54945',
	);
	$stored = get_option( 'spf_seller', array() );
	$seller = array_merge( $defaults, is_array( $stored ) ? array_filter( $stored ) : array() );
	// Invoices are shop documents: they always give the shop mailbox.
	$seller['email'] = function_exists( 'spf_mail_from' ) ? spf_mail_from( 'shop' ) : $defaults['email'];
	foreach ( array( 'name', 'gstin', 'state' ) as $k ) {
		$const = 'SPF_SELLER_' . strtoupper( $k );
		if ( defined( $const ) ) {
			$seller[ $k ] = constant( $const );
		}
	}
	return $seller;
}

function spf_invoice_prefix(): string {
	return defined( 'SPF_INVOICE_PREFIX' ) ? (string) SPF_INVOICE_PREFIX : 'SPF';
}

/** Statuses in which an order is a confirmed sale and gets an invoice. */
function spf_invoice_statuses(): array {
	return array( 'processing', 'packed', 'shipped', 'out-for-delivery', 'completed' );
}

/** Financial year label for a timestamp, e.g. "2026-27". */
function spf_financial_year( int $ts ): string {
	$y = (int) wp_date( 'Y', $ts );
	$m = (int) wp_date( 'n', $ts );
	$start = $m >= 4 ? $y : $y - 1;
	return sprintf( '%d-%02d', $start, ( $start + 1 ) % 100 );
}

/** Next number in a sequence, safe against two orders at the same moment. */
function spf_next_sequence( string $name ): int {
	$lock = 'spf_lock_' . $name;
	for ( $i = 0; $i < 50; $i++ ) {
		if ( add_option( $lock, time(), '', false ) ) {
			break;
		}
		$held = (int) get_option( $lock );
		if ( $held && $held < time() - 30 ) {
			delete_option( $lock ); // stale lock
		}
		usleep( 100000 );
	}
	wp_cache_delete( $name, 'options' );
	$next = (int) get_option( $name, 0 ) + 1;
	update_option( $name, $next, false );
	delete_option( $lock );
	return $next;
}

/** HSN code of a product (variations use their parent's). */
function spf_product_hsn( $product ): string {
	if ( ! $product instanceof WC_Product ) {
		return '';
	}
	$hsn = (string) $product->get_meta( '_spf_hsn' );
	if ( '' === $hsn && $product->get_parent_id() ) {
		$parent = wc_get_product( $product->get_parent_id() );
		$hsn    = $parent ? (string) $parent->get_meta( '_spf_hsn' ) : '';
	}
	return $hsn;
}

/** GST rate (%) charged on an order item. */
function spf_item_tax_rate( $item ): float {
	$taxes = $item->get_taxes();
	$rate  = 0.0;
	foreach ( array_keys( (array) ( $taxes['total'] ?? array() ) ) as $rate_id ) {
		$rate += (float) WC_Tax::get_rate_percent_value( $rate_id );
	}
	return $rate;
}

/** Issue the invoice for an order if it hasn't one yet. Returns its number. */
function spf_issue_invoice( WC_Order $order ): string {
	$existing = (string) $order->get_meta( '_spf_invoice_no' );
	if ( '' !== $existing ) {
		return $existing;
	}
	if ( ! $order->has_status( spf_invoice_statuses() ) ) {
		return '';
	}
	$now = time();
	$fy  = spf_financial_year( $now );
	$seq = spf_next_sequence( 'spf_invoice_seq_' . str_replace( '-', '_', $fy ) );
	$no  = sprintf( '%s/%s/%04d', spf_invoice_prefix(), $fy, $seq );

	foreach ( $order->get_items() as $item ) {
		$item->update_meta_data( '_spf_hsn', spf_product_hsn( $item->get_product() ) );
		$item->update_meta_data( '_spf_gst_rate', spf_item_tax_rate( $item ) );
		$item->save_meta_data();
	}
	$order->update_meta_data( '_spf_invoice_no', $no );
	$order->update_meta_data( '_spf_invoice_date', gmdate( 'c', $now ) );
	$order->update_meta_data( '_spf_seller', spf_seller() );
	$order->save();
	/* translators: %s: invoice number */
	$order->add_order_note( sprintf( __( 'GST invoice %s issued.', 'spf-headless' ), $no ) );
	return $no;
}

foreach ( spf_invoice_statuses() as $spf_status ) {
	add_action(
		'woocommerce_order_status_' . $spf_status,
		static function ( $order_id ) {
			$order = wc_get_order( $order_id );
			if ( $order instanceof WC_Order ) {
				spf_issue_invoice( $order );
			}
		},
		20
	);
}
unset( $spf_status );

/** Customer link to the invoice page. */
function spf_invoice_url( WC_Order $order ): string {
	return add_query_arg(
		array(
			'order' => $order->get_order_number(),
			'key'   => $order->get_order_key(),
		),
		spf_shop_url() . '/invoice.html'
	);
}

function spf_money( $amount ): float {
	return round( (float) $amount, 2 );
}

/** Everything the invoice page prints. */
function spf_invoice_payload( WC_Order $order ): array {
	$seller   = $order->get_meta( '_spf_seller' );
	$seller   = is_array( $seller ) && $seller ? $seller : spf_seller();
	$state    = $order->get_shipping_state() ? $order->get_shipping_state() : $order->get_billing_state();
	$country  = $order->get_shipping_country() ? $order->get_shipping_country() : $order->get_billing_country();
	$states   = WC()->countries->get_states( 'IN' );
	$intra    = ( 'IN' === $country && strtoupper( (string) $state ) === strtoupper( (string) $seller['state'] ) );
	$lines    = array();
	$taxable  = 0.0;
	$tax      = 0.0;

	foreach ( $order->get_items() as $item ) {
		$qty       = max( 1, (int) $item->get_quantity() );
		$gross     = spf_money( $item->get_subtotal() );
		$net       = spf_money( $item->get_total() );
		$item_tax  = spf_money( $item->get_total_tax() );
		$rate      = $item->get_meta( '_spf_gst_rate' );
		$hsn       = $item->get_meta( '_spf_hsn' );
		$product   = $item->get_product();
		$lines[]   = array(
			'name'     => $item->get_name(),
			'sku'      => $product ? $product->get_sku() : '',
			'hsn'      => '' !== (string) $hsn ? (string) $hsn : spf_product_hsn( $product ),
			'qty'      => $qty,
			'rate'     => spf_money( $gross / $qty ),
			'discount' => spf_money( $gross - $net ),
			'taxable'  => $net,
			'gst_rate' => '' !== (string) $rate ? (float) $rate : spf_item_tax_rate( $item ),
			'tax'      => $item_tax,
			'total'    => spf_money( $net + $item_tax ),
		);
		$taxable += $net;
		$tax     += $item_tax;
	}

	$shipping     = spf_money( $order->get_shipping_total() );
	$shipping_tax = spf_money( $order->get_shipping_tax() );
	$taxable     += $shipping;
	$tax         += $shipping_tax;
	foreach ( $order->get_fees() as $fee ) {
		$taxable += spf_money( $fee->get_total() );
		$tax     += spf_money( $fee->get_total_tax() );
	}
	$total = spf_money( $order->get_total() );
	$half  = spf_money( $tax / 2 );

	return array(
		'invoice_no'       => (string) $order->get_meta( '_spf_invoice_no' ),
		'invoice_date'     => (string) $order->get_meta( '_spf_invoice_date' ),
		'order'            => (string) $order->get_order_number(),
		'order_date'       => spf_iso( $order->get_date_created() ),
		'status'           => $order->get_status(),
		'status_label'     => wc_get_order_status_name( $order->get_status() ),
		'cancelled'        => $order->has_status( array( 'cancelled', 'refunded', 'failed' ) ),
		'payment_method'   => $order->get_payment_method(),
		'payment_title'    => $order->get_payment_method_title(),
		'paid'             => (bool) $order->get_date_paid(),
		'seller'           => $seller,
		'buyer'            => array(
			'name'     => trim( $order->get_billing_first_name() . ' ' . $order->get_billing_last_name() ),
			'company'  => $order->get_billing_company(),
			'gstin'    => (string) $order->get_meta( '_billing_gstin' ),
			'address'  => array_values( array_filter( array( $order->get_billing_address_1(), $order->get_billing_address_2() ) ) ),
			'city'     => $order->get_billing_city(),
			'state'    => $states[ $order->get_billing_state() ] ?? $order->get_billing_state(),
			'postcode' => $order->get_billing_postcode(),
			'phone'    => $order->get_billing_phone(),
			'email'    => $order->get_billing_email(),
		),
		'ship_to'          => array(
			'name'     => trim( $order->get_shipping_first_name() . ' ' . $order->get_shipping_last_name() ),
			'address'  => array_values( array_filter( array( $order->get_shipping_address_1(), $order->get_shipping_address_2() ) ) ),
			'city'     => $order->get_shipping_city(),
			'state'    => $states[ $order->get_shipping_state() ] ?? $order->get_shipping_state(),
			'postcode' => $order->get_shipping_postcode(),
		),
		'place_of_supply'  => ( $states[ $state ] ?? $state ) . ( $state ? ' (' . $state . ')' : '' ),
		'intra_state'      => $intra,
		'lines'            => $lines,
		'shipping'         => $shipping,
		'shipping_tax'     => $shipping_tax,
		'discount'         => spf_money( $order->get_discount_total() ),
		'coupons'          => array_values( $order->get_coupon_codes() ),
		'taxable_total'    => spf_money( $taxable ),
		'cgst'             => $intra ? $half : 0,
		'sgst'             => $intra ? spf_money( $tax - $half ) : 0,
		'igst'             => $intra ? 0 : spf_money( $tax ),
		'tax_total'        => spf_money( $tax ),
		'round_off'        => spf_money( $total - $taxable - $tax ),
		'total'            => $total,
		'currency'         => $order->get_currency(),
	);
}

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/invoice',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'args'                => array(
					'order' => array( 'type' => 'string', 'required' => true ),
					'key'   => array( 'type' => 'string' ),
				),
				'callback'            => 'spf_rest_invoice',
			)
		);
	}
);

function spf_rest_invoice( WP_REST_Request $request ) {
	$not_found = new WP_Error( 'spf_not_found', __( "We couldn't find that invoice.", 'spf-headless' ), array( 'status' => 404 ) );
	$staff     = is_user_logged_in() && spf_can( 'orders' );
	$key       = (string) $request->get_param( 'key' );

	if ( ! $staff ) {
		if ( '' === $key ) {
			return $not_found;
		}
		if ( spf_track_rate_limited() ) {
			return new WP_Error( 'spf_rate_limited', __( 'Too many lookups. Please try again in a few minutes.', 'spf-headless' ), array( 'status' => 429 ) );
		}
	}

	$number = spf_digits( (string) $request->get_param( 'order' ) );
	$order  = $number ? wc_get_order( (int) $number ) : false;
	if ( ! $order instanceof WC_Order ) {
		return $not_found;
	}
	if ( ! $staff && ! hash_equals( $order->get_order_key(), $key ) ) {
		return $not_found;
	}
	if ( '' === (string) $order->get_meta( '_spf_invoice_no' ) ) {
		spf_issue_invoice( $order );
	}
	if ( '' === (string) $order->get_meta( '_spf_invoice_no' ) ) {
		return new WP_Error( 'spf_not_issued', __( 'The invoice is issued once the order is confirmed.', 'spf-headless' ), array( 'status' => 404 ) );
	}

	$response = new WP_REST_Response( spf_invoice_payload( $order ) );
	$response->header( 'Cache-Control', 'no-store, private' );
	return $response;
}

/* Invoice link in the customer's order emails. */
add_action(
	'woocommerce_email_after_order_table',
	static function ( $order, $sent_to_admin, $plain_text ) {
		if ( $sent_to_admin || ! $order instanceof WC_Order || '' === (string) $order->get_meta( '_spf_invoice_no' ) ) {
			return;
		}
		$url = spf_invoice_url( $order );
		if ( $plain_text ) {
			echo "\n" . esc_html__( 'Your GST invoice:', 'spf-headless' ) . ' ' . esc_url_raw( $url ) . "\n";
		} else {
			echo '<p><a href="' . esc_url( $url ) . '">' . esc_html__( 'View or download your GST invoice', 'spf-headless' ) . '</a></p>';
		}
	},
	10,
	3
);

/* HSN code field on the product screen (General tab). */
add_action(
	'woocommerce_product_options_general_product_data',
	static function () {
		woocommerce_wp_text_input(
			array(
				'id'          => '_spf_hsn',
				'label'       => __( 'HSN code', 'spf-headless' ),
				'desc_tip'    => true,
				'description' => __( 'Printed on GST invoices.', 'spf-headless' ),
			)
		);
	}
);
add_action(
	'woocommerce_admin_process_product_object',
	static function ( $product ) {
		if ( isset( $_POST['_spf_hsn'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification -- WooCommerce verifies the product form nonce.
			$product->update_meta_data( '_spf_hsn', preg_replace( '/[^0-9]/', '', wp_unslash( $_POST['_spf_hsn'] ) ) ); // phpcs:ignore
		}
	}
);

/* HSN code over the REST API (portal), as a plain product field. */
add_action(
	'rest_api_init',
	static function () {
		register_rest_field(
			'product',
			'spf_hsn',
			array(
				'get_callback'    => static fn( $p ) => (string) get_post_meta( $p['id'], '_spf_hsn', true ),
				'update_callback' => static function ( $value, $post ) {
					$id = $post instanceof WP_Post ? $post->ID : ( is_object( $post ) && method_exists( $post, 'get_id' ) ? $post->get_id() : 0 );
					if ( $id && current_user_can( 'edit_product', $id ) ) {
						update_post_meta( $id, '_spf_hsn', preg_replace( '/[^0-9]/', '', (string) $value ) );
					}
					return true;
				},
				'schema'          => array( 'type' => 'string', 'context' => array( 'view', 'edit' ) ),
			)
		);
	}
);
