document.addEventListener( 'click', function ( event ) {
	var button = event.target.closest( '[data-odla-copy]' );
	if ( ! button ) {
		return;
	}
	var value = button.dataset.odlaCopy;
	var label = button.textContent;

	// navigator.clipboard no existe en sitios sin HTTPS.
	function fallback() {
		var area = document.createElement( 'textarea' );
		area.value = value;
		document.body.appendChild( area );
		area.select();
		document.execCommand( 'copy' );
		area.remove();
	}

	( navigator.clipboard ? navigator.clipboard.writeText( value ).catch( fallback ) : Promise.resolve( fallback() ) ).then( function () {
		button.textContent = button.dataset.odlaDone;
		setTimeout( function () {
			button.textContent = label;
		}, 1600 );
	} );
} );
