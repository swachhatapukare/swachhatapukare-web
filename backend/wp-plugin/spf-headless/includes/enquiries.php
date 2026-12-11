<?php
/**
 * CRM: enquiries from the contact and bulk-order forms and from email.
 *
 * Each enquiry is a private post (spf_enquiry) with a status, an owner and a
 * thread: the customer's messages, staff replies (sent by email) and internal
 * notes. Its reference, ENQ-<id>, goes in every email subject, so a customer's
 * reply lands back on the same enquiry (see mail-intake.php).
 *
 * Public:  POST /spf/v1/enquiries                (the website forms)
 * Staff:   GET  /spf/v1/enquiries                (list, filters, counts)
 *          GET|PATCH|DELETE /spf/v1/enquiries/<id>
 *          POST /spf/v1/enquiries/<id>/reply      (emails the customer)
 *          POST /spf/v1/enquiries/<id>/notes      (internal)
 *          GET  /spf/v1/staff                     (owners to assign)
 */

defined( 'ABSPATH' ) || exit;

const SPF_ENQ_TYPE   = 'spf_enquiry';
const SPF_ENQ_LIMIT  = 8;   // submissions per IP …
const SPF_ENQ_WINDOW = 900; // … per 15 minutes

add_action(
	'init',
	static function () {
		register_post_type(
			SPF_ENQ_TYPE,
			array(
				'label'           => __( 'Enquiries', 'spf-headless' ),
				'public'          => false,
				'show_ui'         => false,
				'show_in_rest'    => false,
				'rewrite'         => false,
				'query_var'       => false,
				'supports'        => array( 'title' ),
				'capability_type' => 'post',
			)
		);
	}
);

function spf_enquiry_statuses(): array {
	return array(
		'new'      => 'New',
		'open'     => 'Open',
		'waiting'  => 'Waiting on customer',
		'resolved' => 'Resolved',
		'spam'     => 'Spam',
	);
}

function spf_enquiry_kinds(): array {
	return array(
		'contact' => 'Contact form',
		'bulk'    => 'Bulk order',
		'email'   => 'Email',
	);
}

function spf_enquiry_ref( int $id ): string {
	return 'ENQ-' . $id;
}

/** ENQ-123 in a subject line → 123, or 0. */
function spf_enquiry_id_from_subject( string $subject ): int {
	return preg_match( '/\[ENQ-(\d{1,10})\]/i', $subject, $m ) ? (int) $m[1] : 0;
}

function spf_enquiry_text( $value, int $max ): string {
	$value = is_scalar( $value ) ? (string) $value : '';
	$value = wp_check_invalid_utf8( $value, true );
	$value = str_replace( array( "\r\n", "\r" ), "\n", $value );
	$value = preg_replace( '/[^\P{C}\n\t]/u', '', $value ); // control characters, but not new lines
	$value = trim( wp_strip_all_tags( $value ) );
	return mb_substr( $value, 0, $max );
}

function spf_enquiry_line( $value, int $max ): string {
	return trim( preg_replace( '/\s+/', ' ', spf_enquiry_text( $value, $max ) ) );
}

function spf_now_iso(): string {
	return gmdate( 'c' );
}

/* ============================================================== storage */

/**
 * @param array $d kind, name, email, phone, company, subject, message,
 *                 details (array), channel (form|email), message_id
 * @return int|WP_Error
 */
