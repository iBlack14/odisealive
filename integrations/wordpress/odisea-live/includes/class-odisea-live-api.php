<?php
/**
 * Cliente de la API v1. Solo se usa en el servidor: la clave nunca llega al navegador.
 *
 * @package OdiseaLive
 */

defined( 'ABSPATH' ) || exit;

class Odisea_Live_Api {

	private static function request( $method, $path, $body = null ) {
		if ( ! Odisea_Live_Settings::is_configured() ) {
			return new WP_Error( 'odisea_not_configured', __( 'Falta configurar la clave de API de Odisea Live.', 'odisea-live' ) );
		}

		$args = array(
			'method'      => $method,
			'timeout'     => 12,
			'redirection' => 0,
			'headers'     => array(
				'X-API-Key'    => Odisea_Live_Settings::api_key(),
				'Content-Type' => 'application/json',
				'Accept'       => 'application/json',
			),
		);
		if ( null !== $body ) {
			$args['body'] = wp_json_encode( $body );
		}

		$response = wp_remote_request( Odisea_Live_Settings::get( 'base_url' ) . $path, $args );
		if ( is_wp_error( $response ) ) {
			return new WP_Error( 'odisea_unreachable', __( 'No se pudo conectar con Odisea Live. Revisa la dirección del servidor.', 'odisea-live' ) );
		}

		$status = (int) wp_remote_retrieve_response_code( $response );
		$data   = json_decode( wp_remote_retrieve_body( $response ), true );

		if ( $status >= 200 && $status < 300 && is_array( $data ) ) {
			return $data;
		}

		$code = isset( $data['error']['code'] ) ? $data['error']['code'] : '';
		if ( 401 === $status ) {
			return new WP_Error( 'odisea_bad_key', __( 'La clave de API no es válida o fue revocada.', 'odisea-live' ) );
		}
		if ( 'origin_forbidden' === $code ) {
			return new WP_Error(
				'odisea_origin',
				sprintf(
					/* translators: %s: dominio del sitio. */
					__( 'El dominio %s no está autorizado. Agrégalo en tu consola de Odisea Live, en API y Embed.', 'odisea-live' ),
					wp_parse_url( home_url(), PHP_URL_HOST )
				)
			);
		}
		if ( 404 === $status ) {
			return new WP_Error( 'odisea_not_found', __( 'No existe una sala con ese código en tu organización.', 'odisea-live' ) );
		}
		if ( 429 === $status ) {
			return new WP_Error( 'odisea_busy', __( 'Están entrando muchas personas a la vez. Reintentando…', 'odisea-live' ), array( 'status' => 429 ) );
		}
		return new WP_Error( 'odisea_error', __( 'Odisea Live no pudo completar la solicitud. Inténtalo de nuevo en unos minutos.', 'odisea-live' ) );
	}

	/** Últimas 50 salas, con caché breve para no llamar a la API en cada carga del editor. */
	public static function rooms( $fresh = false ) {
		$cached = $fresh ? false : get_transient( 'odisea_live_rooms' );
		if ( is_array( $cached ) ) {
			return $cached;
		}
		$result = self::request( 'GET', '/api/v1/rooms?limit=50' );
		if ( is_wp_error( $result ) ) {
			return $result;
		}
		$rooms = array();
		foreach ( isset( $result['data'] ) ? $result['data'] : array() as $room ) {
			$rooms[] = array(
				'code'   => sanitize_text_field( $room['code'] ),
				'title'  => sanitize_text_field( $room['title'] ),
				'mode'   => sanitize_key( $room['mode'] ),
				'status' => sanitize_key( $room['status'] ),
			);
		}
		set_transient( 'odisea_live_rooms', $rooms, MINUTE_IN_SECONDS );
		return $rooms;
	}

	public static function create_room( $title, $mode ) {
		$result = self::request(
			'POST',
			'/api/v1/rooms',
			array(
				'title' => $title,
				'mode'  => $mode,
			)
		);
		delete_transient( 'odisea_live_rooms' );
		return $result;
	}

	public static function create_session( $code, $name, $role ) {
		return self::request(
			'POST',
			'/api/v1/embed-sessions',
			array(
				'roomCode'        => $code,
				'participantName' => $name,
				'role'            => $role,
				'origin'          => Odisea_Live_Settings::origin( home_url() ),
			)
		);
	}
}
