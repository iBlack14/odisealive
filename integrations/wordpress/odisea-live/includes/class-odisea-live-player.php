<?php
/**
 * Shortcode, bloque y tarjeta de la clase.
 *
 * @package OdiseaLive
 */

defined( 'ABSPATH' ) || exit;

class Odisea_Live_Player {

	const LAYOUTS = array( 'full', 'sidebar', 'video', 'chat' );

	public static function init() {
		add_action( 'init', array( __CLASS__, 'register' ) );
	}

	public static function register() {
		wp_register_style( 'odisea-live-player', ODISEA_LIVE_URL . 'assets/player.css', array(), ODISEA_LIVE_VERSION );
		wp_register_script( 'odisea-live-player', ODISEA_LIVE_URL . 'assets/player.js', array(), ODISEA_LIVE_VERSION, true );
		wp_register_script(
			'odisea-live-block',
			ODISEA_LIVE_URL . 'assets/block.js',
			array( 'wp-blocks', 'wp-element', 'wp-components', 'wp-block-editor', 'wp-api-fetch', 'wp-i18n' ),
			ODISEA_LIVE_VERSION,
			true
		);

		add_shortcode( 'odisea_live', array( __CLASS__, 'render' ) );

		register_block_type(
			'odisea-live/room',
			array(
				'api_version'     => 3,
				'title'           => __( 'Clase en vivo Odisea', 'odisea-live' ),
				'description'     => __( 'Inserta una sala de Odisea Live en la página o lección.', 'odisea-live' ),
				'category'        => 'embed',
				'icon'            => 'video-alt2',
				'attributes'      => array(
					'code'        => array( 'type' => 'string', 'default' => '' ),
					'title'       => array( 'type' => 'string', 'default' => '' ),
					'description' => array( 'type' => 'string', 'default' => '' ),
					'layout'      => array( 'type' => 'string', 'default' => 'full' ),
				),
				'editor_script'   => 'odisea-live-block',
				'editor_style'    => 'odisea-live-player',
				'render_callback' => array( __CLASS__, 'render' ),
			)
		);
	}

	/**
	 * Es anfitrión quien tiene un rol de docente y además puede editar este contenido:
	 * así un instructor no modera las clases de otro.
	 */
	private static function role_for( $post_id ) {
		$user = wp_get_current_user();
		if ( ! $user->exists() || ! array_intersect( (array) $user->roles, (array) Odisea_Live_Settings::get( 'host_roles' ) ) ) {
			return 'participant';
		}
		$can_edit = $post_id ? current_user_can( 'edit_post', $post_id ) : current_user_can( 'manage_options' );
		return $can_edit ? 'host' : 'participant';
	}

	/**
	 * Pase firmado que demuestra que esta persona pudo ver esta clase.
	 * Como solo se emite al mostrar el contenido, respeta las restricciones del LMS.
	 */
	public static function sign_ticket( $code, $role ) {
		$payload = rtrim(
			strtr(
				base64_encode( // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_encode
					wp_json_encode(
						array(
							'code' => $code,
							'role' => $role,
							'user' => get_current_user_id(),
							'exp'  => time() + 12 * HOUR_IN_SECONDS,
						)
					)
				),
				'+/',
				'-_'
			),
			'='
		);
		return $payload . '.' . hash_hmac( 'sha256', $payload, wp_salt( 'auth' ) . 'odisea-live' );
	}

	public static function read_ticket( $ticket ) {
		$parts = explode( '.', (string) $ticket );
		if ( 2 !== count( $parts ) || ! hash_equals( hash_hmac( 'sha256', $parts[0], wp_salt( 'auth' ) . 'odisea-live' ), $parts[1] ) ) {
			return null;
		}
		$data = json_decode( base64_decode( strtr( $parts[0], '-_', '+/' ) ), true ); // phpcs:ignore WordPress.PHP.DiscouragedPHPFunctions.obfuscation_base64_decode
		return is_array( $data ) && $data['exp'] > time() ? $data : null;
	}

	public static function enqueue() {
		wp_enqueue_style( 'odisea-live-player' );
		wp_enqueue_script( 'odisea-live-player' );
		if ( wp_scripts()->get_data( 'odisea-live-player', 'before' ) ) {
			return;
		}
		$config = array(
			'endpoint' => esc_url_raw( rest_url( 'odisea-live/v1/session' ) ),
			// Sin sesión no se envía nonce: en páginas con caché podría estar caducado.
			'nonce'    => is_user_logged_in() ? wp_create_nonce( 'wp_rest' ) : '',
			'origin'   => Odisea_Live_Settings::origin( Odisea_Live_Settings::get( 'base_url' ) ),
			'text'     => array(
				'connecting' => __( 'Preparando la sala…', 'odisea-live' ),
				'busy'       => __( 'Están entrando muchas personas a la vez. Reintentando…', 'odisea-live' ),
				'error'      => __( 'No se pudo abrir la clase. Revisa tu conexión e inténtalo de nuevo.', 'odisea-live' ),
				'name'       => __( 'Escribe tu nombre para entrar.', 'odisea-live' ),
				'left'       => __( 'Saliste de la clase.', 'odisea-live' ),
				'again'      => __( 'Volver a entrar', 'odisea-live' ),
				'expand'     => __( 'Ampliar', 'odisea-live' ),
				'reduce'     => __( 'Reducir', 'odisea-live' ),
			),
		);
		wp_add_inline_script( 'odisea-live-player', 'window.odiseaLive=' . wp_json_encode( $config ) . ';', 'before' );
	}

