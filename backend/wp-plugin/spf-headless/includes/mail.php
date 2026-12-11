<?php
/**
 * Outgoing email through the Foundation's Zoho mailbox (SMTP).
 *
 * Every email WordPress sends goes through here once these are in
 * wp-config.php: order emails, invoice links, CRM replies.
 *
 *   define( 'SPF_SMTP_USER', 'hello@swachhatapukare.com' );
 *   define( 'SPF_SMTP_PASS', '…Zoho app password…' );
 *
 * Optional: SPF_SMTP_HOST (default smtp.zoho.in), SPF_SMTP_PORT (465),
 * SPF_SMTP_SECURE ('ssl' on 465, else 'tls'),
 * SPF_SMTP_FROM (default the user), SPF_SMTP_FROM_NAME, SPF_ENQUIRY_TO
 * (where new enquiries are announced; default the seller email).
 *
 * Without them WordPress uses the server's PHP mail(), which often lands in
 * spam: the status page flags it.
 */

defined( 'ABSPATH' ) || exit;

function spf_smtp_configured(): bool {
	return defined( 'SPF_SMTP_USER' ) && defined( 'SPF_SMTP_PASS' ) && SPF_SMTP_USER && SPF_SMTP_PASS;
}

function spf_mail_from(): string {
	if ( defined( 'SPF_SMTP_FROM' ) && is_email( SPF_SMTP_FROM ) ) {
		return SPF_SMTP_FROM;
	}
	if ( spf_smtp_configured() && is_email( SPF_SMTP_USER ) ) {
		return SPF_SMTP_USER;
	}
	return (string) spf_seller()['email'];
}

function spf_mail_from_name(): string {
	return defined( 'SPF_SMTP_FROM_NAME' ) ? (string) SPF_SMTP_FROM_NAME : (string) spf_seller()['name'];
}

/** The inbox that hears about new enquiries. */
function spf_enquiry_inbox(): string {
	if ( defined( 'SPF_ENQUIRY_TO' ) && is_email( SPF_ENQUIRY_TO ) ) {
		return SPF_ENQUIRY_TO;
	}
	return spf_mail_from();
}

add_action(
	'phpmailer_init',
	static function ( $mailer ) {
		if ( ! spf_smtp_configured() ) {
			return;
		}
		$port = defined( 'SPF_SMTP_PORT' ) ? (int) SPF_SMTP_PORT : 465;
		$mailer->isSMTP();
		$mailer->Host       = defined( 'SPF_SMTP_HOST' ) ? SPF_SMTP_HOST : 'smtp.zoho.in';
		$mailer->Port       = $port;
		$mailer->SMTPAuth   = true;
		$mailer->SMTPSecure = defined( 'SPF_SMTP_SECURE' ) ? (string) SPF_SMTP_SECURE : ( 465 === $port ? 'ssl' : 'tls' );
		$mailer->SMTPAutoTLS = '' !== $mailer->SMTPSecure;
		$mailer->Username   = SPF_SMTP_USER;
		$mailer->Password   = SPF_SMTP_PASS;
		$mailer->Timeout    = 20;
		// Zoho only relays mail from the signed-in mailbox (or its aliases).
		$mailer->setFrom( spf_mail_from(), spf_mail_from_name(), false );
		$mailer->Sender = spf_mail_from();
	}
);

add_filter( 'wp_mail_from', static fn( $from ) => spf_smtp_configured() ? spf_mail_from() : $from );
add_filter( 'wp_mail_from_name', static fn( $name ) => spf_smtp_configured() ? spf_mail_from_name() : $name );

/**
 * Send a plain-text email. Every message the plugin sends carries
 * X-SPF-Mail, so the inbox reader never takes it for a new enquiry.
 *
 * @return true|WP_Error
 */
function spf_send_mail( string $to, string $subject, string $body, array $args = array() ) {
	$headers = array(
		'Content-Type: text/plain; charset=UTF-8',
		'X-SPF-Mail: ' . ( $args['tag'] ?? 'notice' ),
		'Auto-Submitted: ' . ( empty( $args['personal'] ) ? 'auto-generated' : 'no' ),
	);
	if ( ! empty( $args['reply_to'] ) && is_email( $args['reply_to'] ) ) {
		// wp_mail() adds the quotes itself; a comma would split the address.
		$name      = isset( $args['reply_name'] ) ? trim( str_replace( array( "\r", "\n", '"', ',', '<', '>' ), ' ', $args['reply_name'] ) ) : '';
		$headers[] = 'Reply-To: ' . ( $name ? $name . ' <' . $args['reply_to'] . '>' : $args['reply_to'] );
	}
	foreach ( (array) ( $args['headers'] ?? array() ) as $h ) {
		$headers[] = str_replace( array( "\r", "\n" ), '', $h );
	}

	$error  = null;
	$listen = static function ( $e ) use ( &$error ) {
		$error = $e;
	};
	add_action( 'wp_mail_failed', $listen );
	$ok = wp_mail( $to, str_replace( array( "\r", "\n" ), ' ', $subject ), $body, $headers );
	remove_action( 'wp_mail_failed', $listen );

	if ( $ok ) {
		return true;
	}
	$message = $error instanceof WP_Error ? $error->get_error_message() : 'The email could not be sent.';
	return new WP_Error( 'spf_mail_failed', $message, array( 'status' => 502 ) );
}
