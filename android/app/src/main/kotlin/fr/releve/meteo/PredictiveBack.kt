package fr.releve.meteo

import android.app.Activity
import android.webkit.WebView
import android.window.OnBackInvokedCallback
import android.window.OnBackInvokedDispatcher
import androidx.annotation.RequiresApi

/**
 * Le retour d'Android 13 et plus passe par des rappels inscrits aupres du systeme (OnBackInvokedCallback) :
 * pour une application qui vise l'API 36, sur Android 16, `onBackPressed` n'est plus appele et la touche
 * Retour n'arrive plus a la page. Le rappel est inscrit seulement quand la WebView a un historique ou
 * revenir : sans historique il est retire, et le systeme fait lui-meme le retour (animation vers
 * l'accueil, fermeture), comme pour toute application qui n'a rien a defaire.
 */
@RequiresApi(33)
class PredictiveBack(private val activity: Activity, private val web: WebView) {
    private var callback: OnBackInvokedCallback? = null

    /** A appeler quand l'historique de la page change (doUpdateVisitedHistory, onPageFinished) et a la reprise. */
    fun sync() {
        val needed = web.canGoBack()
        val registered = callback
        if (needed && registered == null) {
            val created =
                OnBackInvokedCallback {
                    // Un retour arrive pendant que l'historique se vide : rien a defaire, on ferme.
                    if (web.canGoBack()) web.goBack() else activity.finish()
                }
            activity.onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, created)
            callback = created
        } else if (!needed && registered != null) {
            activity.onBackInvokedDispatcher.unregisterOnBackInvokedCallback(registered)
            callback = null
        }
    }

    /** Vrai quand un rappel est inscrit (pour les essais sur emulateur). */
    fun isRegistered(): Boolean = callback != null
}
