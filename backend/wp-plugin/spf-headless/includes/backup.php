<?php
/**
 * Data archive for the portal's "Data & Backups" tab: one JSON file with the
 * orders, enquiries (with their conversations), catalogue, articles and site
 * content. A readable copy of the business data — not a substitute for the
 * hosting's full backups of files and database.
 *
 * GET /spf/v1/backup  (administrators and shop managers)
 */

defined( 'ABSPATH' ) || exit;

function spf_backup_orders(): array {
	if ( ! function_exists( 'wc_get_orders' ) ) {
		return array();
	}
	$out  = array();
	$page = 1;
	do {
		$orders = wc_get_orders(
			array(
				'type'     => 'shop_order',
				'limit'    => 200,
				'paged'    => $page,
				'orderby'  => 'date',
				'order'    => 'DESC',
				'paginate' => false,
			)
		);
		foreach ( $orders as $o ) {
			$items = array();
			foreach ( $o->get_items() as $item ) {
				$product = $item->get_product();
				$items[] = array(
					'name'  => $item->get_name(),
					'sku'   => $product ? $product->get_sku() : '',
					'qty'   => $item->get_quantity(),
					'total' => (float) $item->get_total() + (float) $item->get_total_tax(),
				);
			}
			$out[] = array(
				'id'         => $o->get_id(),
				'date'       => $o->get_date_created() ? $o->get_date_created()->date( 'c' ) : '',
				'status'     => $o->get_status(),
				'customer'   => array(
					'name'  => trim( $o->get_billing_first_name() . ' ' . $o->get_billing_last_name() ),
					'phone' => $o->get_billing_phone(),
					'email' => $o->get_billing_email(),
				),
				'address'    => array(
					'line1'   => $o->get_shipping_address_1() ? $o->get_shipping_address_1() : $o->get_billing_address_1(),
					'line2'   => $o->get_shipping_address_2() ? $o->get_shipping_address_2() : $o->get_billing_address_2(),
					'city'    => $o->get_shipping_city() ? $o->get_shipping_city() : $o->get_billing_city(),
					'state'   => $o->get_shipping_state() ? $o->get_shipping_state() : $o->get_billing_state(),
					'pincode' => $o->get_shipping_postcode() ? $o->get_shipping_postcode() : $o->get_billing_postcode(),
				),
				'items'      => $items,
				'shipping'   => (float) $o->get_shipping_total() + (float) $o->get_shipping_tax(),
				'discount'   => (float) $o->get_discount_total(),
				'tax'        => (float) $o->get_total_tax(),
				'total'      => (float) $o->get_total(),
				'payment'    => $o->get_payment_method_title(),
				'invoice_no' => (string) $o->get_meta( '_spf_invoice_no' ),
				'shipment'   => array_filter(
					array(
						'courier'      => (string) $o->get_meta( '_spf_courier' ),
						'awb'          => (string) $o->get_meta( '_spf_awb' ),
						'tracking_url' => (string) $o->get_meta( '_spf_tracking_url' ),
					)
				),
			);
		}
		++$page;
	} while ( count( $orders ) === 200 );
	return $out;
}

function spf_backup(): array {
	$enquiries = get_posts(
		array(
			'post_type'      => SPF_ENQ_TYPE,
			'post_status'    => 'private',
			'posts_per_page' => -1,
			'orderby'        => 'date',
			'order'          => 'DESC',
		)
	);
	$content   = spf_content_get();
	return array(
		'generated_at' => gmdate( 'c' ),
		'site'         => home_url(),
		'plugin'       => SPF_HEADLESS_VERSION,
		'seller'       => spf_seller(),
		'orders'       => spf_backup_orders(),
		'enquiries'    => array_map( static fn( $p ) => spf_enquiry_payload( $p, true ), $enquiries ),
		'products'     => spf_export_products(),
		'categories'   => spf_export_categories(),
		'posts'        => spf_export_posts(),
		'content'      => array(
			'copy'       => (object) ( $content['copy'] ?? array() ),
			'foundation' => $content['foundation'] ?? null,
			'impact'     => $content['impact'] ?? null,
			'gallery'    => $content['gallery'] ?? null,
		),
	);
}

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/backup',
			array(
				'methods'             => 'GET',
				'callback'            => static function () {
					$res = rest_ensure_response( spf_backup() );
					$res->header( 'Cache-Control', 'no-store' );
					return $res;
				},
				'permission_callback' => spf_rest_can( 'settings' ),
			)
		);
	}
);
