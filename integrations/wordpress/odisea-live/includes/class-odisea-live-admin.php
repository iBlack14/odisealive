<?php
/**
 * Pantalla de administración: conexión, salas y ajustes.
 *
 * @package OdiseaLive
 */

defined( 'ABSPATH' ) || exit;

class Odisea_Live_Admin {

	const PAGE = 'odisea-live';

	public static function init() {
		add_action( 'admin_menu', array( __CLASS__, 'menu' ) );
		add_action( 'admin_init', array( __CLASS__, 'register' ) );
		add_action( 'admin_enqueue_scripts', array( __CLASS__, 'assets' ) );
		add_action( 'admin_post_odisea_live_create', array( __CLASS__, 'create_room' ) );
		add_filter( 'plugin_action_links_' . plugin_basename( ODISEA_LIVE_FILE ), array( __CLASS__, 'links' ) );
	}

	public static function menu() {
		add_menu_page( 'Odisea Live', 'Odisea Live', 'manage_options', self::PAGE, array( __CLASS__, 'page' ), 'dashicons-video-alt2', 58 );
	}

	public static function register() {
		register_setting( 'odisea_live', Odisea_Live_Settings::OPTION, array( 'sanitize_callback' => array( 'Odisea_Live_Settings', 'sanitize' ) ) );
	}

	public static function links( $links ) {
		array_unshift( $links, '<a href="' . esc_url( self::url() ) . '">' . esc_html__( 'Ajustes', 'odisea-live' ) . '</a>' );
		return $links;
	}

	private static function url( $args = array() ) {
		return add_query_arg( array_merge( array( 'page' => self::PAGE ), $args ), admin_url( 'admin.php' ) );
	}

	public static function assets( $hook ) {
		if ( 'toplevel_page_' . self::PAGE !== $hook ) {
			return;
		}
		wp_enqueue_style( 'odisea-live-admin', ODISEA_LIVE_URL . 'assets/admin.css', array(), ODISEA_LIVE_VERSION );
		wp_enqueue_script( 'odisea-live-admin', ODISEA_LIVE_URL . 'assets/admin.js', array(), ODISEA_LIVE_VERSION, true );
	}

	public static function create_room() {
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_die( esc_html__( 'No tienes permiso para crear salas.', 'odisea-live' ), 403 );
		}
		check_admin_referer( 'odisea_live_create' );