function spf_enquiry_create( array $d ) {
	$id = wp_insert_post(
		array(
			'post_type'    => SPF_ENQ_TYPE,
			'post_status'  => 'private',
			'post_title'   => $d['subject'] ? $d['subject'] : 'Enquiry from ' . $d['name'],
			'post_content' => $d['message'],
			'post_excerpt' => strtolower( implode( ' ', array_filter( array( $d['name'], $d['email'], $d['phone'], $d['company'] ?? '' ) ) ) ),
			'post_author'  => 0,
		),
		true
	);
	if ( is_wp_error( $id ) ) {
		return $id;
	}
	$meta = array(
		'_spf_kind'    => $d['kind'],
		'_spf_status'  => 'new',
		'_spf_owner'   => 0,
		'_spf_name'    => $d['name'],
		'_spf_email'   => $d['email'],
		'_spf_phone'   => $d['phone'],
		'_spf_company' => $d['company'] ?? '',
		'_spf_subject' => $d['subject'] ? $d['subject'] : 'Enquiry from ' . $d['name'],
		'_spf_details' => $d['details'] ?? array(),
		'_spf_thread'  => array(),
	);
	foreach ( $meta as $k => $v ) {
		update_post_meta( $id, $k, $v );
	}
	spf_enquiry_add(
		$id,
		array(
			'type'       => 'in',
			'by'         => $d['name'],
			'body'       => $d['message'],
			'subject'    => $d['subject'],
			'channel'    => $d['channel'] ?? 'form',
			'message_id' => $d['message_id'] ?? '',
		),
		false
	);
	return $id;
}

/** Append to the thread. Touches the post so lists sort by last activity. */
function spf_enquiry_add( int $id, array $entry, bool $touch = true ): array {
	$thread   = get_post_meta( $id, '_spf_thread', true );
	$thread   = is_array( $thread ) ? $thread : array();
	$entry    = array_merge(
		array(
			'id' => substr( wp_generate_uuid4(), 0, 8 ),
			'at' => spf_now_iso(),
		),
		array_filter( $entry, static fn( $v ) => '' !== $v && null !== $v )
	);
	$thread[] = $entry;
	update_post_meta( $id, '_spf_thread', $thread );
	if ( $touch ) {
		wp_update_post( array( 'ID' => $id ) );
	}
	return $entry;
}

function spf_enquiry_get( int $id ): ?WP_Post {
	$post = get_post( $id );
	return ( $post && SPF_ENQ_TYPE === $post->post_type && 'trash' !== $post->post_status ) ? $post : null;
}

function spf_enquiry_owner( int $user_id ): ?array {
	$u = $user_id ? get_userdata( $user_id ) : null;
	return $u ? array(
		'id'   => $u->ID,
		'name' => $u->display_name,
	) : null;
}

function spf_enquiry_payload( WP_Post $post, bool $full = false ): array {
	$id     = $post->ID;
	$thread = get_post_meta( $id, '_spf_thread', true );
	$thread = is_array( $thread ) ? $thread : array();
	$last   = null;
	foreach ( array_reverse( $thread ) as $t ) {
		if ( 'in' === ( $t['type'] ?? '' ) ) {
			$last = $t;
			break;
		}
	}
	$subject = (string) get_post_meta( $id, '_spf_subject', true );
	$first   = $thread ? (string) ( $thread[0]['body'] ?? '' ) : '';
	$out     = array(
		'id'        => $id,
		'ref'       => spf_enquiry_ref( $id ),
		'kind'      => (string) get_post_meta( $id, '_spf_kind', true ),
		'status'    => (string) get_post_meta( $id, '_spf_status', true ),
		'subject'   => '' !== $subject ? $subject : wp_specialchars_decode( $post->post_title, ENT_QUOTES ),
		'name'      => (string) get_post_meta( $id, '_spf_name', true ),
		'email'     => (string) get_post_meta( $id, '_spf_email', true ),
		'phone'     => (string) get_post_meta( $id, '_spf_phone', true ),
		'company'   => (string) get_post_meta( $id, '_spf_company', true ),
		'owner'     => spf_enquiry_owner( (int) get_post_meta( $id, '_spf_owner', true ) ),
		'received'  => get_post_time( 'c', true, $post ),
		'updated'   => get_post_modified_time( 'c', true, $post ),
		'summary'   => mb_substr( $last ? (string) $last['body'] : $first, 0, 200 ),
		'message'   => $first,
		'messages'  => count( array_filter( $thread, static fn( $t ) => in_array( $t['type'] ?? '', array( 'in', 'out' ), true ) ) ),
		'last_from' => $thread ? ( end( $thread )['type'] ?? '' ) : '',
	);
	if ( $full ) {
		$details        = get_post_meta( $id, '_spf_details', true );
		$out['details'] = is_array( $details ) ? $details : array();
		$out['thread']  = array_values(
			array_map(
				static function ( $t ) {
					unset( $t['message_id'] );
					return $t;
				},
				$thread
			)
		);
	}
	return $out;
}

