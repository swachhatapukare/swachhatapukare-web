<?php
/**
 * Website content store, edited from the Operations Portal's CMS tab.
 *
 * Sections:
 *   copy/<page>  page text (heading, lead, sections, call to action)
 *   foundation   address, GSTIN, phones, email, hours
 *   impact       homepage impact counters
 *   gallery      the Living Gallery photo list
 * Articles are ordinary WordPress posts (see blog.php).
 *
 * Every save keeps the previous version (last 30 per section) so a change
 * can be undone, and asks for the sites to be republished (publish.php).
 */

defined( 'ABSPATH' ) || exit;

const SPF_CONTENT_OPTION = 'spf_content';
const SPF_CONTENT_HISTORY_OPTION = 'spf_content_history';
const SPF_CONTENT_MAX_BYTES = 262144; // one section, as JSON

function spf_content_get(): array {
	$c = get_option( SPF_CONTENT_OPTION, array() );
	return is_array( $c ) ? $c : array();
}

/** Valid section names: copy/<page key>, foundation, impact, gallery. */
function spf_content_section_valid( string $section ): bool {
	return in_array( $section, array( 'foundation', 'impact', 'gallery' ), true )
		|| (bool) preg_match( '#^copy/[a-z0-9-]{1,60}$#', $section );
}

/**
 * Clean a value from the portal: text stays plain text (no HTML), links
 * and image addresses must be http(s) or site-relative.
 */
function spf_content_clean( $value, string $key = '' ) {
	if ( is_array( $value ) ) {
		$out = array();
		foreach ( $value as $k => $v ) {
			$k = is_int( $k ) ? $k : preg_replace( '/[^A-Za-z0-9_-]/', '', (string) $k );
			if ( '' === $k ) {
				continue;
			}
			$out[ $k ] = spf_content_clean( $v, is_int( $k ) ? $key : $k );
		}
		return $out;
	}
	if ( is_bool( $value ) || is_int( $value ) || is_float( $value ) || null === $value ) {
		return $value;
	}
	$value = (string) $value;
	if ( in_array( $key, array( 'href', 'src', 'image', 'url' ), true ) ) {
		$value = trim( $value );
		if ( '' === $value ) {
			return '';
		}
		if ( preg_match( '#^(assets/|[a-z0-9-]+\.html|/|\#)#i', $value ) && ! str_contains( $value, '..' ) ) {
			return sanitize_text_field( $value );
		}
		return esc_url_raw( $value, array( 'http', 'https', 'mailto', 'tel' ) );
	}
	return sanitize_textarea_field( $value );
}

function spf_content_get_section( string $section ) {
	$c = spf_content_get();
	if ( str_starts_with( $section, 'copy/' ) ) {
		return $c['copy'][ substr( $section, 5 ) ] ?? null;
	}
	return $c[ $section ] ?? null;
}

/** Save a section ($data null = back to the site's built-in default). */
function spf_content_put( string $section, $data ): void {
	$c    = spf_content_get();
	$prev = spf_content_get_section( $section );

	if ( str_starts_with( $section, 'copy/' ) ) {
		$page = substr( $section, 5 );
		if ( null === $data ) {
			unset( $c['copy'][ $page ] );
		} else {
			$c['copy'][ $page ] = $data;
		}
	} elseif ( null === $data ) {
		unset( $c[ $section ] );
	} else {
		$c[ $section ] = $data;
	}

	$history = get_option( SPF_CONTENT_HISTORY_OPTION, array() );
	$history = is_array( $history ) ? $history : array();
	$history[] = array(
		'id'      => wp_generate_uuid4(),
		'section' => $section,
		'at'      => gmdate( 'c' ),
		'user'    => wp_get_current_user()->display_name,
		'before'  => $prev,
	);
	// Keep the last 30 versions of each section.
	$counts = array();
	for ( $i = count( $history ) - 1; $i >= 0; $i-- ) {
		$s            = $history[ $i ]['section'];
		$counts[ $s ] = ( $counts[ $s ] ?? 0 ) + 1;
		if ( $counts[ $s ] > 30 ) {
			unset( $history[ $i ] );
		}
	}

	update_option( SPF_CONTENT_OPTION, $c, false );
	update_option( SPF_CONTENT_HISTORY_OPTION, array_values( $history ), false );
	if ( 'foundation' === $section ) {
		spf_seller_from_foundation( is_array( $data ) ? $data : array() );
	}
	do_action( 'spf_content_changed', $section );
}

