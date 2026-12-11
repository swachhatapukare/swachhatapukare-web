<?php
/**
 * Minimal Shiprocket API client: login token + shipment tracking.
 *
 * Credentials are a Shiprocket *API user* (Shiprocket → Settings → API →
 * Create API User), set only in wp-config.php:
 *   define( 'SPF_SHIPROCKET_EMAIL', '...' );
 *   define( 'SPF_SHIPROCKET_PASSWORD', '...' );
 * Order creation, courier booking and labels are handled by Shiprocket's own
 * WooCommerce channel integration; this client only reads tracking.
 */

defined( 'ABSPATH' ) || exit;

const SPF_SHIPROCKET_API = 'https://apiv2.shiprocket.in/v1/external';

/** @return string|WP_Error */
function spf_shiprocket_token( bool $refresh = false ) {
	if ( ! spf_shiprocket_configured() ) {
		return new WP_Error( 'spf_shiprocket_off', 'Shiprocket is not configured.' );
	}
	$cached = get_transient( 'spf_shiprocket_token' );
	if ( $cached && ! $refresh ) {
		return $cached;
	}
	$res = wp_remote_post(
		SPF_SHIPROCKET_API . '/auth/login',
		array(
			'timeout' => 15,
			'headers' => array( 'Content-Type' => 'application/json' ),
			'body'    => wp_json_encode(
				array(
					'email'    => SPF_SHIPROCKET_EMAIL,
					'password' => SPF_SHIPROCKET_PASSWORD,
				)
			),
		)
	);
	if ( is_wp_error( $res ) ) {
		return $res;
	}
	$body = json_decode( wp_remote_retrieve_body( $res ), true );
	if ( 200 !== wp_remote_retrieve_response_code( $res ) || empty( $body['token'] ) ) {
		return new WP_Error( 'spf_shiprocket_auth', 'Shiprocket login failed (HTTP ' . wp_remote_retrieve_response_code( $res ) . ').' );
	}
	// Shiprocket tokens last 10 days; refresh a day early.
	set_transient( 'spf_shiprocket_token', $body['token'], 9 * DAY_IN_SECONDS );
	return $body['token'];
}

/** @return array|WP_Error Decoded JSON. */
function spf_shiprocket_get( string $path, array $query = array() ) {
	$url = SPF_SHIPROCKET_API . $path . ( $query ? '?' . http_build_query( $query ) : '' );
	for ( $attempt = 0; $attempt < 2; $attempt++ ) {
		$token = spf_shiprocket_token( $attempt > 0 );
		if ( is_wp_error( $token ) ) {
			return $token;
		}
		$res = wp_remote_get(
			$url,
			array(
				'timeout' => 15,
				'headers' => array( 'Authorization' => 'Bearer ' . $token ),
			)
		);
		if ( is_wp_error( $res ) ) {
			return $res;
		}
		$code = wp_remote_retrieve_response_code( $res );
		if ( 401 === $code && 0 === $attempt ) {
			continue; // token expired early: log in again once
		}
		$body = json_decode( wp_remote_retrieve_body( $res ), true );
		if ( $code >= 400 || ! is_array( $body ) ) {
			return new WP_Error( 'spf_shiprocket_http', 'Shiprocket request failed (HTTP ' . $code . ').' );
		}
		return $body;
	}
	return new WP_Error( 'spf_shiprocket_auth', 'Shiprocket rejected the login token.' );
}

/** Finds the first "tracking_data" object anywhere in a Shiprocket response. */
function spf_shiprocket_find_tracking( $data ): ?array {
	if ( ! is_array( $data ) ) {
		return null;
	}
	if ( isset( $data['tracking_data'] ) && is_array( $data['tracking_data'] ) ) {
		return $data['tracking_data'];
	}
	foreach ( $data as $value ) {
		$found = spf_shiprocket_find_tracking( $value );
		if ( $found ) {
			return $found;
		}
	}
	return null;
}

/** Shiprocket tracking_data → the small shape the tracking page uses. */
function spf_shiprocket_normalize( array $t ): ?array {
	$track = isset( $t['shipment_track'][0] ) && is_array( $t['shipment_track'][0] ) ? $t['shipment_track'][0] : array();
	$events = array();
	foreach ( (array) ( $t['shipment_track_activities'] ?? array() ) as $a ) {
		if ( ! is_array( $a ) ) {
			continue;
		}
		$events[] = array(
			'at'       => (string) ( $a['date'] ?? '' ),
			'status'   => (string) ( $a['sr-status-label'] ?? $a['activity'] ?? $a['status'] ?? '' ),
			'detail'   => (string) ( $a['activity'] ?? '' ),
			'location' => (string) ( $a['location'] ?? '' ),
		);
	}
	if ( ! $track && ! $events ) {
		return null;
	}
	return array(
		'courier'        => (string) ( $track['courier_name'] ?? '' ),
		'awb'            => (string) ( $track['awb_code'] ?? '' ),
		'current_status' => (string) ( $track['current_status'] ?? '' ),
		'etd'            => (string) ( $t['etd'] ?? $track['edd'] ?? '' ),
		'delivered_at'   => (string) ( $track['delivered_date'] ?? '' ),
		'tracking_url'   => esc_url_raw( (string) ( $t['track_url'] ?? '' ) ),
		'events'         => $events,
	);
}

/**
 * Live tracking for an order, cached for 30 minutes.
 * Uses the AWB saved on the order if there is one, else the order number.
 */
function spf_shiprocket_tracking( WC_Order $order ): ?array {
	if ( ! spf_shiprocket_configured() ) {
		return null;
	}
	$key    = 'spf_sr_trk_' . $order->get_id();
	$cached = get_transient( $key );
	if ( false !== $cached ) {
		return $cached ?: null;
	}
	$awb  = trim( (string) $order->get_meta( '_spf_awb' ) );
	$data = $awb
		? spf_shiprocket_get( '/courier/track/awb/' . rawurlencode( $awb ) )
		: spf_shiprocket_get( '/courier/track', array( 'order_id' => $order->get_order_number() ) );

	$result = null;
	if ( ! is_wp_error( $data ) ) {
		$t      = spf_shiprocket_find_tracking( $data );
		$result = $t ? spf_shiprocket_normalize( $t ) : null;
	}
	set_transient( $key, $result ?: array(), $result ? 30 * MINUTE_IN_SECONDS : 5 * MINUTE_IN_SECONDS );
	return $result;
}
