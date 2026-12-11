<?php
/**
 * Publishing: when website content changes here, ask GitHub to rebuild the
 * static sites (workflow "Sync content" in swachhatapukare-web). Changes are
 * batched: the request goes out about 90 seconds after the last change, so
 * a burst of edits causes one rebuild. Staff can also publish at once.
 *
 * Needs, in wp-config.php, a fine-grained GitHub token limited to the
 * swachhatapukare-web repository with "Actions: Read and write":
 *   define( 'SPF_GITHUB_TOKEN', '...' );
 */

defined( 'ABSPATH' ) || exit;

const SPF_PUBLISH_HOOK = 'spf_publish_sites';
const SPF_PUBLISH_DELAY = 90;

function spf_github_repo(): string {
	return defined( 'SPF_GITHUB_REPO' ) ? (string) SPF_GITHUB_REPO : 'swachhatapukare/swachhatapukare-web';
}

function spf_publish_configured(): bool {
	return defined( 'SPF_GITHUB_TOKEN' ) && is_string( SPF_GITHUB_TOKEN ) && '' !== SPF_GITHUB_TOKEN;
}

function spf_publish_status(): array {
	$log = get_option( 'spf_publish_log', array() );
	$log = is_array( $log ) ? $log : array();
	$at  = wp_next_scheduled( SPF_PUBLISH_HOOK );
	return array(
		'configured'   => spf_publish_configured(),
		'scheduled_at' => $at ? gmdate( 'c', $at ) : null,
		'last'         => $log,
		'actions_url'  => 'https://github.com/' . spf_github_repo() . '/actions/workflows/sync-content.yml',
	);
}

/** Queue a rebuild (batched). */
function spf_publish_soon(): void {
	delete_transient( 'spf_export_cache' );
	if ( ! wp_next_scheduled( SPF_PUBLISH_HOOK ) ) {
		wp_schedule_single_event( time() + SPF_PUBLISH_DELAY, SPF_PUBLISH_HOOK );
	}
}

/** Ask GitHub to run the sync workflow now. */
function spf_publish_now( string $reason = '' ): array {
	$log = array(
		'at'     => gmdate( 'c' ),
		'reason' => $reason,
		'ok'     => false,
	);
	if ( ! spf_publish_configured() ) {
		$log['error'] = 'SPF_GITHUB_TOKEN is not set in wp-config.php.';
	} else {
		$res = wp_remote_post(
			'https://api.github.com/repos/' . spf_github_repo() . '/actions/workflows/sync-content.yml/dispatches',
			array(
				'timeout' => 15,
				'headers' => array(
					'Authorization'        => 'Bearer ' . SPF_GITHUB_TOKEN,
					'Accept'               => 'application/vnd.github+json',
					'X-GitHub-Api-Version' => '2022-11-28',
					'User-Agent'           => 'spf-headless',
					'Content-Type'         => 'application/json',
				),
				'body'    => wp_json_encode( array( 'ref' => 'main' ) ),
			)
		);
		$code = is_wp_error( $res ) ? 0 : (int) wp_remote_retrieve_response_code( $res );
		if ( 204 === $code ) {
			$log['ok'] = true;
		} else {
			$log['error'] = is_wp_error( $res ) ? $res->get_error_message()
				: sprintf( 'GitHub answered %d: %s', $code, wp_strip_all_tags( (string) wp_remote_retrieve_body( $res ) ) );
		}
	}
	wp_clear_scheduled_hook( SPF_PUBLISH_HOOK );
	update_option( 'spf_publish_log', $log, false );
	return $log;
}

add_action( SPF_PUBLISH_HOOK, static fn() => spf_publish_now( 'changes saved' ) );

/* What counts as a website change. */
add_action( 'spf_content_changed', 'spf_publish_soon' );
foreach ( array( 'woocommerce_new_product', 'woocommerce_update_product', 'woocommerce_delete_product', 'woocommerce_trash_product',
	'woocommerce_product_set_stock_status', 'woocommerce_variation_set_stock_status',
	'woocommerce_save_product_variation', 'created_product_cat', 'edited_product_cat', 'delete_product_cat' ) as $spf_hook ) {
	add_action( $spf_hook, 'spf_publish_soon' );
}
unset( $spf_hook );

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/publish',
			array(
				array(
					'methods'             => 'GET',
					'permission_callback' => static fn() => is_user_logged_in() && ( spf_can( 'content' ) || spf_can( 'inventory' ) ),
					'callback'            => static fn() => spf_publish_status(),
				),
				array(
					'methods'             => 'POST',
					'permission_callback' => static fn() => is_user_logged_in() && ( spf_can( 'content' ) || spf_can( 'inventory' ) ),
					'callback'            => static function () {
						spf_publish_now( 'published by ' . wp_get_current_user()->display_name );
						return spf_publish_status();
					},
				),
			)
		);
	}
);
