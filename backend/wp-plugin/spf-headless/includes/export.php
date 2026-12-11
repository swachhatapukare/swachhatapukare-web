<?php
/**
 * GET /spf/v1/export — everything the static sites show, in the shapes the
 * site's JavaScript uses (catalogue, categories, articles, page text,
 * Foundation details, impact counters, gallery). Read by the GitHub
 * "Sync content" workflow, which turns it into assets/content/cms.js and
 * WebP images.
 *
 * Public on purpose: it holds only published website content, the same as
 * the sites themselves. Drafts, private items, orders and customers are
 * never included.
 */

defined( 'ABSPATH' ) || exit;

/** HTML from WordPress → plain text, paragraphs separated by a blank line. */
function spf_plain( string $html ): string {
	$html = preg_replace( '#</p>\s*<p[^>]*>#i', "\n\n", $html );
	$html = preg_replace( '#<br\s*/?>#i', "\n", (string) $html );
	$text = wp_strip_all_tags( (string) $html );
	$text = html_entity_decode( $text, ENT_QUOTES | ENT_HTML5, 'UTF-8' );
	return trim( preg_replace( "/\n{3,}/", "\n\n", $text ) );
}

function spf_export_products(): array {
	$out = array();
	$products = wc_get_products(
		array(
			'status'  => 'publish',
			'limit'   => -1,
			'orderby' => array( 'menu_order' => 'ASC', 'ID' => 'ASC' ),
			'type'    => array( 'simple', 'variable' ),
		)
	);
	foreach ( $products as $p ) {
		if ( ! in_array( $p->get_catalog_visibility(), array( 'visible', 'catalog' ), true ) ) {
			continue;
		}
		$cats = array_values(
			array_filter(
				(array) get_the_terms( $p->get_id(), 'product_cat' ),
				static fn( $t ) => $t instanceof WP_Term && 'uncategorized' !== $t->slug
			)
		);
		$images = array();
		foreach ( array_merge( array( $p->get_image_id() ), $p->get_gallery_image_ids() ) as $img ) {
			$url = $img ? wp_get_attachment_image_url( (int) $img, 'full' ) : '';
			if ( $url ) {
				$images[] = $url;
			}
		}
		$variants = array();
		if ( $p->is_type( 'variable' ) ) {
			foreach ( $p->get_children() as $child_id ) {
				$v = wc_get_product( $child_id );
				if ( ! $v || 'publish' !== $v->get_status() ) {
					continue;
				}
				$variants[] = array(
					'id'           => 'v' . $v->get_id(),
					'name'         => implode( ' / ', array_values( $v->get_variation_attributes( false ) ) ),
					'price'        => (float) $v->get_regular_price(),
					'sku'          => $v->get_sku(),
					'stock_status' => $v->get_stock_status(),
				);
			}
		}
		$price = $p->is_type( 'variable' )
			? ( $variants ? min( array_column( $variants, 'price' ) ) : 0 )
			: (float) $p->get_regular_price();
		$out[] = array(
			'id'                => $p->get_id(),
			'sku'               => $p->get_sku(),
			'slug'              => $p->get_slug(),
			'name'              => $p->get_name(),
			'category'          => $cats ? html_entity_decode( $cats[0]->name ) : '',
			'short_description' => spf_plain( $p->get_short_description() ),
			'description'       => spf_plain( $p->get_description() ),
			'price'             => $price,
			'variants'          => $variants,
			'dimensions'        => (string) $p->get_attribute( 'Dimensions' ),
			'tags'              => array_map( static fn( $t ) => html_entity_decode( $t->name ), (array) ( get_the_terms( $p->get_id(), 'product_tag' ) ?: array() ) ),
			'stock_status'      => $p->get_stock_status(),
			'featured'          => $p->get_featured(),
			'images'            => $images,
		);
	}
	return $out;
}

function spf_export_categories(): array {
	$terms = get_terms(
		array(
			'taxonomy'   => 'product_cat',
			'hide_empty' => false,
			'orderby'    => 'term_order',
		)
	);
	$out = array();
	foreach ( is_array( $terms ) ? $terms : array() as $t ) {
		if ( 'uncategorized' === $t->slug ) {
			continue;
		}
		$out[] = array(
			'name' => html_entity_decode( $t->name ),
			'slug' => $t->slug,
		);
	}
	return $out;
}

function spf_export_posts(): array {
	$out   = array();
	$posts = get_posts(
		array(
			'post_type'      => 'post',
			'post_status'    => 'publish',
			'posts_per_page' => -1,
			'orderby'        => 'date',
			'order'          => 'DESC',
		)
	);
	foreach ( $posts as $post ) {
		$cats       = get_the_category( $post->ID );
		$paragraphs = preg_split( "/\n\s*\n/", str_replace( "\r", '', (string) $post->post_content ) );
		$legacy     = (string) get_post_meta( $post->ID, 'spf_legacy_id', true );
		$image      = get_the_post_thumbnail_url( $post, 'full' );
		$out[]      = array(
			'id'         => '' !== $legacy ? $legacy : 'wp-' . $post->ID,
			'slug'       => $post->post_name,
			'title'      => html_entity_decode( get_the_title( $post ), ENT_QUOTES | ENT_HTML5, 'UTF-8' ),
			'category'   => $cats ? html_entity_decode( $cats[0]->name ) : '',
			'author'     => (string) get_post_meta( $post->ID, 'spf_author', true ),
			'authorRole' => (string) get_post_meta( $post->ID, 'spf_author_role', true ),
			'date'       => get_the_date( 'F j, Y', $post ),
			'readTime'   => (string) get_post_meta( $post->ID, 'spf_read_time', true ),
			'featured'   => (bool) get_post_meta( $post->ID, 'spf_featured', true ),
			'tint'       => (string) get_post_meta( $post->ID, 'spf_tint', true ),
			'excerpt'    => html_entity_decode( (string) $post->post_excerpt, ENT_QUOTES | ENT_HTML5, 'UTF-8' ),
			'content'    => array_values( array_filter( array_map( 'trim', $paragraphs ) ) ),
			'tags'       => array_map( static fn( $t ) => html_entity_decode( $t->name ), (array) ( get_the_tags( $post->ID ) ?: array() ) ),
			'image'      => $image ? $image : '',
		);
	}
	return $out;
}

function spf_export(): array {
	$content = spf_content_get();
	$data    = array(
		'products'   => spf_export_products(),
		'categories' => spf_export_categories(),
		'posts'      => (bool) get_option( 'spf_blog_imported' ) ? spf_export_posts() : null,
		'copy'       => (object) ( $content['copy'] ?? array() ),
		'foundation' => $content['foundation'] ?? null,
		'impact'     => $content['impact'] ?? null,
		'gallery'    => $content['gallery'] ?? null,
	);
	$data['version']      = md5( (string) wp_json_encode( $data ) );
	$data['generated_at'] = gmdate( 'c' );
	return $data;
}

add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/export',
			array(
				'methods'             => 'GET',
				'permission_callback' => '__return_true',
				'callback'            => static function () {
					// Cached for a minute: cheap for the server however often it is asked.
					$data = get_transient( 'spf_export_cache' );
					if ( ! is_array( $data ) ) {
						$data = spf_export();
						set_transient( 'spf_export_cache', $data, MINUTE_IN_SECONDS );
					}
					$response = new WP_REST_Response( $data );
					$response->header( 'Cache-Control', 'no-store' );
					return $response;
				},
			)
		);
	}
);
