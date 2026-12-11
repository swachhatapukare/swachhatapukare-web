<?php
/**
 * Email into the CRM: reads the Foundation's mailbox over IMAP every five
 * minutes. A reply carrying [ENQ-123] in its subject joins that enquiry;
 * any other message from a person starts a new enquiry (kind "email").
 *
 *   define( 'SPF_IMAP_ENABLE', true );
 *
 * Reads the enquiries mailbox (hello@), signing in with SPF_HELLO_MAIL_USER /
 * SPF_HELLO_MAIL_PASS unless SPF_IMAP_USER / SPF_IMAP_PASS are set. SPF_IMAP_HOST defaults to imap.zoho.in, port 993.
 * SPF_IMAP_MODE 'replies' only takes [ENQ-…] replies (for a busy general
 * inbox); the default 'all' also opens enquiries for new emails.
 *
 * The mailbox is never changed: messages are read with BODY.PEEK (they stay
 * unread) and the plugin remembers the last message it has seen. On the
 * first run it starts from "now", so old mail is not imported.
 *
 * Needs no PHP imap extension (it was removed from PHP 8.4).
 */

defined( 'ABSPATH' ) || exit;

const SPF_IMAP_HOOK      = 'spf_mail_intake';
const SPF_IMAP_PER_RUN   = 25;
const SPF_IMAP_MAX_BYTES = 1048576; // read at most 1 MB of each message

function spf_imap_settings(): ?array {
	if ( ! defined( 'SPF_IMAP_ENABLE' ) || ! SPF_IMAP_ENABLE ) {
		return null;
	}
	$hello = spf_mail_account( 'hello' ); // the enquiries mailbox
	$user  = defined( 'SPF_IMAP_USER' ) ? SPF_IMAP_USER : $hello['user'];
	$pass  = defined( 'SPF_IMAP_PASS' ) ? SPF_IMAP_PASS : $hello['pass'];
	if ( ! $user || ! $pass ) {
		return null;
	}
	return array(
		'host'    => defined( 'SPF_IMAP_HOST' ) ? SPF_IMAP_HOST : 'imap.zoho.in',
		'port'    => defined( 'SPF_IMAP_PORT' ) ? (int) SPF_IMAP_PORT : 993,
		'user'    => (string) $user,
		'pass'    => (string) $pass,
		'mailbox' => defined( 'SPF_IMAP_MAILBOX' ) ? (string) SPF_IMAP_MAILBOX : 'INBOX',
		'mode'    => defined( 'SPF_IMAP_MODE' ) && 'replies' === SPF_IMAP_MODE ? 'replies' : 'all',
		'tls'     => ! defined( 'SPF_IMAP_INSECURE_LOCAL' ), // only for local tests against 127.0.0.1
	);
}

/* ============================================================ schedule */

add_filter(
	'cron_schedules',
	static function ( $s ) {
		$s['spf_five_minutes'] = array(
			'interval' => 300,
			'display'  => 'Every five minutes',
		);
		return $s;
	}
);

add_action(
	'init',
	static function () {
		$next = wp_next_scheduled( SPF_IMAP_HOOK );
		if ( spf_imap_settings() && ! $next ) {
			wp_schedule_event( time() + 60, 'spf_five_minutes', SPF_IMAP_HOOK );
		} elseif ( ! spf_imap_settings() && $next ) {
			wp_clear_scheduled_hook( SPF_IMAP_HOOK );
		}
	}
);

add_action( SPF_IMAP_HOOK, 'spf_mail_intake_run' );

/* ========================================================= IMAP client */

final class SPF_Imap {
	/** @var resource|null */
	private $fp;
	private int $tag = 0;

