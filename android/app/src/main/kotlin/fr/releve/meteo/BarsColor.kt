package fr.releve.meteo

/**
 * La couleur que la page dit aux barres du systeme : celle de son fond, qui change avec le theme (clair,
 * sombre, reglage de l'utilisateur). Android 15 laisse les barres transparentes pour une application qui
 * vise l'API 35 ou plus : ce qu'on voit derriere est cette couleur, et la page est seule a savoir laquelle.
 * Pur (sans Android) pour etre essaye en JVM.
 */
object BarsColor {
    private val HEX = Regex("^#[0-9a-fA-F]{6}$")

    /** « #rrggbb » en ARGB opaque, ou null pour tout autre texte (la page en est l'auteur : jamais d'exception). */
    fun parse(text: String): Int? =
        if (HEX.matches(text)) (0xFF000000L or text.substring(1).toLong(16)).toInt() else null

    /**
     * Vrai quand le fond est clair, donc que les icones des barres doivent etre sombres. Seuil : la luminance
     * relative (WCAG) ou le noir et le blanc donnent le meme contraste, 0,179.
     */
    fun isLight(argb: Int): Boolean {
        fun channel(shift: Int): Double {
            val value = ((argb shr shift) and 0xFF) / 255.0
            return if (value <= 0.03928) value / 12.92 else Math.pow((value + 0.055) / 1.055, 2.4)
        }
        val luminance = 0.2126 * channel(16) + 0.7152 * channel(8) + 0.0722 * channel(0)
        return luminance > 0.179
    }
}