/** Keep invoice seller details in step with the Foundation details. */
function spf_seller_from_foundation( array $f ): void {
	$seller = array();
	if ( ! empty( $f['name'] ) ) {
		$seller['name'] = $f['name'];
	}
	if ( ! empty( $f['addressLines'] ) && is_array( $f['addressLines'] ) ) {
		$seller['address'] = array_values( array_filter( $f['addressLines'] ) );
	}
	if ( ! empty( $f['gst'] ) ) {
		$seller['gstin'] = strtoupper( preg_replace( '/[^A-Za-z0-9]/', '', $f['gst'] ) );
	}
	// Not the email: the Foundation's contact address is hello@, invoices give shop@.
	if ( ! empty( $f['phone'] ) ) {
		$seller['phone'] = $f['phone'];
	}
	update_option( 'spf_seller', $seller, false );
}

add_action(
	'rest_api_init',
	static function () {
		$section_arg = array(
			'section' => array(
				'type'              => 'string',
				'required'          => true,
				'validate_callback' => static fn( $s ) => spf_content_section_valid( (string) $s ),
			),
		);

		register_rest_route(
			'spf/v1',
			'/content',
			array(
				'methods'             => 'GET',
				'permission_callback' => spf_rest_can( 'content' ),
				'callback'            => static fn() => rest_ensure_response(
					array(
						'content' => (object) spf_content_get(),
						'publish' => spf_publish_status(),
					)
				),
			)
		);

		register_rest_route(
			'spf/v1',
			'/content/(?P<section>copy/[a-z0-9-]+|foundation|impact|gallery)',
			array(
				array(
					'methods'             => 'PUT',
					'permission_callback' => spf_rest_can( 'content' ),
					'args'                => $section_arg,
					'callback'            => static function ( WP_REST_Request $request ) {
						$section = (string) $request['section'];
						$data    = $request->get_json_params();
						$data    = is_array( $data ) && array_key_exists( 'data', $data ) ? $data['data'] : null;
						if ( null !== $data && ! is_array( $data ) ) {
							return new WP_Error( 'spf_invalid', __( 'Invalid content.', 'spf-headless' ), array( 'status' => 400 ) );
						}
						if ( null !== $data && strlen( (string) wp_json_encode( $data ) ) > SPF_CONTENT_MAX_BYTES ) {
							return new WP_Error( 'spf_too_large', __( 'This content is too large to save.', 'spf-headless' ), array( 'status' => 413 ) );
						}
						spf_content_put( $section, null === $data ? null : spf_content_clean( $data ) );
						return array(
							'section' => $section,
							'data'    => spf_content_get_section( $section ),
							'publish' => spf_publish_status(),
						);
					},
				),
			)
		);

		register_rest_route(
			'spf/v1',
			'/content-history',
			array(
				'methods'             => 'GET',
				'permission_callback' => spf_rest_can( 'content' ),
				'args'                => array( 'section' => array( 'type' => 'string' ) ),
				'callback'            => static function ( WP_REST_Request $request ) {
					$section = (string) $request->get_param( 'section' );
					$history = (array) get_option( SPF_CONTENT_HISTORY_OPTION, array() );
					$history = array_values(
						array_filter( $history, static fn( $h ) => '' === $section || $h['section'] === $section )
					);
					return array_reverse(
						array_map(
							static fn( $h ) => array(
								'id'      => $h['id'],
								'section' => $h['section'],
								'at'      => $h['at'],
								'user'    => $h['user'],
							),
							$history
						)
					);
				},
			)
		);

		register_rest_route(
			'spf/v1',
			'/content-history/(?P<id>[0-9a-f-]{36})/restore',
			array(
				'methods'             => 'POST',
				'permission_callback' => spf_rest_can( 'content' ),
				'callback'            => static function ( WP_REST_Request $request ) {
					foreach ( (array) get_option( SPF_CONTENT_HISTORY_OPTION, array() ) as $h ) {
						if ( $h['id'] === $request['id'] ) {
							spf_content_put( $h['section'], $h['before'] );
							return array(
								'section' => $h['section'],
								'data'    => spf_content_get_section( $h['section'] ),
							);
						}
					}
					return new WP_Error( 'spf_not_found', __( 'That version no longer exists.', 'spf-headless' ), array( 'status' => 404 ) );
				},
			)
		);
	}
);
