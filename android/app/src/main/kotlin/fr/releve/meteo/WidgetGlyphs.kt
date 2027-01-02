package fr.releve.meteo

/*
 * Le pictogramme du temps d'un widget : les memes dessins que la page (src/ui/symbols/WeatherSymbol.tsx), en
 * couches. Une couche est un dessin d'une seule couleur (res/drawable/wg_*.xml) que Glance teinte a l'execution
 * d'une couleur du style : le remplissage du nuage, le trait d'encre autour, le soleil, la goutte... Un style
 * change donc les teintes des pictogrammes (jetons --picto-*) sans qu'il faille un dessin par style. L'ordre
 * des couches est celui de la peinture : le nuage cache le soleil derriere lui, son trait d'encre passe dessus.
 */

/** Une couche : le dessin et le role de couleur qui la teinte. */
class GlyphLayer(val drawable: Int, val role: WidgetRole)

object WidgetGlyphs {
    private fun layer(drawable: Int, role: WidgetRole) = GlyphLayer(drawable, role)

    private val CLEAR =
        listOf(layer(R.drawable.wg_sun1_body, WidgetRole.SUN), layer(R.drawable.wg_sun1_line, WidgetRole.INK))

    private val CLEAR_NIGHT =
        listOf(layer(R.drawable.wg_moon1_fill, WidgetRole.MOON), layer(R.drawable.wg_moon1_line, WidgetRole.INK))

    private val CLOUD_B =
        listOf(layer(R.drawable.wg_cloud_b_fill, WidgetRole.CLOUD), layer(R.drawable.wg_cloud_b_line, WidgetRole.INK))

    private val PARTLY =
        listOf(layer(R.drawable.wg_sun2_body, WidgetRole.SUN), layer(R.drawable.wg_sun2_line, WidgetRole.INK)) + CLOUD_B

    private val PARTLY_NIGHT =
        listOf(layer(R.drawable.wg_moon2_fill, WidgetRole.MOON), layer(R.drawable.wg_moon2_line, WidgetRole.INK)) + CLOUD_B

    private val CLOUDY =
        listOf(
            layer(R.drawable.wg_cloud_d_fill, WidgetRole.CLOUD_DARK),
            layer(R.drawable.wg_cloud_d_line, WidgetRole.INK),
            layer(R.drawable.wg_cloud_c_fill, WidgetRole.CLOUD),
            layer(R.drawable.wg_cloud_c_line, WidgetRole.INK),
        )

    private val FOG =
        listOf(
            layer(R.drawable.wg_cloud_e_fill, WidgetRole.CLOUD),
            layer(R.drawable.wg_cloud_e_line, WidgetRole.INK),
            layer(R.drawable.wg_fog_lines, WidgetRole.FAINT),
        )

    /** Le nuage des precipitations (pluie, bruine, neige), sous lequel tombent les gouttes ou les flocons. */
    private val RAIN_CLOUD =
        listOf(layer(R.drawable.wg_cloud_a_fill, WidgetRole.CLOUD), layer(R.drawable.wg_cloud_a_line, WidgetRole.INK))

    private val DRIZZLE = RAIN_CLOUD + layer(R.drawable.wg_drizzle3, WidgetRole.DROP)

    private val RAIN = RAIN_CLOUD + layer(R.drawable.wg_drops3, WidgetRole.DROP)

    private val SNOW = RAIN_CLOUD + layer(R.drawable.wg_flakes3, WidgetRole.FLAKE)

    /** L'orage : nuage sombre, eclair, deux gouttes. */
    private val THUNDER =
        listOf(
            layer(R.drawable.wg_cloud_a_fill, WidgetRole.CLOUD_DARK),
            layer(R.drawable.wg_cloud_a_line, WidgetRole.INK),
            layer(R.drawable.wg_bolt_fill, WidgetRole.BOLT),
            layer(R.drawable.wg_bolt_line, WidgetRole.INK),
            layer(R.drawable.wg_drops2, WidgetRole.DROP),
        )

    /** Les couches du pictogramme choisi par la page (src/widget/icon.ts), ou null pour un nom inconnu : rien n'est devine. */
    fun layers(name: String?): List<GlyphLayer>? =
        when (name) {
            "clear" -> CLEAR
            "clearNight" -> CLEAR_NIGHT
            "partly" -> PARTLY
            "partlyNight" -> PARTLY_NIGHT
            "cloudy" -> CLOUDY
            "fog" -> FOG
            "drizzle" -> DRIZZLE
            "rain" -> RAIN
            "snow" -> SNOW
            "thunder" -> THUNDER
            else -> null
        }

    /** Un pictogramme existe-t-il pour ce nom ? (Une case sans pictogramme garde sa place vide, jamais un dessin devine.) */
    fun has(name: String?): Boolean = layers(name) != null

    /** Les dix noms que la page peut envoyer. */
    val NAMES: List<String> =
        listOf("clear", "clearNight", "partly", "partlyNight", "cloudy", "fog", "drizzle", "rain", "snow", "thunder")
}