		$title = isset( $_POST['title'] ) ? sanitize_text_field( wp_unslash( $_POST['title'] ) ) : '';
		$mode  = isset( $_POST['mode'] ) ? sanitize_key( $_POST['mode'] ) : 'education';
		$args  = array( 'odl' => 'empty' );
		if ( '' !== $title ) {
			$result = Odisea_Live_Api::create_room( $title, in_array( $mode, array( 'meeting', 'education', 'webinar' ), true ) ? $mode : 'education' );
			$args   = array( 'odl' => is_wp_error( $result ) ? 'error' : 'created' );
		}
		wp_safe_redirect( self::url( $args ) );
		exit;
	}

	private static function message() {
		$messages = array(
			'created' => array( 'success', __( 'Sala creada. Copia su shortcode y pégalo en tu lección.', 'odisea-live' ) ),
			'empty'   => array( 'error', __( 'Escribe un título para la sala.', 'odisea-live' ) ),
			'error'   => array( 'error', __( 'No se pudo crear la sala. Revisa la conexión.', 'odisea-live' ) ),
		);
		$key = isset( $_GET['odl'] ) ? sanitize_key( $_GET['odl'] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		if ( isset( $messages[ $key ] ) ) {
			printf( '<div class="notice notice-%s is-dismissible"><p>%s</p></div>', esc_attr( $messages[ $key ][0] ), esc_html( $messages[ $key ][1] ) );
		}
	}

	public static function page() {
		if ( ! current_user_can( 'manage_options' ) ) {
			return;
		}

		$settings   = Odisea_Live_Settings::all();
		$configured = Odisea_Live_Settings::is_configured();
		$rooms      = $configured ? Odisea_Live_Api::rooms( true ) : array();
		$connected  = $configured && ! is_wp_error( $rooms );
		$name       = Odisea_Live_Settings::OPTION;
		$modes      = array(
			'meeting'   => __( 'Reunión', 'odisea-live' ),
			'education' => __( 'Clase', 'odisea-live' ),
			'webinar'   => __( 'Webinar', 'odisea-live' ),
		);
		// Sala abierta aquí mismo, sin salir del escritorio de WordPress.
		$open = isset( $_GET['sala'] ) ? sanitize_text_field( wp_unslash( $_GET['sala'] ) ) : ''; // phpcs:ignore WordPress.Security.NonceVerification.Recommended
		?>
		<div class="wrap odla">
			<header class="odla-header">
				<h1><img src="<?php echo esc_url( ODISEA_LIVE_URL . 'assets/logo.webp' ); ?>" alt="Odisea Live" width="167" height="40"></h1>
				<?php if ( $connected ) : ?>
					<span class="odla-state is-on"><?php esc_html_e( 'Conectado', 'odisea-live' ); ?></span>
				<?php else : ?>
					<span class="odla-state"><?php esc_html_e( 'Sin conexión', 'odisea-live' ); ?></span>
				<?php endif; ?>
			</header>
			<?php
			settings_errors();
			self::message();
			if ( is_wp_error( $rooms ) ) {
				printf( '<div class="notice notice-error"><p>%s</p></div>', esc_html( $rooms->get_error_message() ) );
			}
			?>

			<?php if ( $connected && '' !== $open ) : ?>
				<?php
				$titles = wp_list_pluck( $rooms, 'title', 'code' );
				echo Odisea_Live_Player::render( // phpcs:ignore WordPress.Security.EscapeOutput.OutputNotEscaped -- render() escapa cada valor.
					array(
						'code'  => $open,
						'title' => isset( $titles[ $open ] ) ? $titles[ $open ] : $open,
					)
				);
				?>
			<?php endif; ?>

			<div class="odla-grid">
				<?php if ( $connected ) : ?>
					<section class="odla-panel">
						<h2><?php esc_html_e( 'Tus salas', 'odisea-live' ); ?></h2>
						<p><?php esc_html_e( 'Pega el shortcode en cualquier página, entrada o lección. En el editor de bloques también puedes usar “Clase en vivo Odisea”.', 'odisea-live' ); ?></p>
						<form class="odla-create" method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
							<input type="hidden" name="action" value="odisea_live_create">
							<?php wp_nonce_field( 'odisea_live_create' ); ?>
							<label for="odla-title"><?php esc_html_e( 'Nueva sala', 'odisea-live' ); ?></label>
							<input id="odla-title" type="text" name="title" maxlength="120" required placeholder="<?php esc_attr_e( 'Ej. Matemática I, sección A', 'odisea-live' ); ?>">
							<select name="mode" aria-label="<?php esc_attr_e( 'Tipo de sala', 'odisea-live' ); ?>">
								<?php foreach ( array( 'education', 'meeting', 'webinar' ) as $mode ) : ?>
									<option value="<?php echo esc_attr( $mode ); ?>"><?php echo esc_html( $modes[ $mode ] ); ?></option>
								<?php endforeach; ?>
							</select>
							<button class="button button-primary" type="submit"><?php esc_html_e( 'Crear sala', 'odisea-live' ); ?></button>
						</form>
						<?php if ( ! $rooms ) : ?>
							<p class="odla-empty"><?php esc_html_e( 'Todavía no hay salas. Crea la primera aquí arriba.', 'odisea-live' ); ?></p>
						<?php else : ?>
							<ul class="odla-rooms">
								<?php foreach ( $rooms as $room ) : ?>
									<?php $shortcode = sprintf( '[odisea_live code="%s" title="%s"]', $room['code'], str_replace( array( '"', '[', ']' ), '', $room['title'] ) ); ?>
									<li>
										<div class="odla-room">
											<strong><?php echo esc_html( $room['title'] ); ?></strong>
											<span><?php echo esc_html( ( isset( $modes[ $room['mode'] ] ) ? $modes[ $room['mode'] ] : $room['mode'] ) . ' · ' . $room['code'] ); ?></span>
										</div>
										<button class="button" type="button" data-odla-copy="<?php echo esc_attr( $shortcode ); ?>" data-odla-done="<?php esc_attr_e( 'Copiado', 'odisea-live' ); ?>"><?php esc_html_e( 'Copiar shortcode', 'odisea-live' ); ?></button>
										<a class="button" href="<?php echo esc_url( self::url( array( 'sala' => $room['code'] ) ) ); ?>"><?php esc_html_e( 'Abrir aquí', 'odisea-live' ); ?></a>
									</li>
								<?php endforeach; ?>
							</ul>
						<?php endif; ?>
					</section>
				<?php else : ?>
					<section class="odla-panel">
						<h2><?php esc_html_e( 'Conecta tu sitio', 'odisea-live' ); ?></h2>
						<ol>
							<li><?php esc_html_e( 'Entra en tu consola de Odisea Live y abre “API y Embed”.', 'odisea-live' ); ?></li>
							<li>
								<?php
								printf(
									/* translators: %s: dominio del sitio. */
									esc_html__( 'Agrega %s a los dominios autorizados.', 'odisea-live' ),
									'<code>' . esc_html( (string) wp_parse_url( home_url(), PHP_URL_HOST ) ) . '</code>'
								);
								?>
							</li>
							<li><?php esc_html_e( 'Crea una clave de API y pégala en los ajustes de esta página.', 'odisea-live' ); ?></li>
						</ol>
					</section>
				<?php endif; ?>

				<section class="odla-panel">
					<h2><?php esc_html_e( 'Ajustes', 'odisea-live' ); ?></h2>
					<form method="post" action="options.php">
						<?php settings_fields( 'odisea_live' ); ?>
						<p class="odla-field">
							<label for="odla-key"><?php esc_html_e( 'Clave de API', 'odisea-live' ); ?></label>
							<?php if ( defined( 'ODISEA_LIVE_API_KEY' ) ) : ?>
								<span><?php esc_html_e( 'Definida en wp-config.php.', 'odisea-live' ); ?></span>
							<?php else : ?>
								<input id="odla-key" type="password" name="<?php echo esc_attr( $name ); ?>[api_key]" autocomplete="new-password" placeholder="<?php echo esc_attr( $settings['api_key'] ? __( 'Guardada. Escribe otra para cambiarla.', 'odisea-live' ) : 'odl_live_…' ); ?>">
							<?php endif; ?>
						</p>
						<p class="odla-field">
							<label for="odla-url"><?php esc_html_e( 'Servidor de Odisea Live', 'odisea-live' ); ?></label>
							<input id="odla-url" type="url" name="<?php echo esc_attr( $name ); ?>[base_url]" value="<?php echo esc_attr( $settings['base_url'] ); ?>" required>
						</p>
						<div class="odla-row">
							<p class="odla-field">
								<label for="odla-height"><?php esc_html_e( 'Alto de la sala (px)', 'odisea-live' ); ?></label>
								<input id="odla-height" type="number" min="420" max="1200" step="10" name="<?php echo esc_attr( $name ); ?>[height]" value="<?php echo esc_attr( $settings['height'] ); ?>">
							</p>
							<p class="odla-field">
								<label for="odla-accent"><?php esc_html_e( 'Color del botón', 'odisea-live' ); ?></label>
								<input id="odla-accent" type="color" name="<?php echo esc_attr( $name ); ?>[accent]" value="<?php echo esc_attr( $settings['accent'] ); ?>">
							</p>
						</div>
						<fieldset class="odla-field">
							<legend><?php esc_html_e( 'Entran como anfitrión', 'odisea-live' ); ?></legend>
							<?php foreach ( wp_roles()->role_names as $role => $label ) : ?>
								<label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[host_roles][]" value="<?php echo esc_attr( $role ); ?>" <?php checked( in_array( $role, $settings['host_roles'], true ) ); ?>> <?php echo esc_html( translate_user_role( $label ) ); ?></label>
							<?php endforeach; ?>
							<span><?php esc_html_e( 'Solo en las páginas y lecciones que esa persona puede editar. El resto entra como participante.', 'odisea-live' ); ?></span>
						</fieldset>
						<p class="odla-field">
							<label><input type="checkbox" name="<?php echo esc_attr( $name ); ?>[allow_guests]" value="1" <?php checked( $settings['allow_guests'] ); ?>> <?php esc_html_e( 'Permitir entrar sin cuenta, escribiendo un nombre', 'odisea-live' ); ?></label>
						</p>
						<?php submit_button( __( 'Guardar ajustes', 'odisea-live' ), 'primary', 'submit', false ); ?>
					</form>
				</section>
			</div>
		</div>
		<?php
	}
}
