package fr.releve.meteo

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.webkit.GeolocationPermissions
import android.webkit.JavascriptInterface
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.widget.FrameLayout
import androidx.webkit.WebViewClientCompat
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/**
 * Relevé dans une WebView : le build web de l'application, embarque, servi sous
 * https://appassets.androidplatform.net. L'application recopie ses lieux veilles dans
 * IndexedDB (meme origine que widget.html) et previent les widgets par `ReleveAndroid`.
 */
class MainActivity : Activity() {
    private lateinit var web: WebView

    /** La vue racine : la WebView y est posee, et c'est elle qui porte la marge du bord a bord (EdgeToEdge). */
    private lateinit var root: FrameLayout

    /** Le retour d'Android 13 et plus (PredictiveBack) ; null avant. */
    private var predictiveBack: PredictiveBack? = null
    private var pendingGeolocation: Pair<String, GeolocationPermissions.Callback>? = null

    /** La reponse attendue par la page tant que le selecteur de fichiers d'Android est ouvert. */
    private var fileChooser: ValueCallback<Array<Uri>>? = null

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        web = WebView(this)
        // Transparente : avant le premier affichage de la page, on voit la couleur peinte derriere, pas du blanc.
        web.setBackgroundColor(0)
        root = FrameLayout(this).apply {
            tag = ROOT_TAG
            addView(web, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        }
        setContentView(root)
        EdgeToEdge.install(root)
        // La couleur de la derniere page vue : pas de flash clair au lancement d'un theme sombre.
        EdgeToEdge.paint(window, root, getSharedPreferences(BARS_PREFS, MODE_PRIVATE).getInt(BARS_KEY, PAPER_LIGHT))
        if (Build.VERSION.SDK_INT >= 33) predictiveBack = PredictiveBack(this, web)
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

                // L'historique de la page change aussi sans chargement (history.pushState de l'application).
                override fun doUpdateVisitedHistory(view: WebView, url: String?, isReload: Boolean) {
                    super.doUpdateVisitedHistory(view, url, isReload)
                    syncBack()
                }

                override fun onPageFinished(view: WebView, url: String?) {
                    super.onPageFinished(view, url)
                    syncBack()
                }
            }
        web.webChromeClient =
            object : WebChromeClient() {
                override fun onGeolocationPermissionsShowPrompt(origin: String, callback: GeolocationPermissions.Callback) {
                    if (locationGranted()) {
                        callback.invoke(origin, true, false)
                    } else {
                        pendingGeolocation = origin to callback
                        // Les deux ensemble : pour une application qui vise Android 12 ou plus, la position precise
                        // demandee seule est ignoree sur certaines versions, et l'utilisateur ne peut pas choisir
                        // « approximative ». Une position approximative suffit a la page.
                        requestPermissions(
                            arrayOf(Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION),
                            REQUEST_LOCATION,
                        )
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
            // Precise ou approximative : l'une des deux suffit (l'utilisateur peut choisir « approximative »).
            val granted = grantResults.any { it == PackageManager.PERMISSION_GRANTED }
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

    private fun locationGranted(): Boolean =
        checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION) == PackageManager.PERMISSION_GRANTED ||
            checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED

    override fun onResume() {
        super.onResume()
        syncBack()
    }

    /** Remet le rappel de retour d'accord avec l'historique de la page (Android 13 et plus seulement). */
    private fun syncBack() {
        if (Build.VERSION.SDK_INT >= 33) predictiveBack?.sync()
    }

    /** Avant Android 13 (et sans retour predictif) : la touche Retour recule dans l'historique de la page. */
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

        /**
         * Le style visuel et le theme choisis dans l'application (« carnet », « console », « gazette », « ciel »,
         * « lisible » ; « auto », « light », « dark »), tels que Reglages les donne : les widgets s'y habillent. La page
         * le dit a chaque ouverture et a chaque changement ; les widgets ne sont redessines que si le look a change.
         * Un texte inconnu devient le carnet (ou l'automatique) plutot qu'une erreur.
         */
        @JavascriptInterface
        fun setLook(direction: String?, theme: String?) {
            if (!WidgetLookStore.save(applicationContext, direction, theme)) return
            WidgetRevision.bump()
            // Lance depuis le fil du pont, sans rien pour attraper une erreur : un widget qui se dessine mal ne doit pas
            // faire tomber l'application, et le prochain calcul le redessinera.
            CoroutineScope(Dispatchers.Default).launch { runCatching { WidgetStore.refreshWidgets(applicationContext) } }
        }

        /**
         * Le rythme de l'actualisation automatique, choisi dans les reglages : 1, 2 heures, ou 0 (jamais).
         * L'application inscrit le calcul periodique des widgets (et des alertes) sur ce rythme, ou l'annule.
         */
        @JavascriptInterface
        fun setRefreshHours(hours: Int) {
            RefreshPolicy.setWanted(applicationContext, hours)
            WidgetScheduler.schedule(applicationContext)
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
         * Remet un fichier fabrique par la page (l'image du bilan, la sauvegarde, un tableau CSV) a la feuille
         * de partage d'Android : une WebView ne telecharge rien. Vrai quand la feuille s'ouvre, faux quand le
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

        /**
         * La couleur du fond de la page, « #rrggbb » : Android 15 laisse les barres du systeme transparentes
         * (bord a bord), et ce qu'on voit derriere est cette couleur. Retenue pour le lancement suivant.
         * Un texte qui n'est pas une couleur est ignore.
         */
        @JavascriptInterface
        fun setBarsColor(color: String) {
            val argb = BarsColor.parse(color) ?: return
            runOnUiThread {
                EdgeToEdge.paint(window, root, argb)
                getSharedPreferences(BARS_PREFS, MODE_PRIVATE).edit().putInt(BARS_KEY, argb).apply()
            }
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
        const val BARS_PREFS = "system_bars"
        const val BARS_KEY = "argb"

        /** Le papier clair de la page (--papier, index.html) : la couleur tant que la page n'a rien dit. */
        const val PAPER_LIGHT = 0xFFF2EDE2.toInt()
        const val REQUEST_LOCATION = 1
        const val REQUEST_NOTIFICATIONS = 2
        const val REQUEST_FILE = 3
    }
}

/** L'etiquette de la vue racine, pour les essais sur emulateur. */
internal const val ROOT_TAG = "releve-root"
