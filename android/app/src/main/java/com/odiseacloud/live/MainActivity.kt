package com.odiseacloud.live

import android.Manifest
import android.annotation.SuppressLint
import android.app.PictureInPictureParams
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.util.Rational
import android.webkit.JavascriptInterface
import android.webkit.PermissionRequest
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.appcompat.app.AppCompatActivity
import androidx.core.app.ActivityCompat
import androidx.core.content.ContextCompat
import androidx.webkit.WebViewAssetLoader

class MainActivity : AppCompatActivity() {

    private lateinit var webView: WebView
    private lateinit var assetLoader: WebViewAssetLoader
    private var inActiveCall = false
    private var pendingRoomCode: String? = null
    private var showingFallback = false

    private val prefs by lazy {
        getSharedPreferences("odisea_live_prefs", Context.MODE_PRIVATE)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.decorView.setBackgroundColor(Color.parseColor("#04122b"))

        assetLoader = WebViewAssetLoader.Builder()
            .addPathHandler("/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this)
        webView.setBackgroundColor(Color.parseColor("#04122b"))
        setContentView(webView)

        requestCallPermissions()
        registerNetworkHandoffListener()

        onBackPressedDispatcher.addCallback(this, object : OnBackPressedCallback(true) {
            override fun handleOnBackPressed() {
                if (webView.canGoBack()) {
                    webView.goBack()
                } else {
                    isEnabled = false
                    onBackPressedDispatcher.onBackPressed()
                }
            }
        })

        webView.settings.apply {
            javaScriptEnabled = true
            domStorageEnabled = true
            databaseEnabled = true
            allowFileAccess = true
            allowContentAccess = true
            mediaPlaybackRequiresUserGesture = false
            cacheMode = WebSettings.LOAD_DEFAULT
            mixedContentMode = WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE
            setSupportMultipleWindows(false)
        }

        webView.addJavascriptInterface(AndroidBridge(), "OdiseaAndroid")
        webView.webViewClient = object : WebViewClient() {
            override fun shouldInterceptRequest(
                view: WebView?,
                request: WebResourceRequest?
            ): WebResourceResponse? {
                val url = request?.url ?: return null
                if (url.host == BUNDLED_HOST) {
                    val direct = assetLoader.shouldInterceptRequest(url)
                    if (direct != null) return direct
                    val path = url.path ?: "/"
                    if (!path.contains('.')) {
                        return assetLoader.shouldInterceptRequest(Uri.parse(BUNDLED_INDEX_URL))
                    }
                }
                return super.shouldInterceptRequest(view, request)
            }

            override fun onReceivedError(
                view: WebView?,
                request: WebResourceRequest?,
                error: WebResourceError?
            ) {
                if (request?.isForMainFrame == true && request.url?.host != BUNDLED_HOST) {
                    val code = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) error?.errorCode ?: -1 else -1
                    val desc = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) error?.description?.toString() ?: "Error de red" else "Error de red"
                    showFallbackPage("No se pudo conectar al servidor ($code: $desc)")
                }
            }

            override fun onReceivedHttpError(
                view: WebView?,
                request: WebResourceRequest?,
                errorResponse: WebResourceResponse?
            ) {
                if (request?.isForMainFrame == true && request.url?.host != BUNDLED_HOST && (errorResponse?.statusCode ?: 200) >= 400) {
                    val status = errorResponse?.statusCode ?: 500
                    showFallbackPage(
                        if (status == 404) {
                            "El servidor devolvió 404 (app aún no publicada en esa URL o ruta incorrecta)."
                        } else {
                            "El servidor respondió con estado HTTP $status."
                        }
                    )
                }
            }

            override fun onPageFinished(view: WebView?, url: String?) {
                super.onPageFinished(view, url)
                if (url == null || url.startsWith("data:") || url.startsWith("https://$BUNDLED_HOST") || showingFallback) return
                webView.postDelayed({
                    if (showingFallback) return@postDelayed
                    webView.evaluateJavascript(
                        "(function(){ var r=document.getElementById('root'); return r ? r.innerHTML.trim().length : document.body ? document.body.innerText.trim().length : 0; })();"
                    ) { result ->
                        val len = result?.trim()?.toIntOrNull() ?: 1
                        if (len == 0 && !showingFallback) {
                            showFallbackPage("La página cargó en blanco (sin contenido visible en #root). Verifica la URL del servidor o abre la vista previa integrada.")
                        }
                    }
                }, 4500)
            }
        }

        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest) {
                runOnUiThread {
                    request.grant(request.resources)
                }
            }
        }

        loadTargetFromIntent(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        loadTargetFromIntent(intent)
    }

    private fun currentBaseUrl(): String {
        val saved = prefs.getString("server_url", null)?.trim()
        val raw = if (!saved.isNullOrEmpty()) saved else BuildConfig.ODISEA_BASE_URL
        return raw.trimEnd('/')
    }

    private fun loadTargetFromIntent(intent: Intent?) {
        val data = intent?.data
        val roomCode = data?.lastPathSegment ?: intent?.getStringExtra("roomCode")
        pendingRoomCode = roomCode
        loadCurrentServerUrl()
    }

    private fun loadCurrentServerUrl() {
        showingFallback = false
        val base = currentBaseUrl()
        val roomCode = pendingRoomCode
        val targetUrl = if (!roomCode.isNullOrBlank()) {
            "$base/?join=$roomCode"
        } else {
            base
        }
        webView.loadUrl(targetUrl)
    }

    private fun loadBundledPreview() {
        showingFallback = false
        val roomCode = pendingRoomCode
        val targetUrl = if (!roomCode.isNullOrBlank()) {
            "$BUNDLED_INDEX_URL?join=$roomCode"
        } else {
            BUNDLED_INDEX_URL
        }
        webView.loadUrl(targetUrl)
    }

    private fun showFallbackPage(reason: String) {
        showingFallback = true
        val activeUrl = currentBaseUrl()
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")
            .replace("\"", "&quot;")
        val safeReason = reason
            .replace("&", "&amp;")
            .replace("<", "&lt;")
            .replace(">", "&gt;")

        val html = """
            <!doctype html>
            <html lang="es">
            <head>
              <meta charset="utf-8" />
              <meta name="viewport" content="width=device-width,initial-scale=1" />
              <style>
                body { margin:0; font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif; background:#04122b; color:#f8fafc; min-height:100vh; display:flex; align-items:center; justify-content:center; padding:24px; box-sizing:border-box; }
                .card { width:100%; max-width:440px; background:#0a1d40; border:1px solid #1d3969; border-radius:20px; padding:24px; box-shadow:0 20px 40px rgba(0,0,0,.4); }
                .badge { display:inline-block; font-size:11px; font-weight:700; letter-spacing:.08em; text-transform:uppercase; color:#38bdf8; margin-bottom:8px; }
                h1 { font-size:20px; margin:0 0 10px; }
                p { font-size:13px; line-height:1.5; color:#cbd5e1; margin:0 0 16px; }
                .err { background:rgba(239,68,68,.15); border:1px solid rgba(239,68,68,.4); color:#fca5a5; padding:10px 12px; border-radius:10px; font-size:12px; margin-bottom:16px; }
                label { display:block; font-size:12px; color:#94a3b8; margin-bottom:6px; }
                input { width:100%; box-sizing:border-box; padding:11px 12px; border-radius:10px; border:1px solid #284b85; background:#04122b; color:#fff; font-size:13px; margin-bottom:12px; }
                .stack { display:flex; flex-direction:column; gap:10px; }
                .row { display:flex; gap:10px; flex-wrap:wrap; }
                button { flex:1; min-width:130px; padding:12px 14px; border:0; border-radius:999px; font-size:13px; font-weight:600; cursor:pointer; }
                .primary { background:#0866f5; color:#fff; }
                .accent { background:#0284c7; color:#fff; }
                .secondary { background:#132a54; color:#e2e8f0; border:1px solid #284b85; }
              </style>
            </head>
            <body>
              <div class="card">
                <div class="badge">Odisea Live · APK Android</div>
                <h1>Servidor remoto no disponible</h1>
                <p>Puedes abrir el diseño integrado dentro de esta APK o ingresar la URL pública de tu servidor.</p>
                <div class="err">$safeReason</div>
                <div class="stack">
                  <button class="accent" onclick="OdiseaAndroid.openBundledPreview()">Abrir diseño integrado (sin servidor)</button>
                  <label for="srv" style="margin-top:6px;">URL de servidor en línea</label>
                  <input id="srv" type="url" value="$activeUrl" placeholder="https://tu-app.run.app o http://192.168.1.10:3000" />
                  <div class="row">
                    <button class="primary" onclick="OdiseaAndroid.saveAndReload(document.getElementById('srv').value)">Conectar URL</button>
                    <button class="secondary" onclick="OdiseaAndroid.retry()">Reintentar</button>
                  </div>
                </div>
              </div>
            </body>
            </html>
        """.trimIndent()

        runOnUiThread {
            webView.loadDataWithBaseURL(null, html, "text/html", "utf-8", null)
        }
    }

    override fun onUserLeaveHint() {
        super.onUserLeaveHint()
        if (inActiveCall && Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val params = PictureInPictureParams.Builder()
                .setAspectRatio(Rational(16, 9))
                .build()
            enterPictureInPictureMode(params)
        }
    }

    private fun registerNetworkHandoffListener() {
        val cm = getSystemService(CONNECTIVITY_SERVICE) as ConnectivityManager
        cm.registerDefaultNetworkCallback(object : ConnectivityManager.NetworkCallback() {
            override fun onAvailable(network: Network) {
                runOnUiThread {
                    if (!showingFallback) {
                        webView.evaluateJavascript("window.dispatchEvent(new Event('online'));", null)
                    }
                }
            }
        })
    }

    private fun requestCallPermissions() {
        val needed = arrayOf(
            Manifest.permission.CAMERA,
            Manifest.permission.RECORD_AUDIO,
            Manifest.permission.POST_NOTIFICATIONS
        ).filter {
            ContextCompat.checkSelfPermission(this, it) != PackageManager.PERMISSION_GRANTED
        }
        if (needed.isNotEmpty()) {
            ActivityCompat.requestPermissions(this, needed.toTypedArray(), 1001)
        }
    }

    inner class AndroidBridge {
        @JavascriptInterface
        fun setCallActive(active: Boolean) {
            inActiveCall = active
            val svcIntent = Intent(this@MainActivity, CallForegroundService::class.java)
            if (active) {
                ContextCompat.startForegroundService(this@MainActivity, svcIntent)
                val am = getSystemService(AUDIO_SERVICE) as AudioManager
                am.mode = AudioManager.MODE_IN_COMMUNICATION
                am.isSpeakerphoneOn = true
            } else {
                stopService(svcIntent)
            }
        }

        @JavascriptInterface
        fun openBundledPreview() {
            runOnUiThread { loadBundledPreview() }
        }

        @JavascriptInterface
        fun saveAndReload(url: String) {
            val trimmed = url.trim().trimEnd('/')
            if (trimmed.startsWith("http://") || trimmed.startsWith("https://")) {
                prefs.edit().putString("server_url", trimmed).apply()
            }
            runOnUiThread { loadCurrentServerUrl() }
        }

        @JavascriptInterface
        fun retry() {
            runOnUiThread { loadCurrentServerUrl() }
        }
    }

    companion object {
        private const val BUNDLED_HOST = "appassets.androidplatform.net"
        private const val BUNDLED_INDEX_URL = "https://appassets.androidplatform.net/index.html"
    }
}
