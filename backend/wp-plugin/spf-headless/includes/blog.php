<?php
/**
 * Articles ("Field stories & blog") are ordinary WordPress posts.
 *
 * The body is stored as the site writes it: paragraphs separated by a blank
 * line, "### " for a sub-heading and "> " for a quote. Extra details the
 * site shows are post fields: author name and role, read time, featured.
 * The category is the post's first WordPress category.
 */

defined( 'ABSPATH' ) || exit;

function spf_post_meta_fields(): array {
	return array(
		'spf_author'      => 'string',
		'spf_author_role' => 'string',
		'spf_read_time'   => 'string',
		'spf_featured'    => 'boolean',
		'spf_tint'        => 'string',
		'spf_legacy_id'   => 'string',
	);
}

add_action(
	'init',
	static function () {
		foreach ( spf_post_meta_fields() as $key => $type ) {
			register_post_meta(
				'post',
				$key,
				array(
					'type'              => $type,
					'single'            => true,
					'show_in_rest'      => true,
					'default'           => 'boolean' === $type ? false : '',
					'sanitize_callback' => 'boolean' === $type ? 'rest_sanitize_boolean' : 'sanitize_text_field',
					'auth_callback'     => static fn() => current_user_can( 'edit_posts' ),
				)
			);
		}
	}
);

/**
 * One-time import of the articles that are built into the website, so
 * staff can edit them. Posts are matched by slug, so running it twice adds
 * nothing.
 */
function spf_blog_import( array $posts ): array {
	$created = 0;
	$skipped = 0;
	foreach ( $posts as $p ) {
		if ( ! is_array( $p ) || empty( $p['title'] ) ) {
			continue;
		}
		$slug = sanitize_title( $p['slug'] ?? $p['title'] );
		if ( get_page_by_path( $slug, OBJECT, 'post' ) ) {
			$skipped++;
			continue;
		}
		$cat_id = 0;
		if ( ! empty( $p['category'] ) ) {
			$term   = term_exists( $p['category'], 'category' );
			$term   = $term ? $term : wp_insert_term( sanitize_text_field( $p['category'] ), 'category' );
			$cat_id = is_array( $term ) ? (int) $term['term_id'] : 0;
		}
		$paragraphs = array_map( 'sanitize_textarea_field', array_map( 'strval', (array) ( $p['content'] ?? array() ) ) );
		$date       = ! empty( $p['date'] ) ? strtotime( (string) $p['date'] ) : false;
		$id         = wp_insert_post(
			array(
				'post_type'     => 'post',
				'post_status'   => 'publish',
				'post_title'    => sanitize_text_field( $p['title'] ),
				'post_name'     => $slug,
				'post_excerpt'  => sanitize_textarea_field( (string) ( $p['excerpt'] ?? '' ) ),
				'post_content'  => implode( "\n\n", $paragraphs ),
				'post_date'     => $date ? wp_date( 'Y-m-d H:i:s', $date ) : current_time( 'mysql' ),
				'post_category' => $cat_id ? array( $cat_id ) : array(),
				'tags_input'    => array_map( 'sanitize_text_field', (array) ( $p['tags'] ?? array() ) ),
				'meta_input'    => array(
					'spf_author'      => sanitize_text_field( (string) ( $p['author'] ?? '' ) ),
					'spf_author_role' => sanitize_text_field( (string) ( $p['authorRole'] ?? '' ) ),
					'spf_read_time'   => sanitize_text_field( (string) ( $p['readTime'] ?? '' ) ),
					'spf_featured'    => ! empty( $p['featured'] ),
					'spf_tint'        => sanitize_text_field( (string) ( $p['tint'] ?? '' ) ),
					'spf_legacy_id'   => sanitize_text_field( (string) ( $p['id'] ?? '' ) ),
				),
			),
			true
		);
		if ( ! is_wp_error( $id ) ) {
			$created++;
		}
	}
	update_option( 'spf_blog_imported', 1, false );
	return array(
		'created' => $created,
		'skipped' => $skipped,
	);
}

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/blog-import',
			array(
				array(
					'methods'             => 'GET',
					'permission_callback' => spf_rest_can( 'content' ),
					'callback'            => static fn() => array( 'imported' => (bool) get_option( 'spf_blog_imported' ) ),
				),
				array(
					'methods'             => 'POST',
					'permission_callback' => spf_rest_can( 'content' ),
					'callback'            => static function ( WP_REST_Request $request ) {
						$posts = $request->get_json_params()['posts'] ?? array();
						if ( ! is_array( $posts ) || count( $posts ) > 200 ) {
							return new WP_Error( 'spf_invalid', __( 'Invalid articles.', 'spf-headless' ), array( 'status' => 400 ) );
						}
						$result = spf_blog_import( $posts );
						do_action( 'spf_content_changed', 'blog' );
						return $result;
					},
				),
			)
		);
	}
);

/* Republish the sites when an article is published, changed or removed. */
add_action(
	'transition_post_status',
	static function ( $new, $old, $post ) {
		if ( 'post' === $post->post_type && ( 'publish' === $new || 'publish' === $old ) ) {
			do_action( 'spf_content_changed', 'blog' );
		}
	},
	10,
	3
);
add_action(
	'post_updated',
	static function ( $id, $after ) {
		if ( 'post' === $after->post_type && 'publish' === $after->post_status ) {
			do_action( 'spf_content_changed', 'blog' );
		}
	},
	10,
	2
);
