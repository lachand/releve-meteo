package fr.releve.meteo

import android.content.Context

/**
 * Le style et le theme de l'application, tels que la page les a dits en dernier (pont `setLook`). Les widgets
 * se dessinent page fermee : ils retrouvent ici le style choisi dans Reglages, Style. Tant que la page n'a rien
 * dit (une installation neuve, une mise a jour depuis une version sans cette fonction), c'est le carnet en theme
 * automatique, l'aspect d'origine des widgets.
 */
object WidgetLookStore {
    private const val FILE = "releve_widget_look"
    private const val KEY_STYLE = "style"
    private const val KEY_THEME = "theme"

    private fun prefs(context: Context) = context.getSharedPreferences(FILE, Context.MODE_PRIVATE)

    fun load(context: Context): AppLook {
        val p = prefs(context)
        return AppLook.parse(p.getString(KEY_STYLE, null), p.getString(KEY_THEME, null))
    }

    /**
     * Retient le look que dit la page. Vrai quand il a change (il faut alors redessiner les widgets), faux quand la
     * page le redit a l'identique, ce qu'elle fait a chaque ouverture. Une cle inconnue (un style plus recent que
     * cette version de l'application) devient le carnet plutot qu'une erreur.
     */
    fun save(context: Context, direction: String?, theme: String?): Boolean {
        val next = AppLook.parse(direction, theme)
        if (next == load(context)) return false
        prefs(context).edit().putString(KEY_STYLE, next.style.key).putString(KEY_THEME, next.theme.key).apply()
        return true
    }
}
