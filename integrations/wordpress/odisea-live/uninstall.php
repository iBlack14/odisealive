<?php
/**
 * Borra los ajustes al desinstalar.
 *
 * @package OdiseaLive
 */

defined( 'WP_UNINSTALL_PLUGIN' ) || exit;

delete_option( 'odisea_live_settings' );
delete_transient( 'odisea_live_rooms' );
