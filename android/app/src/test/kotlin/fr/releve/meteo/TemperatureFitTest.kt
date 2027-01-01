package fr.releve.meteo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * La rangee « temperature, icone du temps » des bulletins : un corps qui tient sur la largeur donnee, quelle que soit la
 * police du style et le signe de la temperature. Vu sur les rendus de l'emulateur : l'icone du 2 sur 2 etroit de la
 * console sortait de la feuille (chiffres a chasse fixe), et « −12° » debordait de la colonne du grand widget meme au carnet.
 */
class TemperatureFitTest {
    private val carnet = WidgetStyle.CARNET.metrics
    private val console = WidgetStyle.CONSOLE.metrics

    /** La largeur que la rangee prend pour de bon : la temperature, plus l'ecart et l'icone quand elle est la. */
    private fun used(text: String, row: TemperatureRow, iconDp: Float, metrics: FitMetrics, scale: Float = 1f): Float =
        MiniLayout.emWidth(text, metrics) * row.sizeSp * scale + if (row.showIcon) TemperatureFit.GAP_DP + iconDp else 0f

    @Test
    fun aTemperatureThatFitsKeepsTheSizeAskedAndItsIcon() {
        // Carnet : « 14° » fait 1,52 em. A 36 sp (55 dp) avec l'icone de 22 dp sur 86 dp, et a 48 sp dans les 118 dp du grand widget.
        assertEquals(TemperatureRow(36, true), TemperatureFit.row("14°", 36f, 86f, 22f, true, carnet))
        assertEquals(TemperatureRow(48, true), TemperatureFit.row("14°", 48f, 118f, 28f, true, carnet))
    }

    @Test
    fun aWideFontShrinksTheTemperatureToKeepTheIcon() {
        // Console, police a chasse fixe : « 14° » fait 1,86 em. Sur 88 dp avec l'icone de 22 dp : (88 - 28) / 1,86 = 32,2 sp.
        assertEquals(TemperatureRow(32, true), TemperatureFit.row("14°", 36f, 88f, 22f, true, console))
    }

    @Test
    fun aMinusSignAddsADigitAndTheNotebookColumnOfTheBigWidgetNoLongerOverflows() {
        // Avant : « −12° » a 48 sp (99,8 dp) et l'icone (34 dp) faisaient 133,8 dp dans une colonne de 118 dp. Le signe moins
        // est aussi large qu'un chiffre : 2,08 em. (118 - 34) / 2,08 = 40,4 sp.
        val row = TemperatureFit.row("−12°", 48f, 118f, 28f, true, carnet)
        assertEquals(TemperatureRow(40, true), row)
        assertTrue(used("−12°", row, 28f, carnet) <= 118f)
    }

    @Test
    fun anIconThatWouldLeaveLessThanTwoThirdsOfTheSizeGivesWayToTheTemperature() {
        // Console, « −12° » : 2,48 em. Sur 80 dp avec l'icone il ne resterait que 21 sp (moins des deux tiers de 36) ; seule,
        // la temperature prend 32 sp. Le nom du temps est ecrit dessous : l'icone n'apporte rien que le texte ne dise.
        assertEquals(TemperatureRow(32, false), TemperatureFit.row("−12°", 36f, 80f, 22f, true, console))
        // Un peu plus de place : avec l'icone, 24 sp, plus des deux tiers de 36 (23,8) : elle reste.
        assertEquals(TemperatureRow(24, true), TemperatureFit.row("−12°", 36f, 88f, 22f, true, console))
    }

    @Test
    fun withoutAnIconTheWholeWidthIsTheTemperatures() {
        assertEquals(TemperatureRow(36, false), TemperatureFit.row("14°", 36f, 86f, 22f, false, carnet))
        // « −12° » seule fait 2,08 em : sur 70 dp, 33,6 sp.
        assertEquals(TemperatureRow(33, false), TemperatureFit.row("−12°", 40f, 70f, 22f, false, carnet))
    }

    @Test
    fun aLargerPhoneFontLeavesLessRoomAndASmallerOneGivesNoMore() {
        // Echelle 1,3 : 1,52 em x 1,3 = 1,98 em ; (86 - 28) / 1,98 = 29,4 sp.
        assertEquals(TemperatureRow(29, true), TemperatureFit.row("14°", 36f, 86f, 22f, true, carnet, fontScale = 1.3f))
        // En dessous de 1, on garde 1 (on ne promet pas plus de place qu'on n'en a mesure) ; au-dela de 2, Android ne va pas.
        assertEquals(TemperatureFit.row("14°", 36f, 60f, 22f, true, carnet, 1f), TemperatureFit.row("14°", 36f, 60f, 22f, true, carnet, 0.8f))
        assertEquals(TemperatureFit.row("14°", 36f, 60f, 22f, true, carnet, 2f), TemperatureFit.row("14°", 36f, 60f, 22f, true, carnet, 3f))
    }

    @Test
    fun noRoomAtAllStillGivesALegibleSizeWithoutTheIcon() {
        assertEquals(TemperatureRow(TemperatureFit.MIN_SP, false), TemperatureFit.row("14°", 36f, 0f, 22f, true, carnet))
    }

    @Test
    fun theRowAlwaysFitsItsWidthForEveryStyleEveryTemperatureAndEveryPhoneFont() {
        // « – » : la valeur absente ; « 105° » : trois chiffres ; les signes moins sont les vrais (U+2212), comme `WidgetFormat.degrees`.
        val texts = listOf("14°", "5°", "−5°", "−12°", "−23°", "105°", "–")
        for (style in WidgetStyle.values()) {
            for (text in texts) {
                for (width in 60..200 step 7) {
                    for ((requested, icon) in listOf(36f to 22f, 44f to 28f, 48f to 28f)) {
                        for (scale in listOf(1f, 1.3f, 2f)) {
                            val what = "${style.key} $text largeur=$width demande=$requested police=$scale"
                            val row = TemperatureFit.row(text, requested, width.toFloat(), icon, true, style.metrics, scale)
                            assertTrue("$what : jamais plus que demande (${row.sizeSp})", row.sizeSp <= requested)
                            assertTrue("$what : ${used(text, row, icon, style.metrics, scale)} dp sur $width", used(text, row, icon, style.metrics, scale) <= width + 0.01f)
                        }
                    }
                }
            }
        }
    }
}
