package fr.releve.meteo

import android.content.Context
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.view.View
import android.view.Window
import android.view.WindowInsets
import android.view.WindowInsetsController
import androidx.annotation.ChecksSdkIntAtLeast

/**
 * Le mode « bord a bord » d'Android 15 : pour une application qui vise l'API 35 ou plus, la fenetre passe
 * sous la barre d'etat et la barre de navigation, et leur couleur n'est plus celle du theme (Android 16 ne
 * laisse meme plus le refuser). Sans precaution, l'en-tete de la page serait cache par l'heure et les icones
 * de la barre d'etat, et la barre d'onglets par le geste de retour. On rend donc aux bords, en marge, ce que
 * le systeme prend (barres, encoche, clavier), et on peint cette marge de la couleur de la page (BarsColor).
 * Avant Android 15 le systeme garde les barres a part : ces aides ne changent rien.
 */
object EdgeToEdge {
    /** Le systeme force le bord a bord : Android 15 et plus, pour une application qui vise l'API 35 ou plus. */
    @ChecksSdkIntAtLeast(api = 35)
    fun forced(context: Context): Boolean =
        Build.VERSION.SDK_INT >= 35 && context.applicationInfo.targetSdkVersion >= 35

    /** Marge de la vue racine : barres, encoche et clavier, remis a jour a chaque changement. */
    fun install(root: View) {
        if (!forced(root.context)) return
        root.setOnApplyWindowInsetsListener { view, insets ->
            val margin =
                insets.getInsets(
                    WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime(),
                )
            view.setPadding(margin.left, margin.top, margin.right, margin.bottom)
            // Consommee : la WebView, dedans, n'ajoute pas une seconde marge.
            WindowInsets.CONSUMED
        }
        root.requestApplyInsets()
    }

    /** Peint la marge (le fond qu'on voit sous les barres) et choisit des icones lisibles dessus. */
    fun paint(window: Window, root: View, argb: Int) {
        root.setBackgroundColor(argb)
        window.setBackgroundDrawable(ColorDrawable(argb))
        setLightBars(window, BarsColor.isLight(argb))
    }

    /** Icones sombres sur un fond clair, claires sur un fond sombre. N'agit que si le systeme force le bord a bord. */
    fun setLightBars(window: Window, light: Boolean) {
        if (!forced(window.context)) return
        val mask =
            WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(if (light) mask else 0, mask)
    }
}
