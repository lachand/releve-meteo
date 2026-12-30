package fr.releve.meteo

import android.content.Context

/**
 * Le rythme de l'actualisation automatique, choisi dans les reglages de la page (src/domain/refresh.ts)
 * et dit a l'application par `ReleveAndroid.setRefreshHours` : 1 ou 2 heures, ou 0 (jamais). Android
 * decide du moment exact (economie de batterie, Doze) et ne descend jamais sous 15 minutes : ici on ne
 * choisit que la periode, et la decision (garder, remplacer, couper) est pure pour etre testee sans appareil.
 */
object RefreshPolicy {
    /** Le rythme tant que rien n'a ete choisi : celui des widgets avant ce reglage, toutes les heures. */
    const val DEFAULT_HOURS = 1

    /** La plus courte periode que WorkManager accepte, en minutes. */
    const val ANDROID_MIN_PERIOD_MINUTES = 15L

    private const val PREFS = "refresh"
    private const val KEY_WANTED = "hours"
    private const val KEY_SCHEDULED = "scheduled"

    /** Ce que le planificateur fait du travail periodique. */
    enum class Plan {
        /** Plus de travail periodique : l'actualisation est coupee. */
        CANCEL,

        /** Le travail inscrit a deja le bon rythme : on n'y touche pas, son prochain passage reste ou il est. */
        KEEP,

        /** Le rythme a change (ou rien n'etait inscrit) : le travail est remplace. */
        UPDATE,
    }

    /** 0, 1 et 2 sont les trois choix ; tout autre nombre vaut le rythme par defaut, jamais un « jamais » par erreur. */
    fun normalize(hours: Int): Int = if (hours == 0 || hours == 1 || hours == 2) hours else DEFAULT_HOURS

    /**
     * `wanted` : le rythme voulu. `scheduled` : celui du travail deja inscrit, ou null quand aucun ne l'est
     * (ou apres l'avoir coupe).
     */
    fun plan(wanted: Int, scheduled: Int?): Plan {
        val hours = normalize(wanted)
        return when {
            hours == 0 -> Plan.CANCEL
            hours == scheduled -> Plan.KEEP
            else -> Plan.UPDATE
        }
    }

    /** La periode du travail, en heures, pour un rythme voulu non nul. */
    fun periodHours(hours: Int): Long = normalize(hours).coerceAtLeast(1).toLong()

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    /** Le rythme voulu par l'utilisateur, lu des reglages ; le defaut tant que la page n'a rien dit. */
    fun wanted(context: Context): Int = normalize(prefs(context).getInt(KEY_WANTED, DEFAULT_HOURS))

    fun setWanted(context: Context, hours: Int) {
        prefs(context).edit().putInt(KEY_WANTED, normalize(hours)).apply()
    }

    /** Le rythme du travail inscrit, ou null quand il n'y en a pas. */
    fun scheduled(context: Context): Int? {
        val prefs = prefs(context)
        return if (prefs.contains(KEY_SCHEDULED)) prefs.getInt(KEY_SCHEDULED, DEFAULT_HOURS) else null
    }

    fun setScheduled(context: Context, hours: Int?) {
        val editor = prefs(context).edit()
        if (hours == null) editor.remove(KEY_SCHEDULED) else editor.putInt(KEY_SCHEDULED, hours)
        editor.apply()
    }
}