/* ============================================================== emails */

function spf_enquiry_portal_link( int $id ): string {
	return add_query_arg( 'enquiry', $id, spf_portal_url() ) . '#enquiries';
}

function spf_enquiry_details_text( array $details ): string {
	$lines = array();
	if ( ! empty( $details['products'] ) ) {
		$lines[] = 'Products:';
		foreach ( $details['products'] as $p ) {
			$lines[] = '  - ' . $p['name'] . ' × ' . $p['qty'];
		}
	}
	if ( ! empty( $details['required_by'] ) ) {
		$lines[] = 'Required by: ' . $details['required_by'];
	}
	if ( ! empty( $details['logo_name'] ) ) {
		$lines[] = 'Logo file chosen: ' . $details['logo_name'] . ' (ask the customer to email it)';
	}
	return implode( "\n", $lines );
}

function spf_enquiry_signature(): string {
	$s = spf_seller();
	return "—\n" . $s['name'] . "\n" . $s['phone'] . ' · ' . spf_mail_from( 'hello' ) . "\nhttps://www.swachhatapukare.com";
}

/** Tell the Foundation's inbox; acknowledge the customer. Failures go on the thread. */
function spf_enquiry_notify( int $id ): void {
	$post = spf_enquiry_get( $id );
	if ( ! $post ) {
		return;
	}
	$e       = spf_enquiry_payload( $post, true );
	$ref     = $e['ref'];
	$kinds   = spf_enquiry_kinds();
	$details = spf_enquiry_details_text( $e['details'] );

	$staff = implode(
		"\n",
		array_filter(
			array(
				$kinds[ $e['kind'] ] ?? 'Enquiry',
				'From: ' . $e['name'] . ' <' . $e['email'] . '>',
				$e['phone'] ? 'Phone: ' . $e['phone'] : '',
				$e['company'] ? 'Organisation: ' . $e['company'] : '',
				'',
				$e['message'],
				$details ? "\n" . $details : '',
				'',
				'Open in the Operations Portal: ' . spf_enquiry_portal_link( $id ),
				'Reply from the portal so the answer is kept with the enquiry.',
			),
			static fn( $l ) => null !== $l
		)
	);
	$sent = spf_send_mail(
		spf_enquiry_inbox(),
		'New ' . strtolower( $kinds[ $e['kind'] ] ?? 'enquiry' ) . ': ' . $e['subject'] . ' [' . $ref . ']',
		$staff,
		array(
			'account'    => 'hello',
			'tag'        => 'enquiry-notice',
			'reply_to'   => $e['email'],
			'reply_name' => $e['name'],
		)
	);
	if ( is_wp_error( $sent ) ) {
		spf_enquiry_add( $id, array( 'type' => 'event', 'body' => 'Notice to the Foundation inbox failed: ' . $sent->get_error_message() ), false );
	}

	if ( 'email' === $e['kind'] ) {
		return; // they wrote to the inbox directly: no automatic reply
	}
	$ack = implode(
		"\n",
		array(
			'Dear ' . $e['name'] . ',',
			'',
			'Thank you for writing to ' . spf_seller()['name'] . '. We have received your ' . ( 'bulk' === $e['kind'] ? 'bulk-order enquiry' : 'message' ) . ' and will get back to you shortly.',
			'',
			'Your reference: ' . $ref . '. To add anything, reply to this email.',
			'',
			'Your message:',
			$e['message'],
			$details ? "\n" . $details : '',
			'',
			spf_enquiry_signature(),
		)
	);
	$sent = spf_send_mail(
		$e['email'],
		'We received your message [' . $ref . ']',
		$ack,
		array(
			'account'  => 'hello',
			'tag'      => 'enquiry-ack',
			'reply_to' => spf_enquiry_inbox(),
		)
	);
	if ( is_wp_error( $sent ) ) {
		spf_enquiry_add( $id, array( 'type' => 'event', 'body' => 'Acknowledgement to the customer failed: ' . $sent->get_error_message() ), false );
	}
}

