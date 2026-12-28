package fr.releve.meteo

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Bundle
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import androidx.webkit.WebViewClientCompat

/**
 * Relevé dans une WebView : le build web de l'application, embarque, servi sous
 * https://appassets.androidplatform.net. L'application recopie ses lieux veilles dans
 * IndexedDB (meme origine que widget.html) et previent les widgets par `ReleveAndroid`.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private var pendingGeolocation: Pair<String, GeolocationPermissions.Callback>? = null

    /** La reponse attendue par la page tant que le selecteur de fichiers d'Android est ouvert. */
    private var fileChooser: ValueCallback<Array<Uri>>? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        setContentView(web)
        if ((applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
            WebView.setWebContentsDebuggingEnabled(true)
        }
        web.settings.javaScriptEnabled = true
        web.settings.domStorageEnabled = true
        web.settings.allowFileAccess = false
        val loader = WebAssets.loader(this)
        web.webViewClient =
            object : WebViewClientCompat() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest) =
                    loader.shouldInterceptRequest(request.url)

                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.url.host == WebAssets.HOST) return false
                    // Un lien vers un autre site s'ouvre dans le navigateur, pas dans l'application.
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                    return true
                }
            }
        web.webChromeClient =
            object : WebChromeClient() {
                override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                    if (checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
                        callback.invoke(origin, true, false)
                    } else {
                        pendingGeolocation = origin to callback
                        requestPermissions(arrayOf(Manifest.permission.ACCESS_FINE_LOCATION), REQUEST_LOCATION)
                    }
                }

                /**
                 * « Restaurer une sauvegarde » : sans cette methode, une WebView ignore un `<input type="file">`
                 * et le bouton ne fait rien. Le selecteur du systeme s'ouvre, la page lit le fichier choisi.
                 */
                override fun onShowFileChooser(
                    webView: WebView,
                    filePathCallback: ValueCallback<Array<Uri>>,
                    fileChooserParams: FileChooserParams,
                ): Boolean {
                    // Un choix encore ouvert est repondu « rien » avant d'en ouvrir un autre : sans reponse, la page attend.
                    fileChooser?.onReceiveValue(null)
                    fileChooser = filePathCallback
                    val pick =
                        Intent(Intent.ACTION_GET_CONTENT)
                            .addCategory(Intent.CATEGORY_OPENABLE)
                            // Tout type : un fichier .json recu par une messagerie porte parfois un autre type,
                            // et la page verifie elle-meme ce qu'elle lit.
                            .setType("*/*")
                            .putExtra(
                                Intent.EXTRA_ALLOW_MULTIPLE,
                                fileChooserParams.mode == FileChooserParams.MODE_OPEN_MULTIPLE,
                            )
                    try {
                        startActivityForResult(pick, REQUEST_FILE)
                    } catch (e: ActivityNotFoundException) {
                        // Aucun selecteur sur cet appareil : la page est prevenue qu'aucun fichier n'est choisi.
                        fileChooser = null
                        filePathCallback.onReceiveValue(null)
                    }
                    return true
                }
            }
        web.addJavascriptInterface(Bridge(), "ReleveAndroid")
        web.loadUrl(urlOf(intent))
        WidgetScheduler.schedule(this)
    }

    /** Un clic sur un widget quand l'application est deja ouverte : elle montre le lieu du widget. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        // Sans lieu a montrer, l'application reste telle que l'utilisateur l'a laissee.
        if (intent.data != null) web.loadUrl(urlOf(intent))
    }

    private fun urlOf(intent: Intent?): String =
        intent?.data?.takeIf { it.host == WebAssets.HOST }?.toString() ?: WebAssets.APP_URL

    override fun onRequestPermissionsResult(requestCode: Int, permissions: Array<out String>, grantResults: IntArray) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults)
        if (requestCode == REQUEST_NOTIFICATIONS) {
            Notifier.setEnabled(this, grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED)
            tellPage()
        }
        if (requestCode == REQUEST_LOCATION) {
            val granted = grantResults.firstOrNull() == PackageManager.PERMISSION_GRANTED
            pendingGeolocation?.let { (origin, callback) -> callback.invoke(origin, granted, false) }
            pendingGeolocation = null
        }
    }

    /** Le fichier choisi dans le selecteur d'Android (ou rien) est rendu a la page, qui l'attend. */
    override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
        super.onActivityResult(requestCode, resultCode, data)
        if (requestCode == REQUEST_FILE) {
            fileChooser?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(resultCode, data))
            fileChooser = null
        }
    }

    @Deprecated("Deprecated in Java")
    override fun onBackPressed() {
        if (web.canGoBack()) web.goBack() else super.onBackPressed()
    }

    override fun onDestroy() {
        // La page ne doit pas attendre un fichier qui ne viendra plus.
        fileChooser?.onReceiveValue(null)
        fileChooser = null
        web.destroy()
        super.onDestroy()
    }

    /** La page relit l'etat des notifications quand il change. */
    private fun tellPage() {
        runOnUiThread { web.evaluateJavascript("window.dispatchEvent(new Event('releve-notifications'))", null) }
    }

    /** Ce que la page peut demander a l'application. */
    private inner class Bridge {
        @JavascriptInterface
        fun refreshWidgets() {
            WidgetScheduler.refreshNow(applicationContext)
        }

        /** « on », « off » ou « denied » (voulu mais refuse par Android). */
        @JavascriptInterface
        fun notificationsState(): String = Notifier.state(applicationContext)

        /**
         * La version installee, en JSON : {"versionCode":14,"versionName":"0.1.14","channel":"direct"}. La
         * page la compare a la derniere APK publiee pour proposer une mise a jour, et seulement quand le
         * canal est « direct » (l'APK de GitHub) ; « {} » quand Android ne la donne pas.
         */
        @JavascriptInterface
        fun appVersion(): String = AppVersion.read(applicationContext)

        /**
         * Remet un fichier fabrique par la page (l'image du bilan, la sauvegarde) a la feuille de partage
         * d'Android : une WebView ne telecharge rien. Vrai quand la feuille s'ouvre, faux quand le
         * contenu est illisible ou trop gros.
         */
        @JavascriptInterface
        fun shareFile(name: String, mimeType: String, base64: String, title: String): Boolean {
            val file = SharedFiles.stage(applicationContext, name, base64) ?: return false
            val chooser =
                try {
                    SharedFiles.chooser(applicationContext, file, mimeType, title)
                } catch (e: IllegalArgumentException) {
                    return false
                }
            runOnUiThread { startActivity(chooser) }
            return true
        }

        @JavascriptInterface
        fun setNotifications(on: Boolean) {
            runOnUiThread {
                if (on && !Notifier.permissionGranted(this@MainActivity)) {
                    requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), REQUEST_NOTIFICATIONS)
                } else {
                    Notifier.setEnabled(this@MainActivity, on)
                    tellPage()
                }
            }
        }
    }

    private companion object {
        const val REQUEST_LOCATION = 1
        const val REQUEST_NOTIFICATIONS = 2
        const val REQUEST_FILE = 3
    }
}
