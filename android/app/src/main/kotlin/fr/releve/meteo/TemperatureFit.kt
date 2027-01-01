package fr.releve.meteo

import kotlin.math.floor
import kotlin.math.max
import kotlin.math.min

/** Ce que montre la rangee « temperature, icone du temps » d'un bulletin : le corps de la temperature (sp), et l'icone ou non. */
data class TemperatureRow(val sizeSp: Int, val showIcon: Boolean)

/**
 * Le corps de la temperature des bulletins (petit et grand widgets), pour que « 14° » et l'icone du temps tiennent sur la
 * largeur donnee. Les chiffres d'une police a chasse fixe (la console) sont plus larges que ceux de Roboto, et un signe
 * moins compte pour un chiffre : « −12° » a 48 sp fait 100 dp, et 134 dp avec l'icone, dans la colonne de 118 dp du grand
 * widget. Le corps demande est un plafond. Quand l'icone ne laisserait que les deux tiers de ce corps ou moins, et que la
 * temperature seule serait plus grande, l'icone s'efface : le nom du temps est ecrit dessous, et la temperature, c'est
 * la mesure. Les largeurs des signes sont celles de la police du style (`FitMetrics`), surestimees plutot que sous-estimees.
 */
object TemperatureFit {
    /** L'ecart entre la temperature et l'icone (dp). */
    const val GAP_DP = 6f

    /** Le plus petit corps rendu (sp) : en dessous, la rangee deborde plutot que de devenir illisible. */
    const val MIN_SP = 8

    private const val FLOOR_SHARE = 0.66f
    private const val MAX_FONT_SCALE = 2f

    /**
     * `text` est la temperature telle qu'affichee (« 14° »), `requestedSp` le corps voulu par la taille du widget,
     * `widthDp` la largeur de la rangee, `iconDp` le cote de l'icone, `hasIcon` dit si un pictogramme est connu.
     * `fontScale` est la taille de police choisie dans le telephone : les textes sont en sp, donc un texte agrandi est
     * plus large (en dessous de 1, on garde 1 : on ne promet pas plus de place qu'on n'en a mesure ; au-dela de 2,
     * Android ne va pas).
     */
    fun row(
        text: String,
        requestedSp: Float,
        widthDp: Float,
        iconDp: Float,
        hasIcon: Boolean,
        metrics: FitMetrics,
        fontScale: Float = 1f,
    ): TemperatureRow {
        val em = max(MiniLayout.emWidth(text, metrics), 0.1f) * fontScale.coerceIn(1f, MAX_FONT_SCALE)
        val alone = min(requestedSp, widthDp / em)
        if (hasIcon) {
            val withIcon = min(requestedSp, (widthDp - iconDp - GAP_DP) / em)
            if (withIcon >= requestedSp * FLOOR_SHARE || withIcon >= alone) return TemperatureRow(max(floor(withIcon).toInt(), MIN_SP), true)
        }
        return TemperatureRow(max(floor(alone).toInt(), MIN_SP), false)
    }
}
