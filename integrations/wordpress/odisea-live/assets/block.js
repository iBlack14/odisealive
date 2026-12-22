( function ( wp ) {
	'use strict';

	var el = wp.element.createElement;
	var useState = wp.element.useState;
	var useEffect = wp.element.useEffect;
	var __ = wp.i18n.__;
	var c = wp.components;

	function Edit( props ) {
		var attributes = props.attributes;
		var state = useState( { loading: true, rooms: [], error: '' } );
		var data = state[ 0 ];
		var setData = state[ 1 ];

		useEffect( function () {
			wp.apiFetch( { path: '/odisea-live/v1/rooms' } ).then( function ( rooms ) {
				setData( { loading: false, rooms: rooms, error: '' } );
			} ).catch( function ( error ) {
				setData( { loading: false, rooms: [], error: error.message } );
			} );
		}, [] );

		function pick( code ) {
			var room = data.rooms.find( function ( r ) {
				return r.code === code;
			} );
			props.setAttributes( { code: code, title: room ? room.title : attributes.title } );
		}

		var options = [ { value: '', label: __( 'Elige una sala…', 'odisea-live' ) } ].concat( data.rooms.map( function ( room ) {
			return { value: room.code, label: room.title + ' (' + room.code + ')' };
		} ) );
		if ( attributes.code && ! data.rooms.some( function ( r ) { return r.code === attributes.code; } ) ) {
			options.push( { value: attributes.code, label: attributes.code } );
		}

		var content = data.loading
			? el( c.Spinner )
			: data.error
				? el( c.Notice, { status: 'error', isDismissible: false }, data.error )
				: el( c.SelectControl, {
					label: __( 'Sala', 'odisea-live' ),
					value: attributes.code,
					options: options,
					onChange: pick,
					__nextHasNoMarginBottom: true,
					__next40pxDefaultSize: true,
				} );

		return el( 'div', wp.blockEditor.useBlockProps(),
			el( wp.blockEditor.InspectorControls, null,
				el( c.PanelBody, { title: __( 'Clase en vivo', 'odisea-live' ) },
					el( c.TextControl, {
						label: __( 'Título', 'odisea-live' ),
						value: attributes.title,
						onChange: function ( title ) { props.setAttributes( { title: title } ); },
						__nextHasNoMarginBottom: true,
						__next40pxDefaultSize: true,
					} ),
					el( c.TextControl, {
						label: __( 'Descripción u horario', 'odisea-live' ),
						value: attributes.description,
						onChange: function ( description ) { props.setAttributes( { description: description } ); },
						__nextHasNoMarginBottom: true,
						__next40pxDefaultSize: true,
					} ),
					el( c.SelectControl, {
						label: __( 'Diseño', 'odisea-live' ),
						value: attributes.layout,
						options: [
							{ value: 'full', label: __( 'Completo', 'odisea-live' ) },
							{ value: 'sidebar', label: __( 'Vídeo y panel lateral', 'odisea-live' ) },
							{ value: 'video', label: __( 'Solo vídeo', 'odisea-live' ) },
							{ value: 'chat', label: __( 'Solo chat', 'odisea-live' ) },
						],
						onChange: function ( layout ) { props.setAttributes( { layout: layout } ); },
						__nextHasNoMarginBottom: true,
						__next40pxDefaultSize: true,
					} )
				)
			),
			el( c.Placeholder, {
				icon: 'video-alt2',
				label: attributes.title || __( 'Clase en vivo Odisea', 'odisea-live' ),
				instructions: attributes.code
					? __( 'Tus alumnos verán aquí el botón para entrar a la clase.', 'odisea-live' )
					: __( 'Elige la sala que quieres mostrar en esta página o lección.', 'odisea-live' ),
			}, content )
		);
	}

	wp.blocks.registerBlockType( 'odisea-live/room', {
		edit: Edit,
		save: function () {
			return null;
		},
	} );
}( window.wp ) );