	/** Aviso de configuración: solo lo ve quien puede resolverlo. */
	private static function notice( $message ) {
		return current_user_can( 'edit_posts' )
			? '<p class="odl-notice"><strong>Odisea Live:</strong> ' . esc_html( $message ) . '</p>'
			: '';
	}

	public static function render( $atts ) {
		$atts = shortcode_atts(
			array(
				'code'        => '',
				'title'       => '',
				'description' => '',
				'layout'      => 'full',
				'height'      => 0,
			),
			(array) $atts,
			'odisea_live'
		);

		$code = strtoupper( trim( sanitize_text_field( $atts['code'] ) ) );
		if ( '' === $code ) {
			wp_enqueue_style( 'odisea-live-player' );
			return self::notice( __( 'elige una sala para mostrar la clase.', 'odisea-live' ) );
		}
		if ( ! Odisea_Live_Settings::is_configured() ) {
			wp_enqueue_style( 'odisea-live-player' );
			return self::notice( __( 'falta la clave de API en los ajustes del plugin.', 'odisea-live' ) );
		}

		self::enqueue();

		$title     = '' !== $atts['title'] ? $atts['title'] : __( 'Clase en vivo', 'odisea-live' );
		$layout    = in_array( $atts['layout'], self::LAYOUTS, true ) ? $atts['layout'] : 'full';
		$height    = absint( $atts['height'] ) ? min( 1200, max( 420, absint( $atts['height'] ) ) ) : (int) Odisea_Live_Settings::get( 'height' );
		$logged_in = is_user_logged_in();
		$can_join  = $logged_in || Odisea_Live_Settings::get( 'allow_guests' );
		$role      = self::role_for( get_the_ID() );
		$input_id  = wp_unique_id( 'odl-name-' );

		ob_start();
		?>
		<section
			class="odl alignwide"
			style="--odl-accent:<?php echo esc_attr( Odisea_Live_Settings::get( 'accent' ) ); ?>;--odl-height:<?php echo esc_attr( $height ); ?>px"
			aria-label="<?php echo esc_attr( $title ); ?>"
			<?php if ( $can_join ) : ?>
			data-odisea-live data-ticket="<?php echo esc_attr( self::sign_ticket( $code, $role ) ); ?>" data-layout="<?php echo esc_attr( $layout ); ?>"
			<?php endif; ?>
		>
			<div class="odl-card">
				<span class="odl-icon" aria-hidden="true">
					<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m16 13 5.2 3.5a.5.5 0 0 0 .8-.4V7.9a.5.5 0 0 0-.8-.4L16 10.5"/><rect x="2" y="6" width="14" height="12" rx="2"/></svg>
				</span>
				<div class="odl-info">
					<p class="odl-title"><?php echo esc_html( $title ); ?></p>
					<?php if ( '' !== $atts['description'] ) : ?>
						<p class="odl-text"><?php echo esc_html( $atts['description'] ); ?></p>
					<?php endif; ?>
					<?php if ( $logged_in ) : ?>
						<p class="odl-text">
							<?php
							printf(
								/* translators: 1: nombre de la persona, 2: rol en la sala. */
								esc_html__( 'Entrarás como %1$s (%2$s)', 'odisea-live' ),
								esc_html( wp_get_current_user()->display_name ),
								'host' === $role ? esc_html__( 'anfitrión', 'odisea-live' ) : esc_html__( 'participante', 'odisea-live' )
							);
							?>
						</p>
					<?php elseif ( ! $can_join ) : ?>
						<p class="odl-text"><?php esc_html_e( 'Inicia sesión con tu cuenta para entrar a la clase.', 'odisea-live' ); ?></p>
					<?php endif; ?>
					<p class="odl-status" role="status" hidden></p>
				</div>
				<?php if ( $can_join ) : ?>
					<form class="odl-form">
						<?php if ( ! $logged_in ) : ?>
							<label class="odl-label" for="<?php echo esc_attr( $input_id ); ?>"><?php esc_html_e( 'Tu nombre', 'odisea-live' ); ?></label>
							<input class="odl-input" id="<?php echo esc_attr( $input_id ); ?>" name="name" type="text" minlength="2" maxlength="80" autocomplete="name" required>
						<?php endif; ?>
						<button class="odl-button" type="submit"><?php esc_html_e( 'Entrar a la clase', 'odisea-live' ); ?></button>
					</form>
				<?php else : ?>
					<a class="odl-button" href="<?php echo esc_url( wp_login_url( (string) get_permalink() ) ); ?>"><?php esc_html_e( 'Iniciar sesión', 'odisea-live' ); ?></a>
				<?php endif; ?>
			</div>
			<?php if ( $can_join ) : ?>
				<div class="odl-stage" hidden>
					<div class="odl-bar">
						<span class="odl-bar-title"><?php echo esc_html( $title ); ?></span>
						<button class="odl-bar-button" type="button" data-odl-expand aria-pressed="false"><?php esc_html_e( 'Ampliar', 'odisea-live' ); ?></button>
						<button class="odl-bar-button" type="button" data-odl-close><?php esc_html_e( 'Cerrar', 'odisea-live' ); ?></button>
					</div>
					<div class="odl-frame"></div>
				</div>
			<?php endif; ?>
		</section>
		<?php
		return trim( ob_get_clean() );
	}
}
