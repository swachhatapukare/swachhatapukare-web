<?php
/**
 * Public order tracking: GET /wp-json/spf/v1/track?order=<number>&contact=<email or phone>
 *
 * The customer proves it's their order with the email or phone used at
 * checkout. Answers are the same for "no such order" and "wrong contact", the
 * response carries no address, email or phone, and each IP gets a limited
 * number of lookups, so the endpoint can't be used to fish for orders.
 */

defined( 'ABSPATH' ) || exit;

const SPF_TRACK_LIMIT  = 15;  // lookups…
const SPF_TRACK_WINDOW = 900; // …per 15 minutes per IP

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/track',
			array(
				'methods'             => WP_REST_Server::READABLE,
				'permission_callback' => '__return_true',
				'callback'            => 'spf_rest_track',
				'args'                => array(
					'order'   => array(
						'type'     => 'string',
						'required' => true,
					),
					'contact' => array(
						'type'     => 'string',
						'required' => true,
					),
				),
			)
		);
	}
);

function spf_track_rate_limited(): bool {
	$ip  = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : 'unknown';
	$key = 'spf_trk_rl_' . md5( $ip );
	$hit = get_transient( $key );
	if ( ! is_array( $hit ) || $hit['until'] < time() ) {
		$hit = array(
			'n'     => 0,
			'until' => time() + SPF_TRACK_WINDOW,
		);
	}
	++$hit['n'];
	set_transient( $key, $hit, max( 1, $hit['until'] - time() ) );
	return $hit['n'] > SPF_TRACK_LIMIT;
}

function spf_digits( string $s ): string {
	return preg_replace( '/\D+/', '', $s );
}

function spf_contact_matches( WC_Order $order, string $contact ): bool {
	$contact = trim( $contact );
	if ( is_email( $contact ) ) {
		$email = strtolower( (string) $order->get_billing_email() );
		return '' !== $email && hash_equals( $email, strtolower( $contact ) );
	}
	$given = substr( spf_digits( $contact ), -10 );
	if ( strlen( $given ) < 10 ) {
		return false;
	}
	foreach ( array( $order->get_billing_phone(), $order->get_shipping_phone() ) as $phone ) {
		$have = substr( spf_digits( (string) $phone ), -10 );
		if ( strlen( $have ) === 10 && hash_equals( $have, $given ) ) {
			return true;
		}
	}
	return false;
}

function spf_iso( $date ): ?string {
	return $date instanceof WC_DateTime ? $date->date( DATE_ATOM ) : null;
}

/** Public, minimal view of an order for the tracking page. */
function spf_track_payload( WC_Order $order ): array {
	$items = array();
	foreach ( $order->get_items() as $item ) {
		$product = $item->get_product();
		$items[] = array(
			'name'     => $item->get_name(),
			'quantity' => (int) $item->get_quantity(),
			'total'    => wc_format_decimal( (float) $item->get_total() + (float) $item->get_total_tax(), 2 ),
			'sku'      => $product ? (string) $product->get_sku() : '',
			'slug'     => $product ? (string) get_post_field( 'post_name', $product->get_parent_id() ?: $product->get_id() ) : '',
		);
	}

	$shipment = spf_shiprocket_tracking( $order );
	$manual   = array(
		'courier'      => (string) $order->get_meta( '_spf_courier' ),
		'awb'          => (string) $order->get_meta( '_spf_awb' ),
		'tracking_url' => esc_url_raw( (string) $order->get_meta( '_spf_tracking_url' ) ),
	);
	if ( $shipment ) {
		foreach ( $manual as $k => $v ) {
			if ( '' === $shipment[ $k ] && '' !== $v ) {
				$shipment[ $k ] = $v;
			}
		}
	} elseif ( '' !== $manual['awb'] || '' !== $manual['courier'] ) {
		$shipment = $manual + array(
			'current_status' => '',
			'etd'            => '',
			'delivered_at'   => '',
			'events'         => array(),
		);
	}

	return array(
		'order'          => (string) $order->get_order_number(),
		'status'         => $order->get_status(),
		'status_label'   => wc_get_order_status_name( $order->get_status() ),
		'placed_at'      => spf_iso( $order->get_date_created() ),
		'paid_at'        => spf_iso( $order->get_date_paid() ),
		'completed_at'   => spf_iso( $order->get_date_completed() ),
		'payment_method' => $order->get_payment_method_title(),
		'currency'       => $order->get_currency(),
		'total'          => wc_format_decimal( $order->get_total(), 2 ),
		'items'          => $items,
		'ship_to'        => array(
			'city'     => $order->get_shipping_city() ?: $order->get_billing_city(),
			'state'    => $order->get_shipping_state() ?: $order->get_billing_state(),
			'postcode' => $order->get_shipping_postcode() ?: $order->get_billing_postcode(),
		),
		'shipment'       => $shipment,
	);
}

function spf_rest_track( WP_REST_Request $request ) {
	if ( spf_track_rate_limited() ) {
		return new WP_Error( 'spf_rate_limited', __( 'Too many lookups. Please try again in a few minutes.', 'spf-headless' ), array( 'status' => 429 ) );
	}
	$not_found = new WP_Error( 'spf_not_found', __( "We couldn't find an order with those details.", 'spf-headless' ), array( 'status' => 404 ) );

	$number = spf_digits( (string) $request->get_param( 'order' ) );
	$order  = $number ? wc_get_order( (int) $number ) : false;
	if ( ! $order instanceof WC_Order || $order instanceof WC_Order_Refund
		|| in_array( $order->get_status(), array( 'checkout-draft', 'trash' ), true )
		|| ! spf_contact_matches( $order, (string) $request->get_param( 'contact' ) ) ) {
		return $not_found;
	}

	$response = rest_ensure_response( spf_track_payload( $order ) );
	$response->header( 'Cache-Control', 'no-store' );
	return $response;
}
