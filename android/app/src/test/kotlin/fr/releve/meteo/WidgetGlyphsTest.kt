package fr.releve.meteo

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetGlyphsTest {
    private val drawables = File("src/main/res/drawable")

    @Test
    fun everyIconTheWidgetCanReceiveHasLayers() {
        assertEquals(10, WidgetGlyphs.NAMES.size)
        WidgetGlyphs.NAMES.forEach { name ->
            val layers = WidgetGlyphs.layers(name)
            assertNotNull(name, layers)
            assertTrue(name, layers!!.isNotEmpty())
        }
    }

    @Test
    fun anUnknownOrAbsentIconShowsNothing() {
        assertNull(WidgetGlyphs.layers(null))
        assertNull(WidgetGlyphs.layers(""))
        assertNull(WidgetGlyphs.layers("tornado"))
        assertNull(WidgetGlyphs.layers("Clear"))
    }

    @Test
    fun theIconsAreTheOnesTheWebPageNames() {
        // src/widget/icon.ts : le type WidgetIconName.
        val source = File("../../src/widget/icon.ts").readText()
        val union = Regex("export type WidgetIconName =([^;]*);").find(source)!!.groupValues[1]
        val names = Regex("'([A-Za-z]+)'").findAll(union).map { it.groupValues[1] }.toList()
        assertEquals(names.sorted(), WidgetGlyphs.NAMES.sorted())
    }

    @Test
    fun theLastLayerOfASolidIconOrItsOutlineIsInkOrATint() {
        // Un nuage : son remplissage, puis son trait d'encre par-dessus, jamais l'inverse.
        WidgetGlyphs.NAMES.forEach { name ->
            val layers = WidgetGlyphs.layers(name)!!
            layers.forEachIndexed { index, layer ->
                val file = drawables.resolve(resName(layer.drawable) + ".xml").readText()
                if (resName(layer.drawable).endsWith("_line")) {
                    assertEquals("$name : un trait d'encre", WidgetRole.INK, layer.role)
                    assertTrue("$name : le trait est peint apres son remplissage", index > 0)
                    assertTrue(file.contains("strokeColor"))
                }
                if (resName(layer.drawable).endsWith("_fill")) {
                    assertTrue(file.contains("fillColor"))
                }
            }
        }
    }

    @Test
    fun aFilledLayerIsFollowedByItsOwnOutline() {
        WidgetGlyphs.NAMES.forEach { name ->
            val names = WidgetGlyphs.layers(name)!!.map { resName(it.drawable) }
            names.forEachIndexed { i, n ->
                if (n.endsWith("_fill")) {
                    assertEquals("$name : $n", n.removeSuffix("_fill") + "_line", names.getOrNull(i + 1))
                }
            }
        }
    }

    @Test
    fun everyLayerIsOneColourSoThatTheTintFillsIt() {
        // Une couche teintee prend la couleur du role partout ou elle dessine : tout y est noir opaque.
        val files = drawables.listFiles { f -> f.name.startsWith("wg_") }!!
        assertTrue(files.size >= 25)
        files.forEach { file ->
            val text = file.readText()
            val colours = Regex("(?:fillColor|strokeColor)=\"(#[0-9A-Fa-f]+)\"").findAll(text).map { it.groupValues[1] }.toSet()
            assertEquals(file.name, setOf("#FF000000"), colours)
            assertTrue(file.name, text.contains("android:viewportWidth=\"32\"") && text.contains("android:viewportHeight=\"32\""))
        }
    }

    @Test
    fun everyGlyphFileIsUsedByAnIcon() {
        val used = WidgetGlyphs.NAMES.flatMap { WidgetGlyphs.layers(it)!! }.map { resName(it.drawable) }.toSet()
        val files = drawables.listFiles { f -> f.name.startsWith("wg_") }!!.map { it.name.removeSuffix(".xml") }.toSet()
        assertEquals(files, used)
    }

    @Test
    fun theOldFlatIconsAreGone() {
        assertTrue(drawables.listFiles { f -> f.name.startsWith("ic_w_") }!!.isEmpty())
    }

    @Test
    fun theThunderstormHasADarkCloudAnEmblemAndTwoDrops() {
        val roles = WidgetGlyphs.layers("thunder")!!.map { it.role }
        assertEquals(WidgetRole.CLOUD_DARK, roles.first())
        assertTrue(WidgetRole.BOLT in roles)
        assertEquals(WidgetRole.DROP, roles.last())
    }

    @Test
    fun theSkyIsPaintedBeforeTheCloudThatHidesIt() {
        listOf("partly", "partlyNight").forEach { name ->
            val layers = WidgetGlyphs.layers(name)!!
            val sky = layers.indexOfFirst { it.role == WidgetRole.SUN || it.role == WidgetRole.MOON }
            val cloud = layers.indexOfFirst { it.role == WidgetRole.CLOUD }
            assertTrue(name, sky in 0 until cloud)
        }
    }

    /** Le nom de fichier d'un dessin, lu dans la classe R par reflexion (les identifiants sont des entiers). */
    private fun resName(id: Int): String =
        R.drawable::class.java.fields.first { it.getInt(null) == id }.name
}
