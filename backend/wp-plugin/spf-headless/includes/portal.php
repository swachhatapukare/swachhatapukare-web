<?php
/**
 * Operations Portal sign-in bridge.
 *
 * The portal is a page on the shop site (admin.html). Staff sign in on this
 * install's own login screen (with Wordfence two-factor), which sends them
 * back to the portal. The portal then asks GET /spf/v1/session, with the login
 * cookie, for a REST nonce, and sends that nonce on every API call, so
 * WordPress handles all permissions. No password ever touches the static site.
 *
 * shop. and cms. are the same site (swachhatapukare.com), so the login
 * cookie is sent on these requests without any third-party cookies.
 */

defined( 'ABSPATH' ) || exit;

/** Portal areas and the capability each one needs. */
function spf_portal_areas(): array {
	return array(
		'orders'    => 'edit_shop_orders',
		'inventory' => 'edit_products',
		'content'   => 'edit_others_posts',
		'enquiries' => 'edit_shop_orders',
		'settings'  => 'manage_woocommerce',
	);
}

function spf_can( string $area, int $user_id = 0 ): bool {
	$areas = spf_portal_areas();
	if ( ! isset( $areas[ $area ] ) ) {
		return false;
	}
	$cap = $areas[ $area ];
	if ( 'enquiries' === $area ) {
		return $user_id ? ( user_can( $user_id, $cap ) || user_can( $user_id, 'edit_others_posts' ) )
			: ( current_user_can( $cap ) || current_user_can( 'edit_others_posts' ) );
	}
	return $user_id ? user_can( $user_id, $cap ) : current_user_can( $cap );
}

/** REST permission callback for an area. */
function spf_rest_can( string $area ): callable {
	return static function () use ( $area ) {
		if ( ! is_user_logged_in() ) {
			return new WP_Error( 'spf_signed_out', __( 'Please sign in again.', 'spf-headless' ), array( 'status' => 401 ) );
		}
		if ( ! spf_can( $area ) ) {
			return new WP_Error( 'spf_forbidden', __( "Your account doesn't have access to this.", 'spf-headless' ), array( 'status' => 403 ) );
		}
		return true;
	};
}

function spf_portal_url(): string {
	return spf_shop_url() . '/admin.html';
}

/** Let the login screen send people back to the Foundation's sites. */
add_filter(
	'allowed_redirect_hosts',
	static function ( $hosts ) {
		foreach ( spf_allowed_origins() as $origin ) {
			$host = wp_parse_url( $origin, PHP_URL_HOST );
			if ( $host ) {
				$hosts[] = $host;
			}
		}
		return array_values( array_unique( $hosts ) );
	}
);

/* JSONP would let any website read API answers made with the login cookie. */
add_filter( 'rest_jsonp_enabled', '__return_false' );

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/session',
			array(
				'methods'             => 'GET',
				'callback'            => 'spf_rest_session',
				'permission_callback' => '__return_true',
			)
		);
	}
);

function spf_rest_session( WP_REST_Request $request ) {
	// Only the Foundation's own sites may ask (a browser always sends Origin
	// on these cross-origin calls); this keeps the nonce away from others.
	$origin = (string) $request->get_header( 'origin' );
	if ( '' === $origin || ! spf_is_allowed_origin( $origin ) ) {
		return new WP_Error( 'spf_forbidden', 'Forbidden', array( 'status' => 403 ) );
	}

	$login_url = wp_login_url( spf_portal_url() );

	// The REST API ignores the login cookie unless a nonce is sent, so read
	// the cookie directly here.
	$user_id = (int) wp_validate_auth_cookie( '', 'logged_in' );
	$response = null;
	if ( ! $user_id ) {
		$response = new WP_REST_Response(
			array(
				'code'      => 'spf_signed_out',
				'message'   => __( 'Please sign in.', 'spf-headless' ),
				'login_url' => $login_url,
			),
			401
		);
	} else {
		wp_set_current_user( $user_id );
		$user  = wp_get_current_user();
		$areas = array();
		foreach ( array_keys( spf_portal_areas() ) as $area ) {
			$areas[ $area ] = spf_can( $area );
		}
		if ( ! array_filter( $areas ) ) {
			$response = new WP_REST_Response(
				array(
					'code'       => 'spf_forbidden',
					'message'    => __( "This account doesn't have access to the Operations Portal.", 'spf-headless' ),
					'logout_url' => html_entity_decode( wp_logout_url( spf_portal_url() ) ),
				),
				403
			);
		} else {
			$response = new WP_REST_Response(
				array(
					'user'       => array(
						'id'    => $user->ID,
						'name'  => $user->display_name,
						'login' => $user->user_login,
						'roles' => array_values( $user->roles ),
					),
					'can'        => $areas,
					'nonce'      => wp_create_nonce( 'wp_rest' ),
					'logout_url' => html_entity_decode( wp_logout_url( spf_portal_url() ) ),
					'admin_url'  => admin_url(),
					'api'        => untrailingslashit( rest_url() ),
					// The portal may send saves as a form (see spf_unpack_form_json).
					'transport'  => 'form',
				),
				200
			);
		}
	}
	$response->header( 'Cache-Control', 'no-store, private' );
	return $response;
}

/*
 * The portal's calls are "simple" cross-site requests, so browsers send them
 * without a CORS pre-check (OPTIONS): the nonce travels as ?_wpnonce=, edits
 * as POST (?_method=PUT, PATCH or DELETE where a route needs it), and a save's
 * JSON as one form field, _spf_json. On the shared host, pre-checks failed at
 * random, and the firewall refuses PUT, PATCH, DELETE and text/plain bodies.
 * Here the field becomes the request's body parameters again, so routes see
 * exactly what a JSON body would give them. The nonce is still required.
 */
function spf_unpack_form_json( $result, $server, $request ) {
	if ( ! $request instanceof WP_REST_Request ) {
		return $result;
	}
	$body = $request->get_body_params();
	if ( ! is_array( $body ) || ! isset( $body['_spf_json'] ) || ! is_string( $body['_spf_json'] ) ) {
		return $result;
	}
	$data = json_decode( $body['_spf_json'], true );
	if ( ! is_array( $data ) ) {
		return new WP_Error( 'spf_bad_body', __( 'The request could not be read.', 'spf-headless' ), array( 'status' => 400 ) );
	}
	$request->set_body_params( $data );
	return $result;
}
add_filter( 'rest_pre_dispatch', 'spf_unpack_form_json', 5, 3 );