/* ========================================================= public form */

function spf_enquiry_rate_limited(): bool {
	$ip  = isset( $_SERVER['REMOTE_ADDR'] ) ? sanitize_text_field( wp_unslash( $_SERVER['REMOTE_ADDR'] ) ) : 'unknown';
	$key = 'spf_enq_rl_' . md5( $ip );
	$hit = get_transient( $key );
	if ( ! is_array( $hit ) || $hit['until'] < time() ) {
		$hit = array(
			'n'     => 0,
			'until' => time() + SPF_ENQ_WINDOW,
		);
	}
	++$hit['n'];
	set_transient( $key, $hit, max( 1, $hit['until'] - time() ) );
	return $hit['n'] > SPF_ENQ_LIMIT;
}

function spf_enquiry_submit( WP_REST_Request $req ) {
	if ( ! spf_is_allowed_origin( (string) get_http_origin() ) ) {
		return new WP_Error( 'spf_origin', 'Please use the form on the website.', array( 'status' => 403 ) );
	}
	// Honeypot: a box people never see. Bots that tick it get a quiet "thanks".
	if ( ! empty( $req['botcheck'] ) || ! empty( $req['website'] ) ) {
		return array( 'ok' => true, 'ref' => '' );
	}
	if ( spf_enquiry_rate_limited() ) {
		return new WP_Error( 'spf_rate_limited', 'Too many messages from this connection. Please wait a few minutes or call us.', array( 'status' => 429 ) );
	}

	$kind = 'bulk' === $req['kind'] ? 'bulk' : 'contact';
	$d    = array(
		'kind'    => $kind,
		'name'    => spf_enquiry_line( $req['name'], 100 ),
		'email'   => sanitize_email( (string) $req['email'] ),
		'phone'   => substr( spf_digits( (string) $req['phone'] ), -10 ),
		'company' => spf_enquiry_line( $req['company'], 150 ),
		'subject' => spf_enquiry_line( $req['subject'], 150 ),
		'message' => spf_enquiry_text( $req['message'], 5000 ),
		'channel' => 'form',
		'details' => array(),
	);

	$errors = array();
	if ( mb_strlen( $d['name'] ) < 2 ) {
		$errors['name'] = 'Please enter your name.';
	}
	if ( ! is_email( $d['email'] ) ) {
		$errors['email'] = 'Enter a valid email address.';
	}
	if ( '' !== spf_digits( (string) $req['phone'] ) && ! preg_match( '/^[6-9]\d{9}$/', $d['phone'] ) ) {
		$errors['phone'] = 'Enter a 10-digit Indian mobile number.';
	}

	if ( 'bulk' === $kind ) {
		if ( '' === $d['company'] ) {
			$errors['company'] = 'Enter your company or organisation.';
		}
		$products = array();
		foreach ( array_slice( (array) $req['products'], 0, 60 ) as $p ) {
			$name = spf_enquiry_line( is_array( $p ) ? ( $p['name'] ?? '' ) : '', 150 );
			$qty  = is_array( $p ) ? max( 1, min( 1000000, (int) ( $p['qty'] ?? 1 ) ) ) : 1;
			if ( '' !== $name ) {
				$products[] = array(
					'name' => $name,
					'sku'  => spf_enquiry_line( $p['sku'] ?? '', 60 ),
					'qty'  => $qty,
				);
			}
		}
		if ( ! $products ) {
			$errors['products'] = 'Select at least one product.';
		}
		$required = preg_match( '/^\d{4}-\d{2}-\d{2}$/', (string) $req['required_by'] ) ? (string) $req['required_by'] : '';
		$d['details'] = array_filter(
			array(
				'products'    => $products,
				'required_by' => $required,
				'logo_name'   => spf_enquiry_line( $req['logo_name'], 120 ),
			)
		);
		if ( '' === $d['subject'] ) {
			$d['subject'] = 'Bulk order — ' . $d['company'];
		}
		if ( '' === $d['message'] ) {
			$d['message'] = 'Bulk order request for ' . count( $products ) . ' product' . ( 1 === count( $products ) ? '' : 's' ) . '.';
		}
	} elseif ( mb_strlen( $d['message'] ) < 10 ) {
		$errors['message'] = 'Please write at least a line or two.';
	}

	if ( $errors ) {
		return new WP_Error( 'spf_invalid', reset( $errors ), array( 'status' => 400, 'fields' => $errors ) );
	}

	// The same message twice (a double click, a retry): one enquiry.
	$dupe_key = 'spf_enq_dup_' . md5( strtolower( $d['email'] ) . '|' . $d['message'] );
	$dupe     = (int) get_transient( $dupe_key );
	if ( $dupe && spf_enquiry_get( $dupe ) ) {
		return array( 'ok' => true, 'ref' => spf_enquiry_ref( $dupe ) );
	}

	$id = spf_enquiry_create( $d );
	if ( is_wp_error( $id ) ) {
		return new WP_Error( 'spf_save_failed', 'Your message could not be saved. Please try again or call us.', array( 'status' => 500 ) );
	}
	set_transient( $dupe_key, $id, 10 * MINUTE_IN_SECONDS );
	spf_enquiry_notify( $id );

	return array( 'ok' => true, 'ref' => spf_enquiry_ref( $id ) );
}