	public function __construct( string $host, int $port, bool $tls ) {
		$ctx = stream_context_create(
			array(
				'ssl' => array(
					'verify_peer'      => true,
					'verify_peer_name' => true,
					'cafile'           => ABSPATH . WPINC . '/certificates/ca-bundle.crt',
					'SNI_enabled'      => true,
				),
			)
		);
		$url = ( $tls ? 'ssl' : 'tcp' ) . '://' . $host . ':' . $port;
		$fp  = @stream_socket_client( $url, $errno, $errstr, 20, STREAM_CLIENT_CONNECT, $ctx ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		if ( ! $fp ) {
			throw new RuntimeException( 'Could not reach the mail server ' . $host . ': ' . $errstr );
		}
		stream_set_timeout( $fp, 30 );
		$this->fp = $fp;
		$hello    = $this->line();
		if ( 0 !== strpos( $hello, '* OK' ) ) {
			throw new RuntimeException( 'The mail server did not greet us.' );
		}
	}

	private function line(): string {
		$l = fgets( $this->fp );
		if ( false === $l ) {
			throw new RuntimeException( 'The mail server closed the connection.' );
		}
		return $l;
	}

	public static function quote( string $s ): string {
		return '"' . str_replace( array( '\\', '"' ), array( '\\\\', '\\"' ), $s ) . '"';
	}

	/**
	 * Run a command. Returns the untagged response lines, with any literal
	 * ({n} then n bytes) joined onto the line that announced it.
	 */
	public function cmd( string $command ): array {
		if ( preg_match( '/[\r\n]/', $command ) ) {
			throw new RuntimeException( 'Bad IMAP command.' );
		}
		$tag = 'S' . ( ++$this->tag );
		fwrite( $this->fp, $tag . ' ' . $command . "\r\n" );
		$out = array();
		$cur = '';
		while ( true ) {
			$l = $this->line();
			if ( preg_match( '/\{(\d+)\}\r\n$/', $l, $m ) ) {
				$cur .= $l;
				$want = (int) $m[1];
				$data = '';
				while ( strlen( $data ) < $want ) {
					$chunk = fread( $this->fp, min( 65536, $want - strlen( $data ) ) );
					if ( false === $chunk || '' === $chunk ) {
						throw new RuntimeException( 'The mail server stopped mid-message.' );
					}
					$data .= $chunk;
				}
				$cur .= $data;
				continue;
			}
			$cur .= $l;
			if ( 0 === strpos( $cur, $tag . ' ' ) ) {
				if ( ! preg_match( '/^' . $tag . ' OK/i', $cur ) ) {
					throw new RuntimeException( trim( preg_replace( '/^' . $tag . ' (NO|BAD)\s*/i', '', $cur ) ) );
				}
				return $out;
			}
			$out[] = $cur;
			$cur   = '';
		}
	}

	public function close(): void {
		if ( $this->fp ) {
			try {
				$this->cmd( 'LOGOUT' );
			} catch ( Throwable $e ) { // phpcs:ignore Generic.CodeAnalysis.EmptyStatement
				// already gone
			}
			fclose( $this->fp );
			$this->fp = null;
		}
	}
}

/* ========================================================== MIME parse */

function spf_mime_header_decode( string $v ): string {
	if ( false !== strpos( $v, '=?' ) && function_exists( 'iconv_mime_decode' ) ) {
		// Mail labelled Latin-1 is nearly always Windows-1252 (curly quotes, dashes).
		$v = preg_replace( '/=\?(iso-8859-1|latin1|us-ascii)\?/i', '=?WINDOWS-1252?', $v );
		$d = @iconv_mime_decode( $v, ICONV_MIME_DECODE_CONTINUE_ON_ERROR, 'UTF-8' ); // phpcs:ignore WordPress.PHP.NoSilencedErrors
		if ( false !== $d ) {
			return $d;
		}
	}
	return $v;
}

function spf_mime_headers( string $block ): array {
	$block = preg_replace( "/\n[ \t]+/", ' ', $block ); // unfold
	$h     = array();
	foreach ( explode( "\n", $block ) as $line ) {
		if ( false === strpos( $line, ':' ) ) {
			continue;
		}
		list( $name, $value ) = explode( ':', $line, 2 );
		$name                 = strtolower( trim( $name ) );
		if ( ! isset( $h[ $name ] ) ) {
			$h[ $name ] = trim( $value );
		}
	}
	return $h;
}

function spf_mime_param( string $header, string $param ): string {
	if ( preg_match( '/;\s*' . preg_quote( $param, '/' ) . '\s*=\s*("([^"]*)"|[^;\s]+)/i', $header, $m ) ) {
		return isset( $m[2] ) && '' !== $m[2] ? $m[2] : trim( $m[1], '"' );
	}
	return '';
}

function spf_mime_to_utf8( string $s, string $charset ): string {
	$charset = strtolower( $charset ? $charset : 'utf-8' );
	if ( in_array( $charset, array( 'utf-8', 'utf8' ), true ) || ( 'us-ascii' === $charset && ! preg_match( '/[\x80-\xff]/', $s ) ) ) {
		return wp_check_invalid_utf8( $s, true );
	}
	if ( in_array( $charset, array( 'iso-8859-1', 'latin1', 'us-ascii' ), true ) ) {
		$charset = 'windows-1252';
	}
	try {
		$out = mb_convert_encoding( $s, 'UTF-8', $charset );
	} catch ( Throwable $e ) {
		$out = $s;
	}
	return wp_check_invalid_utf8( (string) $out, true );
}

/** @return array{plain:string, html:string, attachments:int} */
function spf_mime_body( array $headers, string $body, int $depth = 0 ): array {
	$out   = array(
		'plain'       => '',
		'html'        => '',
		'attachments' => 0,
	);
	$ctype = $headers['content-type'] ?? 'text/plain';
	$type  = strtolower( trim( strtok( $ctype, ';' ) ) );
	$disp  = strtolower( $headers['content-disposition'] ?? '' );

	if ( 0 === strpos( $type, 'multipart/' ) && $depth < 6 ) {
		$boundary = spf_mime_param( $ctype, 'boundary' );
		if ( '' === $boundary ) {
			return $out;
		}
		$parts = explode( '--' . $boundary, $body );
		array_shift( $parts ); // preamble
		foreach ( $parts as $part ) {
			if ( 0 === strpos( $part, '--' ) ) {
				break; // closing boundary
			}
			$part = ltrim( $part, "\n" );
			$cut  = strpos( $part, "\n\n" );
			$ph   = spf_mime_headers( false === $cut ? $part : substr( $part, 0, $cut ) );
			$pb   = false === $cut ? '' : substr( $part, $cut + 2 );
			$sub  = spf_mime_body( $ph, $pb, $depth + 1 );
			$out['plain']        = '' !== $out['plain'] ? $out['plain'] : $sub['plain'];
			$out['html']         = '' !== $out['html'] ? $out['html'] : $sub['html'];
			$out['attachments'] += $sub['attachments'];
		}
		return $out;
	}

	if ( 0 === strpos( $disp, 'attachment' ) || ( 0 !== strpos( $type, 'text/' ) && 0 !== strpos( $type, 'message/' ) ) ) {
		++$out['attachments'];
		return $out;
	}

	$enc = strtolower( trim( $headers['content-transfer-encoding'] ?? '' ) );
	if ( 'base64' === $enc ) {
		$body = (string) base64_decode( preg_replace( '/\s+/', '', $body ) ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions
	} elseif ( 'quoted-printable' === $enc ) {
		$body = quoted_printable_decode( $body );
	}
	$body = spf_mime_to_utf8( $body, spf_mime_param( $ctype, 'charset' ) );
	if ( 'text/html' === $type ) {
		$out['html'] = $body;
	} elseif ( 'text/plain' === $type ) {
		$out['plain'] = $body;
	}
	return $out;
}

function spf_html_to_text( string $html ): string {
	$html = preg_replace( '#<(style|script|head)[^>]*>.*?</\1>#is', '', $html );
	$html = preg_replace( '#<br\s*/?>#i', "\n", $html );
	$html = preg_replace( '#</(p|div|li|tr|h[1-6]|blockquote)>#i', "\n", $html );
	$text = html_entity_decode( wp_strip_all_tags( $html, false ), ENT_QUOTES | ENT_HTML5, 'UTF-8' );
	return preg_replace( "/\n{3,}/", "\n\n", $text );
}

/** Drop the quoted earlier conversation from a reply. */
function spf_strip_quoted( string $text ): string {
	$lines = explode( "\n", str_replace( "\r", '', $text ) );
	$keep  = array();
	$n     = count( $lines );
	for ( $i = 0; $i < $n; $i++ ) {
		$line = $lines[ $i ];
		$two  = trim( $line . ' ' . ( $lines[ $i + 1 ] ?? '' ) );
		if ( preg_match( '/^-{2,}\s*(Original Message|Forwarded message)/i', trim( $line ) )
			|| preg_match( '/^On .{4,200}wrote:$/', trim( $line ) )
			|| preg_match( '/^On .{4,200}wrote:$/', $two )
			|| ( preg_match( '/^From:\s/i', trim( $line ) ) && preg_match( '/^(Sent|Date|To):\s/i', trim( $lines[ $i + 1 ] ?? '' ) ) )
			|| preg_match( '/^_{20,}$/', trim( $line ) ) ) {
			break;
		}
		$keep[] = $line;
	}
	while ( $keep && ( '' === trim( end( $keep ) ) || 0 === strpos( ltrim( end( $keep ) ), '>' ) ) ) {
		array_pop( $keep );
	}
	return trim( implode( "\n", $keep ) );
}

/** @return array{from:string, name:string, subject:string, message_id:string, text:string, skip:string} */
function spf_mail_parse( string $raw ): array {
	$raw  = str_replace( "\r\n", "\n", $raw );
	$cut  = strpos( $raw, "\n\n" );
	$h    = spf_mime_headers( false === $cut ? $raw : substr( $raw, 0, $cut ) );
	$body = spf_mime_body( $h, false === $cut ? '' : substr( $raw, $cut + 2 ) );

	$from = spf_mime_header_decode( $h['reply-to'] ?? $h['from'] ?? '' );
	$addr = preg_match( '/<([^>]+)>/', $from, $m ) ? $m[1] : trim( $from );
	$name = trim( preg_replace( '/<[^>]*>/', '', $from ), " \t\"'" );
	$text = '' !== trim( $body['plain'] ) ? $body['plain'] : spf_html_to_text( $body['html'] );
	$text = spf_strip_quoted( $text );
	if ( $body['attachments'] ) {
		$text .= "\n\n[" . $body['attachments'] . ' attachment' . ( 1 === $body['attachments'] ? '' : 's' ) . ' — see the email in the inbox]';
	}

	$skip   = '';
	$auto   = strtolower( $h['auto-submitted'] ?? 'no' );
	$prec   = strtolower( $h['precedence'] ?? '' );
	$sender = strtolower( sanitize_email( $addr ) );
	if ( isset( $h['x-spf-mail'] ) ) {
		$skip = 'sent by this website';
	} elseif ( 'no' !== $auto || isset( $h['x-autoreply'] ) || isset( $h['x-autorespond'] ) ) {
		$skip = 'automatic reply';
	} elseif ( in_array( $prec, array( 'bulk', 'junk', 'list' ), true ) || isset( $h['list-id'] ) || isset( $h['list-unsubscribe'] ) ) {
		$skip = 'mailing list';
	} elseif ( ! is_email( $sender ) || preg_match( '/^(mailer-daemon|postmaster|no-?reply|do-?not-?reply)@/i', $sender ) ) {
		$skip = 'no person to reply to';
	} elseif ( in_array( $sender, array_map( 'strtolower', array( spf_mail_from( 'shop' ), spf_mail_from( 'hello' ), spf_enquiry_inbox() ) ), true ) ) {
		$skip = 'from our own address';
	}

	return array(
		'from'       => $sender,
		'name'       => $name && $name !== $addr ? $name : strstr( $sender, '@', true ),
		'subject'    => trim( spf_mime_header_decode( $h['subject'] ?? '' ) ),
		'message_id' => trim( $h['message-id'] ?? '' ),
		'text'       => $text,
		'skip'       => $skip,
	);
}

/* ============================================================== intake */

/** File one parsed email. Returns what happened, for the log. */
function spf_mail_file( array $mail, string $mode ): string {
	if ( $mail['skip'] ) {
		return 'skipped (' . $mail['skip'] . ')';
	}
	$body = mb_substr( trim( $mail['text'] ), 0, 10000 );
	$id   = spf_enquiry_id_from_subject( $mail['subject'] );
	$post = $id ? spf_enquiry_get( $id ) : null;

	if ( $post ) {
		$known = strtolower( (string) get_post_meta( $id, '_spf_email', true ) );
		spf_enquiry_add(
			$id,
			array(
				'type'       => 'in',
				'by'         => $mail['name'] . ( $known && $known !== $mail['from'] ? ' <' . $mail['from'] . '>' : '' ),
				'body'       => '' !== $body ? $body : '(empty message)',
				'subject'    => $mail['subject'],
				'channel'    => 'email',
				'message_id' => $mail['message_id'],
			)
		);
		if ( 'new' !== get_post_meta( $id, '_spf_status', true ) ) {
			update_post_meta( $id, '_spf_status', 'open' );
		}
		return 'added to ' . spf_enquiry_ref( $id );
	}
	if ( 'replies' === $mode ) {
		return 'skipped (not a reply to an enquiry)';
	}
	$subject = preg_replace( '/^((re|fwd?|aw):\s*)+/i', '', $mail['subject'] );
	$new     = spf_enquiry_create(
		array(
			'kind'       => 'email',
			'name'       => mb_substr( (string) $mail['name'], 0, 100 ),
			'email'      => $mail['from'],
			'phone'      => '',
			'company'    => '',
			'subject'    => mb_substr( '' !== $subject ? $subject : '(no subject)', 0, 150 ),
			'message'    => '' !== $body ? $body : '(empty message)',
			'channel'    => 'email',
			'message_id' => $mail['message_id'],
		)
	);
	return is_wp_error( $new ) ? 'failed: ' . $new->get_error_message() : 'new ' . spf_enquiry_ref( $new );
}

function spf_mail_intake_run(): array {
	$cfg = spf_imap_settings();
	if ( ! $cfg ) {
		return array( 'ok' => false, 'message' => 'Email intake is off.' );
	}
	if ( get_transient( 'spf_imap_lock' ) ) {
		return array( 'ok' => false, 'message' => 'Already running.' );
	}
	set_transient( 'spf_imap_lock', 1, 4 * MINUTE_IN_SECONDS );

	$state  = get_option( 'spf_imap_state', array() );
	$log    = array();
	$result = array( 'ok' => true );
	$imap   = null;
	try {
		$imap = new SPF_Imap( $cfg['host'], $cfg['port'], $cfg['tls'] );
		$imap->cmd( 'LOGIN ' . SPF_Imap::quote( $cfg['user'] ) . ' ' . SPF_Imap::quote( $cfg['pass'] ) );
		$sel      = implode( '', $imap->cmd( 'EXAMINE ' . SPF_Imap::quote( $cfg['mailbox'] ) ) ); // read-only
		$validity = preg_match( '/UIDVALIDITY (\d+)/i', $sel, $m ) ? $m[1] : '';
		$next     = preg_match( '/UIDNEXT (\d+)/i', $sel, $m ) ? (int) $m[1] : 0;

		if ( empty( $state['validity'] ) || $state['validity'] !== $validity ) {
			// First run (or the mailbox was rebuilt): start from now.
			if ( ! $next ) {
				$found = implode( ' ', $imap->cmd( 'UID SEARCH ALL' ) );
				$uids  = array_map( 'intval', preg_match_all( '/\d+/', preg_replace( '/^\* SEARCH/i', '', trim( $found ) ), $mm ) ? $mm[0] : array() );
				$next  = $uids ? max( $uids ) + 1 : 1;
			}
			$state = array(
				'validity' => $validity,
				'last'     => $next - 1,
			);
			$log[] = 'Started watching the mailbox; earlier mail is left alone.';
		} else {
			$last  = (int) $state['last'];
			$found = implode( ' ', $imap->cmd( 'UID SEARCH UID ' . ( $last + 1 ) . ':*' ) );
			$uids  = preg_match_all( '/\d+/', preg_replace( '/^\* SEARCH/i', '', trim( $found ) ), $mm ) ? array_map( 'intval', $mm[0] ) : array();
			$uids  = array_values( array_filter( $uids, static fn( $u ) => $u > $last ) );
			sort( $uids );
			foreach ( array_slice( $uids, 0, SPF_IMAP_PER_RUN ) as $uid ) {
				$res = $imap->cmd( 'UID FETCH ' . $uid . ' (BODY.PEEK[]<0.' . SPF_IMAP_MAX_BYTES . '>)' );
				$raw = '';
				foreach ( $res as $r ) {
					if ( preg_match( '/\{(\d+)\}\r\n/', $r, $m, PREG_OFFSET_CAPTURE ) ) {
						$raw = substr( $r, $m[0][1] + strlen( $m[0][0] ), (int) $m[1][0] );
						break;
					}
				}
				$what           = '' === $raw ? 'skipped (empty)' : spf_mail_file( spf_mail_parse( $raw ), $cfg['mode'] );
				$log[]          = 'Message ' . $uid . ': ' . $what;
				$state['last']  = $uid;
				update_option( 'spf_imap_state', $state, false );
			}
			if ( ! $uids ) {
				$log[] = 'No new mail.';
			}
		}
	} catch ( Throwable $e ) {
		$result = array(
			'ok'      => false,
			'message' => $e->getMessage(),
		);
		$log[]  = 'Error: ' . $e->getMessage();
	}
	if ( $imap ) {
		$imap->close();
	}
	update_option( 'spf_imap_state', $state, false );
	update_option(
		'spf_imap_last',
		array(
			'at'  => time(),
			'ok'  => $result['ok'],
			'log' => array_slice( $log, -30 ),
		),
		false
	);
	delete_transient( 'spf_imap_lock' );
	return array_merge( $result, array( 'log' => $log ) );
}

/* Staff can check the mailbox now from the portal. */
add_action(
	'rest_api_init',
	static function () {
		register_rest_route(
			'spf/v1',
			'/mail-intake',
			array(
				array(
					'methods'             => 'GET',
					'callback'            => static fn() => array(
						'enabled' => (bool) spf_imap_settings(),
						'smtp'    => spf_smtp_configured( 'hello' ),
						'last'    => get_option( 'spf_imap_last', null ),
					),
					'permission_callback' => spf_rest_can( 'enquiries' ),
				),
				array(
					'methods'             => 'POST',
					'callback'            => static fn() => spf_mail_intake_run(),
					'permission_callback' => spf_rest_can( 'enquiries' ),
				),
			)
		);
	}
);
