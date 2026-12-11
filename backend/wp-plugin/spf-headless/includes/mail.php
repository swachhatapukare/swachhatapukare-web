<?php
/**
 * Outgoing email through the Foundation's two Zoho mailboxes (SMTP).
 *
 *   shop@  — everything about the shop: order emails, invoices, and any
 *            other email WordPress or WooCommerce sends.
 *   hello@ — enquiries only: notices to the team, acknowledgements and the
 *            CRM's replies. The CRM also reads this inbox (mail-intake.php).
 *
 * In wp-config.php, one Zoho app password per mailbox:
 *
 *   define( 'SPF_SHOP_MAIL_USER', 'shop@swachhatapukare.com' );
 *   define( 'SPF_SHOP_MAIL_PASS', '…' );
 *   define( 'SPF_HELLO_MAIL_USER', 'hello@swachhatapukare.com' );
 *   define( 'SPF_HELLO_MAIL_PASS', '…' );
 *
 * Optional: SPF_SMTP_HOST (default smtp.zoho.in), SPF_SMTP_PORT (465),
 * SPF_SMTP_SECURE ('ssl' on 465, else 'tls'), SPF_SHOP_MAIL_FROM /
 * SPF_HELLO_MAIL_FROM (an alias of that mailbox), SPF_ENQUIRY_TO (where
 * new enquiries are announced; default hello@).
 *
 * A mailbox without its password still sends from its address, through the
 * server's PHP mail(), which often lands in spam: the status page flags it.
 */

defined( 'ABSPATH' ) || exit;

function spf_mail_accounts(): array {
	return array(
		'shop'  => array(
			'label'   => 'Shop',
			'default' => 'shop@swachhatapukare.com',
			'prefix'  => 'SPF_SHOP_MAIL_',
		),
		'hello' => array(
			'label'   => 'Enquiries',
			'default' => 'hello@swachhatapukare.com',
			'prefix'  => 'SPF_HELLO_MAIL_',
		),
	);
}

function spf_mail_account( string $account ): array {
	$accounts = spf_mail_accounts();
	$a        = $accounts[ $account ] ?? $accounts['shop'];
	$c        = static fn( string $k ) => defined( $a['prefix'] . $k ) ? (string) constant( $a['prefix'] . $k ) : '';
	$user     = $c( 'USER' );
	$from     = $c( 'FROM' );
	return array(
		'user' => $user,
		'pass' => $c( 'PASS' ),
		'from' => is_email( $from ) ? $from : ( is_email( $user ) ? $user : $a['default'] ),
	);
}

function spf_smtp_configured( string $account = 'shop' ): bool {
	$a = spf_mail_account( $account );
	return '' !== $a['user'] && '' !== $a['pass'];
}

function spf_mail_from( string $account = 'shop' ): string {
	return spf_mail_account( $account )['from'];
}

function spf_mail_from_name(): string {
	return defined( 'SPF_SMTP_FROM_NAME' ) ? (string) SPF_SMTP_FROM_NAME : (string) spf_seller()['name'];
}

/** The inbox that hears about new enquiries. */
function spf_enquiry_inbox(): string {
	if ( defined( 'SPF_ENQUIRY_TO' ) && is_email( SPF_ENQUIRY_TO ) ) {
		return SPF_ENQUIRY_TO;
	}
	return spf_mail_from( 'hello' );
}

/** Which mailbox the email being sent right now goes through. */
function spf_mail_current( ?string $set = null ): string {
	static $current = 'shop';
	if ( null !== $set ) {
		$current = $set;
	}
	return $current;
}

add_action(
	'phpmailer_init',
	static function ( $mailer ) {
		$account = spf_mail_current();
		$a       = spf_mail_account( $account );
		// Zoho only relays mail from the signed-in mailbox (or its aliases).
		$mailer->setFrom( $a['from'], spf_mail_from_name(), false );
		$mailer->Sender = $a['from'];
		if ( ! spf_smtp_configured( $account ) ) {
			return;
		}
		$port = defined( 'SPF_SMTP_PORT' ) ? (int) SPF_SMTP_PORT : 465;
		$mailer->isSMTP();
		$mailer->Host        = defined( 'SPF_SMTP_HOST' ) ? SPF_SMTP_HOST : 'smtp.zoho.in';
		$mailer->Port        = $port;
		$mailer->SMTPAuth    = true;
		$mailer->SMTPSecure  = defined( 'SPF_SMTP_SECURE' ) ? (string) SPF_SMTP_SECURE : ( 465 === $port ? 'ssl' : 'tls' );
		$mailer->SMTPAutoTLS = '' !== $mailer->SMTPSecure;
		$mailer->Username    = $a['user'];
		$mailer->Password    = $a['pass'];
		$mailer->Timeout     = 20;
	},
	99
);

add_filter( 'wp_mail_from', static fn() => spf_mail_from( spf_mail_current() ), 99 );
add_filter( 'wp_mail_from_name', static fn() => spf_mail_from_name(), 99 );

/**
 * Send a plain-text email from one of the mailboxes ('account' => 'shop' or
 * 'hello'; default shop). Every message the plugin sends carries X-SPF-Mail,
 * so the inbox reader never takes it for a new enquiry.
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
	spf_mail_current( isset( spf_mail_accounts()[ $args['account'] ?? '' ] ) ? $args['account'] : 'shop' );
	try {
		$ok = wp_mail( $to, str_replace( array( "\r", "\n" ), ' ', $subject ), $body, $headers );
	} finally {
		spf_mail_current( 'shop' );
		remove_action( 'wp_mail_failed', $listen );
	}

	if ( $ok ) {
		return true;
	}
	$message = $error instanceof WP_Error ? $error->get_error_message() : 'The email could not be sent.';
	return new WP_Error( 'spf_mail_failed', $message, array( 'status' => 502 ) );
}
