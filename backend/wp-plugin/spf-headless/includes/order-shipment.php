<?php
/**
 * "Shipment" box on the WooCommerce order screen: courier, AWB and tracking
 * link. Staff can fill it by hand (works before the Shiprocket API is set
 * up); when an AWB is saved, live tracking uses it.
 */

defined( 'ABSPATH' ) || exit;

const SPF_SHIPMENT_FIELDS = array(
	'_spf_courier'      => 'Courier',
	'_spf_awb'          => 'AWB / tracking number',
	'_spf_tracking_url' => 'Tracking link',
);

add_action(
	'add_meta_boxes',
	static function () {
		if ( ! function_exists( 'wc_get_page_screen_id' ) ) {
			return;
		}
		add_meta_box( 'spf-shipment', 'Shipment', 'spf_shipment_box', wc_get_page_screen_id( 'shop-order' ), 'side', 'high' );
	}
);

function spf_shipment_box( $post_or_order ): void {
	$order = $post_or_order instanceof WC_Order ? $post_or_order : wc_get_order( $post_or_order->ID ?? 0 );
	if ( ! $order ) {
		return;
	}
	wp_nonce_field( 'spf_shipment', 'spf_shipment_nonce' );
	foreach ( SPF_SHIPMENT_FIELDS as $key => $label ) {
		printf(
			'<p><label for="%1$s"><strong>%2$s</strong></label><br><input type="%3$s" class="widefat" id="%1$s" name="%1$s" value="%4$s"></p>',
			esc_attr( $key ),
			esc_html( $label ),
			'_spf_tracking_url' === $key ? 'url' : 'text',
			esc_attr( (string) $order->get_meta( $key ) )
		);
	}
	echo '<p class="description">' . esc_html__( 'Shown to the customer on the tracking page.', 'spf-headless' ) . '</p>';
}

add_action(
	'woocommerce_process_shop_order_meta',
	static function ( $order_id ) {
		if ( ! isset( $_POST['spf_shipment_nonce'] )
			|| ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['spf_shipment_nonce'] ) ), 'spf_shipment' )
			|| ! current_user_can( 'edit_shop_orders' ) ) {
			return;
		}
		$order = wc_get_order( $order_id );
		if ( ! $order ) {
			return;
		}
		foreach ( array_keys( SPF_SHIPMENT_FIELDS ) as $key ) {
			$raw   = isset( $_POST[ $key ] ) ? wp_unslash( $_POST[ $key ] ) : ''; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
			$value = '_spf_tracking_url' === $key ? esc_url_raw( $raw ) : sanitize_text_field( $raw );
			$order->update_meta_data( $key, $value );
		}
		$order->save();
		delete_transient( 'spf_sr_trk_' . $order->get_id() );
	}
);