/* =============================================================== staff */

function spf_enquiry_counts(): array {
	global $wpdb;
	$rows   = $wpdb->get_results(
		$wpdb->prepare(
			"SELECT m.meta_value AS status, COUNT(*) AS n FROM {$wpdb->posts} p
			 JOIN {$wpdb->postmeta} m ON m.post_id = p.ID AND m.meta_key = '_spf_status'
			 WHERE p.post_type = %s AND p.post_status = 'private' GROUP BY m.meta_value",
			SPF_ENQ_TYPE
		)
	);
	$counts = array_fill_keys( array_keys( spf_enquiry_statuses() ), 0 );
	foreach ( $rows as $r ) {
		if ( isset( $counts[ $r->status ] ) ) {
			$counts[ $r->status ] = (int) $r->n;
		}
	}
	$counts['active'] = $counts['new'] + $counts['open'] + $counts['waiting'];
	$counts['all']    = array_sum( array_intersect_key( $counts, spf_enquiry_statuses() ) ) - $counts['spam'];
	return $counts;
}

function spf_enquiry_list( WP_REST_Request $req ) {
	$status = (string) ( $req['status'] ?? 'all' );
	$valid  = array_keys( spf_enquiry_statuses() );
	if ( 'active' === $status ) {
		$wanted = array( 'new', 'open', 'waiting' );
	} elseif ( in_array( $status, $valid, true ) ) {
		$wanted = array( $status );
	} else {
		$wanted = array_diff( $valid, array( 'spam' ) );
	}
	$meta = array(
		array(
			'key'     => '_spf_status',
			'value'   => array_values( $wanted ),
			'compare' => 'IN',
		),
	);
	if ( isset( spf_enquiry_kinds()[ (string) $req['kind'] ] ) ) {
		$meta[] = array(
			'key'   => '_spf_kind',
			'value' => (string) $req['kind'],
		);
	}
	if ( 'me' === $req['owner'] ) {
		$meta[] = array(
			'key'   => '_spf_owner',
			'value' => get_current_user_id(),
		);
	}
	$args   = array(
		'post_type'      => SPF_ENQ_TYPE,
		'post_status'    => 'private',
		'posts_per_page' => min( 100, max( 1, (int) ( $req['per_page'] ?? 50 ) ) ),
		'paged'          => max( 1, (int) ( $req['page'] ?? 1 ) ),
		'orderby'        => 'modified',
		'order'          => 'DESC',
		'meta_query'     => $meta, // phpcs:ignore WordPress.DB.SlowDBQuery
	);
	$search = spf_enquiry_line( $req['search'], 100 );
	if ( '' !== $search ) {
		if ( preg_match( '/^ENQ-?(\d+)$/i', $search, $m ) ) {
			$args['p'] = (int) $m[1];
		} else {
			$args['s'] = $search;
		}
	}
	$q = new WP_Query( $args );
	return array(
		'items'  => array_map( static fn( $p ) => spf_enquiry_payload( $p ), $q->posts ),
		'total'  => (int) $q->found_posts,
		'pages'  => (int) $q->max_num_pages,
		'counts' => spf_enquiry_counts(),
	);
}

