package fr.releve.meteo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetStyleTest {
    @Test
    fun aStyleIsReadFromItsKeyAndAnythingUnknownIsTheNotebook() {
        assertEquals(WidgetStyle.GAZETTE, WidgetStyle.of("gazette"))
        assertEquals(WidgetStyle.LISIBLE, WidgetStyle.of("lisible"))
        assertEquals(WidgetStyle.CARNET, WidgetStyle.of(null))
        assertEquals(WidgetStyle.CARNET, WidgetStyle.of(""))
        assertEquals(WidgetStyle.CARNET, WidgetStyle.of("Gazette"))
        assertEquals(WidgetStyle.CARNET, WidgetStyle.of("inconnu"))
    }

    @Test
    fun everyStyleKeyIsUniqueAndKnownToTheGeneratedColours() {
        assertEquals(WidgetStyle.values().size, WidgetStyle.values().map { it.key }.toSet().size)
        WidgetStyle.values().forEach { style ->
            assertNotNull(style.key, WidgetLookData.colors(style.key, dark = false))
            assertNotNull(style.key, WidgetLookData.colors(style.key, dark = true))
        }
        assertNull(WidgetLookData.colors("inconnu", dark = false))
    }

    @Test
    fun theColourRolesFollowTheOrderOfTheGeneratedFile() {
        assertEquals(WidgetLookData.ROLES, WidgetRole.values().map { it.key })
    }

    @Test
    fun everyStyleHasAnOpaqueColourForEveryRoleInBothModes() {
        WidgetStyle.values().forEach { style ->
            listOf(false, true).forEach { dark ->
                val colors = WidgetLookData.colors(style.key, dark)!!
                assertEquals("${style.key} dark=$dark", WidgetRole.values().size, colors.size)
                colors.forEach { assertEquals(0xFF, (it ushr 24) and 0xFF) }
            }
        }
    }

    @Test
    fun theNotebookKeepsItsOriginalPaperAndInkOnWidgets() {
        val light = WidgetLookData.colors("carnet", dark = false)!!
        assertEquals(0xFFF2EDE2.toInt(), light[WidgetRole.PAPER.ordinal])
        assertEquals(0xFF1C2733.toInt(), light[WidgetRole.INK.ordinal])
        assertEquals(0xFFAC4336.toInt(), light[WidgetRole.MARGIN.ordinal])
        assertEquals(0xFFE8E0CE.toInt(), light[WidgetRole.PANEL.ordinal])
        val dark = WidgetLookData.colors("carnet", dark = true)!!
        assertEquals(0xFF131920.toInt(), dark[WidgetRole.PAPER.ordinal])
        assertEquals(0xFFE0715F.toInt(), dark[WidgetRole.MARGIN.ordinal])
    }

    @Test
    fun theNotebookKeepsItsOriginalShape() {
        val frame = WidgetStyle.CARNET.frame
        assertEquals(16, frame.cornerDp)
        assertEquals(4, frame.barDp)
        assertEquals(3, frame.miniBarDp)
        assertEquals(0, frame.borderDp)
        assertEquals(0, frame.topRuleHeightDp())
        assertEquals(0, frame.paddingExtraDp)
        assertNull(WidgetStyle.CARNET.faces.family(Face.BODY))
        assertNull(WidgetStyle.CARNET.faces.family(Face.FIGURE))
        assertNull(WidgetStyle.CARNET.faces.family(Face.CAPS))
        assertEquals(WidgetRole.LINE, WidgetStyle.CARNET.rule.role)
        assertEquals(1, WidgetStyle.CARNET.rule.thicknessDp)
    }

    @Test
    fun aWidgetOnlyAsksForSystemFontFamiliesNeverAHostedFont() {
        WidgetStyle.values().forEach { style ->
            style.faces.names().forEach { name ->
                assertTrue("${style.key} : « $name » n'est pas une famille du système", name in Faces.SYSTEM_FAMILIES)
            }
        }
    }

    @Test
    fun theFiveStylesDoNotLookAlike() {
        val shapes = WidgetStyle.values().map { s -> listOf(s.frame.cornerDp, s.frame.borderDp, s.frame.barDp, s.frame.topRuleDp) }
        assertEquals(shapes.size, shapes.toSet().size)
        assertEquals("monospace", WidgetStyle.CONSOLE.faces.family(Face.FIGURE))
        assertEquals("serif", WidgetStyle.GAZETTE.faces.family(Face.BODY))
        assertEquals("sans-serif-light", WidgetStyle.CIEL.faces.family(Face.FIGURE))
        assertEquals("sans-serif-medium", WidgetStyle.LISIBLE.faces.family(Face.BODY))
    }

    @Test
    fun theGazetteHasSquareCornersAndADoubleRule() {
        val frame = WidgetStyle.GAZETTE.frame
        assertEquals(0, frame.cornerDp)
        assertTrue(frame.doubleTopRule)
        assertEquals(frame.topRuleDp + FrameShape.DOUBLE_GAP_DP + FrameShape.DOUBLE_THIN_DP, frame.topRuleHeightDp())
    }

    @Test
    fun aSingleTopRuleIsJustItsThickness() {
        assertEquals(2, WidgetStyle.CONSOLE.frame.topRuleHeightDp())
        assertEquals(0, WidgetStyle.CIEL.frame.topRuleHeightDp())
    }

    @Test
    fun theFrameTakesRoomFromTheContentOnEverySide() {
        // Le carnet : la marge seule, a gauche. La console : son cadre des deux cotes et son filet en haut.
        assertEquals(4, WidgetStyle.CARNET.frame.insetX(compact = false))
        assertEquals(3, WidgetStyle.CARNET.frame.insetX(compact = true))
        assertEquals(0, WidgetStyle.CARNET.frame.insetY())
        assertEquals(2, WidgetStyle.CONSOLE.frame.insetX(compact = false))
        assertEquals(2 + 2, WidgetStyle.CONSOLE.frame.insetY())
        // Le lisible : un cadre de 3 dp de chaque cote. Le ciel : quatre dp de marge en plus, de chaque cote.
        assertEquals(6, WidgetStyle.LISIBLE.frame.insetX(compact = false))
        assertEquals(6, WidgetStyle.LISIBLE.frame.insetY())
        assertEquals(8, WidgetStyle.CIEL.frame.insetX(compact = false))
        assertEquals(8, WidgetStyle.CIEL.frame.insetY())
    }

    @Test
    fun aCornerNeverTurnsASmallWidgetIntoADisc() {
        // Le ciel arrondit a 28 dp : sur une vignette de 57 dp, un tiers du petit cote seulement.
        assertEquals(17, WidgetStyle.CIEL.frame.cornerFor(57f, 57f))
        assertEquals(28, WidgetStyle.CIEL.frame.cornerFor(300f, 200f))
        assertEquals(28, WidgetStyle.CIEL.frame.cornerFor(110f, 400f))
        // Le carnet garde ses 16 dp partout ou il les avait (les cases de 54 dp et plus).
        assertEquals(16, WidgetStyle.CARNET.frame.cornerFor(57f, 57f))
        assertEquals(16, WidgetStyle.CARNET.frame.cornerFor(300f, 200f))
        // Un angle droit reste droit.
        assertEquals(0, WidgetStyle.GAZETTE.frame.cornerFor(57f, 57f))
        // Une taille nulle ne donne pas un rayon negatif.
        assertEquals(0, WidgetStyle.CIEL.frame.cornerFor(0f, 0f))
    }

    @Test
    fun theSoftStyleHasNoRuleOnlyRoomAndThePillCarriesTheModelLine() {
        assertNull(WidgetStyle.CIEL.rule.role)
        assertTrue(WidgetStyle.CIEL.pill)
        assertFalse(WidgetStyle.CARNET.pill)
        assertFalse(WidgetStyle.CIEL.upperCaps)
        assertFalse(WidgetStyle.LISIBLE.upperCaps)
        assertTrue(WidgetStyle.GAZETTE.upperCaps)
    }

    @Test
    fun theChartTakesItsLineFromTheStyle() {
        assertEquals(WidgetRole.INK, WidgetStyle.CARNET.chart.lineRole)
        assertEquals(WidgetRole.MARGIN, WidgetStyle.CONSOLE.chart.lineRole)
        assertTrue(WidgetStyle.CONSOLE.chart.grid)
        assertTrue(WidgetStyle.LISIBLE.chart.markers)
        assertEquals(0, WidgetStyle.GAZETTE.chart.shadeAlpha)
        WidgetStyle.values().forEach { assertTrue(it.chart.shadeAlpha in 0..255) }
    }

    @Test
    fun aFontNeverSaysALetterIsNarrowerThanTheNotebookFontDoes() {
        // Mieux vaut surestimer les largeurs : un texte qui tient avec de la marge n'est jamais coupe.
        val base = WidgetStyle.CARNET.metrics
        WidgetStyle.values().forEach { style ->
            assertTrue(style.key, style.metrics.digitEm >= base.digitEm)
            assertTrue(style.key, style.metrics.nameEm >= base.nameEm)
            assertTrue(style.key, style.metrics.modelEm >= base.modelEm)
        }
    }

    @Test
    fun theAppThemeIsReadAsTheAppWritesIt() {
        assertEquals(AppTheme.LIGHT, AppTheme.of("light"))
        assertEquals(AppTheme.DARK, AppTheme.of("dark"))
        assertEquals(AppTheme.AUTO, AppTheme.of("auto"))
        assertEquals(AppTheme.AUTO, AppTheme.of(null))
        assertEquals(AppTheme.AUTO, AppTheme.of("sombre"))
    }

    @Test
    fun theAppLookIsTheNotebookFollowingThePhoneUntilThePageSaysOtherwise() {
        assertEquals(AppLook(WidgetStyle.CARNET, AppTheme.AUTO), AppLook.parse(null, null))
        assertEquals(AppLook(WidgetStyle.CIEL, AppTheme.DARK), AppLook.parse("ciel", "dark"))
        assertEquals(AppLook(WidgetStyle.CARNET, AppTheme.LIGHT), AppLook.parse("inconnu", "light"))
    }

    @Test
    fun aWidgetWithoutItsOwnChoiceFollowsTheApp() {
        assertEquals(WidgetMode.FOLLOW_PHONE, modeOf(WidgetTheme.AUTO, AppTheme.AUTO))
        assertEquals(WidgetMode.LIGHT, modeOf(WidgetTheme.AUTO, AppTheme.LIGHT))
        assertEquals(WidgetMode.DARK, modeOf(WidgetTheme.AUTO, AppTheme.DARK))
    }

    @Test
    fun aWidgetWithItsOwnChoiceKeepsItWhateverTheAppSays() {
        AppTheme.values().forEach { app ->
            assertEquals(WidgetMode.LIGHT, modeOf(WidgetTheme.LIGHT, app))
            assertEquals(WidgetMode.DARK, modeOf(WidgetTheme.DARK, app))
        }
    }

    @Test
    fun theModeIsDarkWhenChosenOrWhenThePhoneIsAtNightAndTheWidgetFollowsIt() {
        assertTrue(WidgetMode.DARK.isDark(night = false))
        assertFalse(WidgetMode.LIGHT.isDark(night = true))
        assertTrue(WidgetMode.FOLLOW_PHONE.isDark(night = true))
        assertFalse(WidgetMode.FOLLOW_PHONE.isDark(night = false))
    }

    @Test
    fun theColoursOfAStyleFollowTheRolesInBothModes() {
        WidgetStyle.values().forEach { style ->
            listOf(false, true).forEach { dark ->
                assertEquals("${style.key} $dark", WidgetRole.values().size, style.colors(dark).size)
            }
        }
    }

    @Test
    fun aMarginNeverSharesTheSheetEdgeWithAFrameOrATopRule() {
        WidgetStyle.values().forEach { style ->
            val f = style.frame
            assertFalse(style.key, f.barDp > 0 && (f.borderDp > 0 || f.topRuleDp > 0))
            assertEquals(style.key, f.barDp > 0, f.miniBarDp > 0)
        }
        // Les combinaisons que le dessin de la feuille ne sait pas faire sont refusees a la construction.
        assertFails { FrameShape(cornerDp = 4, barDp = 4, miniBarDp = 3, borderDp = 1) }
        assertFails { FrameShape(cornerDp = 4, barDp = 4, miniBarDp = 3, topRuleDp = 2) }
        assertFails { FrameShape(cornerDp = 4, barDp = 4, miniBarDp = 0) }
        assertFails { FrameShape(cornerDp = 4, doubleTopRule = true) }
        assertFails { FrameShape(cornerDp = -1) }
    }

    @Test
    fun theSizeTiersLoseWhatTheFrameTakesMoreThanTheNotebook() {
        // Le carnet est la reference des paliers : il ne perd rien.
        assertEquals(0, WidgetStyle.CARNET.frame.lossX())
        assertEquals(0, WidgetStyle.CARNET.frame.lossY())
        // Console : cadre de 1 dp (2 dp de large au total, contre 4 pour la marge) et filet de 2 dp en haut et 1 dp de cadre en bas.
        assertEquals(-2, WidgetStyle.CONSOLE.frame.lossX())
        assertEquals(4, WidgetStyle.CONSOLE.frame.lossY())
        // Gazette : ni marge ni cadre (4 dp de gagnes), un double filet de 6 dp.
        assertEquals(-4, WidgetStyle.GAZETTE.frame.lossX())
        assertEquals(6, WidgetStyle.GAZETTE.frame.lossY())
        // Ciel : 4 dp de marge en plus de chaque cote.
        assertEquals(4, WidgetStyle.CIEL.frame.lossX())
        assertEquals(8, WidgetStyle.CIEL.frame.lossY())
        // Lisible : cadre de 3 dp (6 dp au total).
        assertEquals(2, WidgetStyle.LISIBLE.frame.lossX())
        assertEquals(6, WidgetStyle.LISIBLE.frame.lossY())
    }

    private fun assertFails(block: () -> Unit) {
        try {
            block()
        } catch (e: IllegalArgumentException) {
            return
        }
        throw AssertionError("une combinaison impossible a ete acceptee")
    }
}
