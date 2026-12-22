=== Odisea Live ===
Contributors: odiseacloud
Tags: video conference, live class, lms, webinar, elearning
Requires at least: 6.0
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.0.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

Clases y reuniones en vivo dentro de tus páginas, cursos y lecciones, sin salir de tu sitio.

== Description ==

Inserta una sala de Odisea Live en cualquier página, entrada o lección. Cada persona entra con su cuenta de WordPress y ve la clase en la misma pantalla.

* Bloque "Clase en vivo Odisea" y shortcode [odisea_live].
* El docente entra como anfitrión y los alumnos como participantes.
* Botón para ampliar la clase a toda la ventana.
* La clave de API se usa solo en el servidor.
* Funciona en los LMS que muestran bloques o shortcodes en sus lecciones y respeta sus restricciones de acceso.

= Servicio externo =

El plugin se conecta con el servidor de Odisea Live que indiques en los ajustes. Cuando alguien entra a una clase se envían su nombre visible, su rol, el código de la sala y el dominio del sitio. La sala se muestra en un iframe de ese servidor.

== Installation ==

1. Sube el archivo .zip en Plugins > Añadir nuevo > Subir plugin y actívalo.
2. En tu consola de Odisea Live, abre "API y Embed", agrega el dominio de tu sitio y crea una clave de API.
3. En WordPress, abre "Odisea Live", pega la clave y guarda.
4. Añade el bloque "Clase en vivo Odisea" a una lección, o pega el shortcode de la sala.

== Frequently Asked Questions ==

= ¿Cómo evito guardar la clave en la base de datos? =

Añade a wp-config.php: define( 'ODISEA_LIVE_API_KEY', 'tu-clave' );

= La cámara no se enciende =

El sitio debe usar HTTPS. Si tu servidor envía la cabecera Permissions-Policy, debe permitir la cámara y el micrófono para el dominio de Odisea Live.

== Changelog ==

= 1.0.0 =
* Primera versión.
