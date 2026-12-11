<?php
/**
 * Order fulfilment statuses between "Processing" and "Completed", so staff
 * can move an order along and the customer's tracking page follows:
 *
 *   Processing → Packed → Shipped → Out for delivery → Completed (delivered)
 *
 * Stock is reduced once, when the order is placed, and restored if it is
 * cancelled (WooCommerce's own rules); these statuses don't touch stock.
 */

defined( 'ABSPATH' ) || exit;

function spf_fulfilment_statuses(): array {
	return array(
		'wc-packed'           => _x( 'Packed', 'Order status', 'spf-headless' ),
		'wc-shipped'          => _x( 'Shipped', 'Order status', 'spf-headless' ),
		'wc-out-for-delivery' => _x( 'Out for delivery', 'Order status', 'spf-headless' ),
	);
}

add_action(
	'init',
	static function () {
		foreach ( spf_fulfilment_statuses() as $status => $label ) {
			register_post_status(
				$status,
				array(
					'label'                     => $label,
					'public'                    => false,
					'exclude_from_search'       => false,
					'show_in_admin_all_list'    => true,
					'show_in_admin_status_list' => true,
					/* translators: %s: number of orders */
					'label_count'               => _n_noop( $label . ' <span class="count">(%s)</span>', $label . ' <span class="count">(%s)</span>', 'spf-headless' ),
				)
			);
		}
	}
);

/* Show them right after "Processing" everywhere WooCommerce lists statuses. */
add_filter(
	'wc_order_statuses',
	static function ( $statuses ) {
		$out = array();
		foreach ( $statuses as $key => $label ) {
			$out[ $key ] = $label;
			if ( 'wc-processing' === $key ) {
				$out = array_merge( $out, spf_fulfilment_statuses() );
			}
		}
		return $out + spf_fulfilment_statuses();
	}
);

/* Orders in these statuses are confirmed sales: include them in reports and
   let staff still edit and cancel them. */
add_filter(
	'woocommerce_reports_order_statuses',
	static function ( $statuses ) {
		if ( is_array( $statuses ) && in_array( 'processing', $statuses, true ) ) {
			$statuses = array_merge( $statuses, array( 'packed', 'shipped', 'out-for-delivery' ) );
		}
		return $statuses;
	}
);
add_filter(
	'woocommerce_valid_order_statuses_for_cancel',
	static fn( $s ) => array_merge( (array) $s, array( 'packed' ) )
);
add_filter(
	'wc_order_is_editable',
	static fn( $editable, $order ) => $editable || $order->has_status( 'packed' ),
	10,
	2
);

/* Bulk actions on the Orders screen ("Change status to packed", …). */
foreach ( array( 'woocommerce_page_wc-orders', 'edit-shop_order' ) as $spf_screen ) {
	add_filter(
		'bulk_actions-' . $spf_screen,
		static function ( $actions ) {
			foreach ( spf_fulfilment_statuses() as $status => $label ) {
				/* translators: %s: order status */
				$actions[ 'mark_' . substr( $status, 3 ) ] = sprintf( __( 'Change status to %s', 'spf-headless' ), strtolower( $label ) );
			}
			return $actions;
		}
	);
}
unset( $spf_screen );

/* Meta keys the portal may read and write over the REST API. */
function spf_order_shipment_keys(): array {
	return array( '_spf_courier', '_spf_awb', '_spf_tracking_url' );
}

function spf_save_shipment_fields( WC_Order $order, array $fields ): void {
	foreach ( spf_order_shipment_keys() as $key ) {
		if ( ! array_key_exists( $key, $fields ) ) {
			continue;
		}
		$raw   = (string) $fields[ $key ];
		$value = '_spf_tracking_url' === $key ? esc_url_raw( trim( $raw ), array( 'http', 'https' ) ) : sanitize_text_field( $raw );
		$order->update_meta_data( $key, $value );
	}
	$order->save();
	delete_transient( 'spf_sr_trk_' . $order->get_id() );
}

/* Portal extras on every REST order: invoice number and shipment. */
add_filter(
	'woocommerce_rest_prepare_shop_order_object',
	static function ( $response, $order ) {
		if ( $order instanceof WC_Order ) {
			$data        = $response->get_data();
			$data['spf'] = array(
				'invoice_no'   => (string) $order->get_meta( '_spf_invoice_no' ),
				'invoice_date' => (string) $order->get_meta( '_spf_invoice_date' ),
				'courier'      => (string) $order->get_meta( '_spf_courier' ),
				'awb'          => (string) $order->get_meta( '_spf_awb' ),
				'tracking_url' => (string) $order->get_meta( '_spf_tracking_url' ),
			);
			$response->set_data( $data );
		}
		return $response;
	},
	10,
	2
);

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/orders/(?P<id>\d+)/shipment',
			array(
				'methods'             => 'POST',
				'permission_callback' => spf_rest_can( 'orders' ),
				'args'                => array(
					'courier'      => array( 'type' => 'string' ),
					'awb'          => array( 'type' => 'string' ),
					'tracking_url' => array( 'type' => 'string' ),
				),
				'callback'            => static function ( WP_REST_Request $request ) {
					$order = wc_get_order( (int) $request['id'] );
					if ( ! $order instanceof WC_Order ) {
						return new WP_Error( 'spf_not_found', __( 'Order not found.', 'spf-headless' ), array( 'status' => 404 ) );
					}
					$fields = array();
					foreach ( array( 'courier', 'awb', 'tracking_url' ) as $f ) {
						if ( null !== $request->get_param( $f ) ) {
							$fields[ '_spf_' . $f ] = $request->get_param( $f );
						}
					}
					spf_save_shipment_fields( $order, $fields );
					return array(
						'courier'      => (string) $order->get_meta( '_spf_courier' ),
						'awb'          => (string) $order->get_meta( '_spf_awb' ),
						'tracking_url' => (string) $order->get_meta( '_spf_tracking_url' ),
					);
				},
			)
		);
	}
);
