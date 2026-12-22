<?php
/**
 * Ajustes del plugin.
 *
 * @package OdiseaLive
 */

defined( 'ABSPATH' ) || exit;

class Odisea_Live_Settings {

	const OPTION = 'odisea_live_settings';

	/** Roles de docente habituales en WordPress y en los LMS más usados. */
	const DEFAULT_HOST_ROLES = array( 'administrator', 'editor', 'instructor', 'teacher', 'tutor_instructor', 'lp_teacher', 'group_leader', 'wdm_instructor' );

	public static function all() {
		$saved = get_option( self::OPTION, array() );
		return wp_parse_args(
			is_array( $saved ) ? $saved : array(),
			array(
				'base_url'     => 'https://live.odiseacloud.com',
				'api_key'      => '',
				'host_roles'   => self::DEFAULT_HOST_ROLES,
				'allow_guests' => 0,
				'accent'       => '#0866f5',
				'height'       => 640,
			)
		);
	}

	public static function get( $key ) {
		$all = self::all();
		return isset( $all[ $key ] ) ? $all[ $key ] : null;
	}

	/** La constante de wp-config.php tiene prioridad y evita guardar la clave en la base de datos. */
	public static function api_key() {
		return defined( 'ODISEA_LIVE_API_KEY' ) ? (string) ODISEA_LIVE_API_KEY : (string) self::get( 'api_key' );
	}

	public static function is_configured() {
		return '' !== self::api_key() && '' !== self::get( 'base_url' );
	}

	/** Origen (esquema, dominio y puerto) de una URL. */
	public static function origin( $url ) {
		$parts = wp_parse_url( $url );
		if ( empty( $parts['scheme'] ) || empty( $parts['host'] ) ) {
			return '';
		}
		return $parts['scheme'] . '://' . $parts['host'] . ( isset( $parts['port'] ) ? ':' . $parts['port'] : '' );
	}

	public static function sanitize( $input ) {
		$current = self::all();
		$input   = is_array( $input ) ? $input : array();

		$base_url = isset( $input['base_url'] ) ? untrailingslashit( esc_url_raw( trim( $input['base_url'] ), array( 'https', 'http' ) ) ) : '';
		$accent   = isset( $input['accent'] ) ? sanitize_hex_color( $input['accent'] ) : '';
		$roles    = isset( $input['host_roles'] ) ? array_map( 'sanitize_key', (array) $input['host_roles'] ) : array();

		// El campo de la clave llega vacío cuando no se quiere cambiar.
		$api_key = isset( $input['api_key'] ) ? sanitize_text_field( $input['api_key'] ) : '';

		delete_transient( 'odisea_live_rooms' );

		return array(
			'base_url'     => $base_url ? $base_url : $current['base_url'],
			'api_key'      => '' !== $api_key ? $api_key : $current['api_key'],
			'host_roles'   => array_values( array_intersect( $roles, array_keys( wp_roles()->roles ) ) ),
			'allow_guests' => empty( $input['allow_guests'] ) ? 0 : 1,
			'accent'       => $accent ? $accent : $current['accent'],
			'height'       => min( 1200, max( 420, isset( $input['height'] ) ? absint( $input['height'] ) : 640 ) ),
		);
	}
}
