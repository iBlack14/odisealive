<?php
/**
 * Plugin Name:       Odisea Live
 * Plugin URI:        https://live.odiseacloud.com/integraciones
 * Description:       Clases y reuniones en vivo dentro de tus páginas, cursos y lecciones. Tus alumnos entran con su cuenta de WordPress, sin salir de tu sitio.
 * Version:           1.0.0
 * Requires at least: 6.0
 * Requires PHP:      7.4
 * Author:            OdiseaCloud
 * License:           GPL-2.0-or-later
 * License URI:       https://www.gnu.org/licenses/gpl-2.0.html
 * Text Domain:       odisea-live
 *
 * @package OdiseaLive
 */

defined( 'ABSPATH' ) || exit;

define( 'ODISEA_LIVE_VERSION', '1.0.0' );
define( 'ODISEA_LIVE_FILE', __FILE__ );
define( 'ODISEA_LIVE_URL', plugin_dir_url( __FILE__ ) );

require_once __DIR__ . '/includes/class-odisea-live-settings.php';
require_once __DIR__ . '/includes/class-odisea-live-api.php';
require_once __DIR__ . '/includes/class-odisea-live-player.php';
require_once __DIR__ . '/includes/class-odisea-live-rest.php';
require_once __DIR__ . '/includes/class-odisea-live-admin.php';

Odisea_Live_Player::init();
Odisea_Live_Rest::init();

if ( is_admin() ) {
	Odisea_Live_Admin::init();
}
