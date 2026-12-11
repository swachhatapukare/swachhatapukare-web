<?php
/**
 * Images: WordPress saves the resized copies of JPEG and PNG uploads as WebP
 * (smaller files, same look) when the server's image library supports it.
 * The Operations Portal already converts photos to WebP before uploading,
 * and the website's publishing step re-encodes every image to WebP at the
 * size each page uses.
 */

defined( 'ABSPATH' ) || exit;

add_filter(
	'image_editor_output_format',
	static function ( $formats ) {
		if ( ! wp_image_editor_supports( array( 'mime_type' => 'image/webp' ) ) ) {
			return $formats;
		}
		$formats['image/jpeg'] = 'image/webp';
		$formats['image/png']  = 'image/webp';
		return $formats;
	}
);

add_filter(
	'wp_editor_set_quality',
	static fn( $quality, $mime ) => 'image/webp' === $mime ? 82 : $quality,
	10,
	2
);
