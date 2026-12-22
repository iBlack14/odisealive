( function () {
	'use strict';

	var config = window.odiseaLive;
	if ( ! config ) {
		return;
	}
	var text = config.text;

	function wait( ms ) {
		return new Promise( function ( resolve ) {
			setTimeout( resolve, ms );
		} );
	}

	/** Pide el acceso a WordPress. Si la clase entera entra a la vez, espera y reintenta. */
	function requestSession( body, onBusy, attempt ) {
		var headers = { 'Content-Type': 'application/json' };
		if ( config.nonce ) {
			headers[ 'X-WP-Nonce' ] = config.nonce;
		}
		return fetch( config.endpoint, {
			method: 'POST',
			credentials: 'same-origin',
			headers: headers,
			body: JSON.stringify( body ),
		} ).then( function ( response ) {
			return response.json().catch( function () {
				return {};
			} ).then( function ( data ) {
				if ( response.ok && data.url ) {
					return data.url;
				}
				if ( response.status === 429 && attempt < 5 ) {
					onBusy();
					return wait( 2000 * attempt + Math.random() * 4000 ).then( function () {
						return requestSession( body, onBusy, attempt + 1 );
					} );
				}
				throw new Error( data.message || text.error );
			} );
		}, function () {
			throw new Error( text.error );
		} );
	}

	function mount( root ) {
		var card = root.querySelector( '.odl-card' );
		var form = root.querySelector( '.odl-form' );
		var button = form.querySelector( '.odl-button' );
		var status = root.querySelector( '.odl-status' );
		var stage = root.querySelector( '.odl-stage' );
		var frame = root.querySelector( '.odl-frame' );
		var expand = root.querySelector( '[data-odl-expand]' );
		var iframe = null;

		function say( message, isError ) {
			status.textContent = message;
			status.hidden = ! message;
			status.classList.toggle( 'is-error', Boolean( isError ) );
		}

		function setExpanded( on ) {
			stage.classList.toggle( 'is-expanded', on );
			document.documentElement.classList.toggle( 'odl-locked', on );
			expand.setAttribute( 'aria-pressed', String( on ) );
			expand.textContent = on ? text.reduce : text.expand;
			// Algunos temas usan transform en el contenedor, que impide ocupar toda la ventana.
			if ( on && stage.getBoundingClientRect().width < window.innerWidth - 20 && stage.requestFullscreen ) {
				stage.requestFullscreen().catch( function () {} );
			} else if ( ! on && document.fullscreenElement === stage ) {
				document.exitFullscreen();
			}
		}

		function close( message ) {
			setExpanded( false );
			if ( iframe ) {
				iframe.remove();
				iframe = null;
			}
			stage.hidden = true;
			card.hidden = false;
			button.disabled = false;
			button.textContent = text.again;
			say( message );
			button.focus();
		}

		function open( url ) {
			var src = new URL( url );
			if ( src.origin !== config.origin ) {
				throw new Error( text.error );
			}
			src.searchParams.set( 'layout', root.dataset.layout );
			src.searchParams.set( 'parentOrigin', window.location.origin );
			iframe = document.createElement( 'iframe' );
			iframe.src = src.toString();
			iframe.title = root.getAttribute( 'aria-label' );
			iframe.allow = 'camera; microphone; display-capture; fullscreen; autoplay';
			frame.appendChild( iframe );
			say( '' );
			card.hidden = true;
			stage.hidden = false;
			button.disabled = false;
			iframe.focus();
		}

		form.addEventListener( 'submit', function ( event ) {
			event.preventDefault();
			var body = { ticket: root.dataset.ticket };
			if ( form.elements.name && form.elements.name.value !== undefined ) {
				body.name = form.elements.name.value.trim();
				if ( body.name.length < 2 ) {
					say( text.name, true );
					return;
				}
			}
			button.disabled = true;
			say( text.connecting );
			requestSession( body, function () {
				say( text.busy );
			}, 1 ).then( open ).catch( function ( error ) {
				button.disabled = false;
				say( error.message, true );
			} );
		} );

		root.querySelector( '[data-odl-close]' ).addEventListener( 'click', function () {
			close( text.left );
		} );
		expand.addEventListener( 'click', function () {
			setExpanded( ! stage.classList.contains( 'is-expanded' ) );
		} );
		document.addEventListener( 'keydown', function ( event ) {
			if ( event.key === 'Escape' && stage.classList.contains( 'is-expanded' ) ) {
				setExpanded( false );
			}
		} );
		document.addEventListener( 'fullscreenchange', function () {
			if ( ! document.fullscreenElement && stage.classList.contains( 'is-expanded' ) ) {
				setExpanded( false );
			}
		} );
		window.addEventListener( 'message', function ( event ) {
			if ( ! iframe || event.origin !== config.origin || event.source !== iframe.contentWindow ) {
				return;
			}
			var data = event.data;
			if ( ! data || data.source !== 'odisea-live-embed' ) {
				return;
			}
			root.dispatchEvent( new CustomEvent( 'odisea-live:' + data.event, { bubbles: true, detail: data.payload } ) );
			if ( data.event === 'left' ) {
				close( text.left );
			}
		} );
	}

	function init() {
		document.querySelectorAll( '[data-odisea-live]:not([data-odl-ready])' ).forEach( function ( root ) {
			root.setAttribute( 'data-odl-ready', '' );
			mount( root );
		} );
	}

	init();
	// Algunos LMS cargan la siguiente lección sin recargar la página.
	new MutationObserver( init ).observe( document.body, { childList: true, subtree: true } );
}() );