function spf_enquiry_or_404( WP_REST_Request $req ) {
	$post = spf_enquiry_get( (int) $req['id'] );
	return $post ? $post : new WP_Error( 'spf_not_found', 'That enquiry was not found.', array( 'status' => 404 ) );
}

function spf_enquiry_staff_name(): string {
	$u = wp_get_current_user();
	return $u && $u->exists() ? $u->display_name : 'Staff';
}

function spf_enquiry_update( WP_REST_Request $req ) {
	$post = spf_enquiry_or_404( $req );
	if ( is_wp_error( $post ) ) {
		return $post;
	}
	$id       = $post->ID;
	$statuses = spf_enquiry_statuses();
	$by       = spf_enquiry_staff_name();

	if ( null !== $req['status'] ) {
		$status = (string) $req['status'];
		if ( ! isset( $statuses[ $status ] ) ) {
			return new WP_Error( 'spf_invalid', 'Unknown status.', array( 'status' => 400 ) );
		}
		if ( get_post_meta( $id, '_spf_status', true ) !== $status ) {
			update_post_meta( $id, '_spf_status', $status );
			spf_enquiry_add( $id, array( 'type' => 'event', 'by' => $by, 'body' => 'Status set to ' . $statuses[ $status ] . '.' ) );
		}
	}
	if ( null !== $req['owner'] ) {
		$owner = (int) $req['owner'];
		$user  = $owner ? get_userdata( $owner ) : null;
		if ( $owner && ! ( $user && ( user_can( $user, 'edit_shop_orders' ) || user_can( $user, 'edit_others_posts' ) ) ) ) {
			return new WP_Error( 'spf_invalid', 'That person cannot handle enquiries.', array( 'status' => 400 ) );
		}
		if ( (int) get_post_meta( $id, '_spf_owner', true ) !== $owner ) {
			update_post_meta( $id, '_spf_owner', $owner );
			$o = spf_enquiry_owner( $owner );
			spf_enquiry_add( $id, array( 'type' => 'event', 'by' => $by, 'body' => $o ? 'Assigned to ' . $o['name'] . '.' : 'Unassigned.' ) );
		}
	}
	return spf_enquiry_payload( get_post( $id ), true );
}

function spf_enquiry_note( WP_REST_Request $req ) {
	$post = spf_enquiry_or_404( $req );
	if ( is_wp_error( $post ) ) {
		return $post;
	}
	$body = spf_enquiry_text( $req['body'], 5000 );
	if ( '' === $body ) {
		return new WP_Error( 'spf_invalid', 'Write a note first.', array( 'status' => 400 ) );
	}
	spf_enquiry_add( $post->ID, array( 'type' => 'note', 'by' => spf_enquiry_staff_name(), 'body' => $body ) );
	return spf_enquiry_payload( get_post( $post->ID ), true );
}

