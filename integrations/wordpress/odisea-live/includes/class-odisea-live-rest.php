<?php
/**
 * Rutas REST internas del plugin.
 *
 * @package OdiseaLive
 */

defined( 'ABSPATH' ) || exit;

class Odisea_Live_Rest {

	public static function init() {
		add_action( 'rest_api_init', array( __CLASS__, 'routes' ) );
	}

	public static function routes() {
		register_rest_route(
			'odisea-live/v1',
			'/session',
			array(
				'methods'             => 'POST',
				'callback'            => array( __CLASS__, 'session' ),
				// La autorización real es el pase firmado, ligado a la persona y a la sala.
				'permission_callback' => '__return_true',
				'args'                => array(
					'ticket' => array( 'type' => 'string', 'required' => true ),
					'name'   => array( 'type' => 'string', 'default' => '', 'sanitize_callback' => 'sanitize_text_field' ),
				),
			)
		);
		register_rest_route(
			'odisea-live/v1',
			'/rooms',
			array(
				'methods'             => 'GET',
				'callback'            => array( 'Odisea_Live_Rest', 'rooms' ),
				'permission_callback' => function () {
					return current_user_can( 'edit_posts' );
				},
			)
		);
	}

	public static function rooms() {
		return rest_ensure_response( Odisea_Live_Api::rooms() );
	}

	public static function session( WP_REST_Request $request ) {
		$ticket = Odisea_Live_Player::read_ticket( $request['ticket'] );
		if ( ! $ticket || (int) $ticket['user'] !== get_current_user_id() ) {
			return new WP_Error( 'odisea_ticket', __( 'El acceso caducó. Recarga la página para volver a entrar.', 'odisea-live' ), array( 'status' => 403 ) );
		}

		if ( $ticket['user'] ) {
			$name = wp_get_current_user()->display_name;
		} elseif ( Odisea_Live_Settings::get( 'allow_guests' ) ) {
			$name = trim( $request['name'] );
			if ( mb_strlen( $name ) < 2 ) {
				return new WP_Error( 'odisea_name', __( 'Escribe tu nombre para entrar.', 'odisea-live' ), array( 'status' => 400 ) );
			}
		} else {
			return new WP_Error( 'odisea_login', __( 'Inicia sesión con tu cuenta para entrar a la clase.', 'odisea-live' ), array( 'status' => 401 ) );
		}

		$result = Odisea_Live_Api::create_session( $ticket['code'], mb_substr( $name, 0, 80 ), $ticket['role'] );
		if ( is_wp_error( $result ) ) {
			$data   = $result->get_error_data();
			$status = isset( $data['status'] ) ? $data['status'] : 502;
			// El detalle técnico solo lo ve quien puede corregirlo.
			$message = 429 === $status || current_user_can( 'edit_posts' )
				? $result->get_error_message()
				: __( 'La clase no está disponible en este momento. Avisa a tu docente.', 'odisea-live' );
			return new WP_Error( $result->get_error_code(), $message, array( 'status' => $status ) );
		}

		$response = rest_ensure_response( array( 'url' => esc_url_raw( $result['data']['embedUrl'] ) ) );
		$response->header( 'Cache-Control', 'no-store' );
		return $response;
	}
}