function spf_enquiry_reply( WP_REST_Request $req ) {
	$post = spf_enquiry_or_404( $req );
	if ( is_wp_error( $post ) ) {
		return $post;
	}
	$body = spf_enquiry_text( $req['body'], 10000 );
	if ( '' === $body ) {
		return new WP_Error( 'spf_invalid', 'Write a reply first.', array( 'status' => 400 ) );
	}
	$id    = $post->ID;
	$email = (string) get_post_meta( $id, '_spf_email', true );
	if ( ! is_email( $email ) ) {
		return new WP_Error( 'spf_invalid', 'This enquiry has no valid email address.', array( 'status' => 400 ) );
	}
	$subject = preg_replace( '/^(re:\s*)+/i', '', spf_enquiry_payload( $post )['subject'] );
	$by      = spf_enquiry_staff_name();
	$text    = $body . "\n\n" . spf_enquiry_signature() . "\n\nReference " . spf_enquiry_ref( $id ) . ' — reply to this email to continue.';
	$sent    = spf_send_mail(
		$email,
		'Re: ' . $subject . ' [' . spf_enquiry_ref( $id ) . ']',
		$text,
		array(
			'account'  => 'hello',
			'tag'      => 'enquiry-reply',
			'personal' => true,
			'reply_to' => spf_enquiry_inbox(),
		)
	);
	if ( is_wp_error( $sent ) ) {
		return new WP_Error( 'spf_mail_failed', 'The reply was not sent: ' . $sent->get_error_message(), array( 'status' => 502 ) );
	}
	spf_enquiry_add( $id, array( 'type' => 'out', 'by' => $by, 'body' => $body, 'channel' => 'email' ) );

	$status = (string) ( $req['status'] ?? 'waiting' );
	if ( isset( spf_enquiry_statuses()[ $status ] ) ) {
		update_post_meta( $id, '_spf_status', $status );
	}
	if ( ! (int) get_post_meta( $id, '_spf_owner', true ) ) {
		update_post_meta( $id, '_spf_owner', get_current_user_id() );
	}
	return spf_enquiry_payload( get_post( $id ), true );
}

function spf_enquiry_delete( WP_REST_Request $req ) {
	$post = spf_enquiry_or_404( $req );
	if ( is_wp_error( $post ) ) {
		return $post;
	}
	wp_trash_post( $post->ID );
	return array( 'deleted' => true );
}

function spf_enquiry_staff() {
	$users = get_users(
		array(
			'role__in' => array( 'administrator', 'shop_manager', 'editor' ),
			'fields'   => array( 'ID', 'display_name' ),
			'orderby'  => 'display_name',
		)
	);
	return array_map(
		static fn( $u ) => array(
			'id'   => (int) $u->ID,
			'name' => $u->display_name,
		),
		$users
	);
}

add_action(
	'rest_api_init',
	static function () {
		$staff = spf_rest_can( 'enquiries' );
		$id    = '/enquiries/(?P<id>\d+)';

		register_rest_route(
			'spf/v1',
			'/enquiries',
			array(
				array(
					'methods'             => 'POST',
					'callback'            => 'spf_enquiry_submit',
					'permission_callback' => '__return_true',
				),
				array(
					'methods'             => 'GET',
					'callback'            => 'spf_enquiry_list',
					'permission_callback' => $staff,
				),
			)
		);
		register_rest_route(
			'spf/v1',
			$id,
			array(
				array(
					'methods'             => 'GET',
					'callback'            => static function ( WP_REST_Request $req ) {
						$post = spf_enquiry_or_404( $req );
						return is_wp_error( $post ) ? $post : spf_enquiry_payload( $post, true );
					},
					'permission_callback' => $staff,
				),
				array(
					'methods'             => 'PATCH,PUT,POST',
					'callback'            => 'spf_enquiry_update',
					'permission_callback' => $staff,
				),
				array(
					'methods'             => 'DELETE',
					'callback'            => 'spf_enquiry_delete',
					'permission_callback' => $staff,
				),
			)
		);
		register_rest_route(
			'spf/v1',
			$id . '/reply',
			array(
				'methods'             => 'POST',
				'callback'            => 'spf_enquiry_reply',
				'permission_callback' => $staff,
			)
		);
		register_rest_route(
			'spf/v1',
			$id . '/notes',
			array(
				'methods'             => 'POST',
				'callback'            => 'spf_enquiry_note',
				'permission_callback' => $staff,
			)
		);
		register_rest_route(
			'spf/v1',
			'/staff',
			array(
				'methods'             => 'GET',
				'callback'            => 'spf_enquiry_staff',
				'permission_callback' => $staff,
			)
		);
	}
);
