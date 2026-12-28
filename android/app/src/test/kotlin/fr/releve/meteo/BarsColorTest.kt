package fr.releve.meteo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class BarsColorTest {
    @Test
    fun anOpaqueColorIsReadFromSixHexadecimalDigits() {
        assertEquals(0xFFF2EDE2.toInt(), BarsColor.parse("#F2EDE2"))
        assertEquals(0xFF131920.toInt(), BarsColor.parse("#131920"))
        assertEquals(0xFF000000.toInt(), BarsColor.parse("#000000"))
        assertEquals(0xFFFFFFFF.toInt(), BarsColor.parse("#FFFFFF"))
    }

    @Test
    fun lowercaseAndUppercaseDigitsAreTheSame() {
        assertEquals(0xFFABCDEF.toInt(), BarsColor.parse("#abcdef"))
        assertEquals(BarsColor.parse("#abcdef"), BarsColor.parse("#ABCDEF"))
    }

    @Test
    fun anythingElseIsRefused() {
        val refused =
            listOf(
                "",
                "F2EDE2",
                "#F2EDE",
                "#F2EDE2F",
                "#80F2EDE2",
                "#GGGGGG",
                " #F2EDE2",
                "#F2EDE2 ",
                "#F2EDE2\n",
                "rgb(242, 237, 226)",
                "red",
                "#F2 DE2",
            )
        for (text in refused) {
            assertNull("\"$text\" doit etre refuse", BarsColor.parse(text))
        }
    }

    @Test
    fun theLightPaperNeedsDarkIconsAndTheDarkOneLightIcons() {
        assertTrue(BarsColor.isLight(0xFFF2EDE2.toInt()))
        assertFalse(BarsColor.isLight(0xFF131920.toInt()))
    }

    @Test
    fun theExtremesAreClassifiedAsExpected() {
        assertTrue(BarsColor.isLight(0xFFFFFFFF.toInt()))
        assertFalse(BarsColor.isLight(0xFF000000.toInt()))
    }

    @Test
    fun theAlphaChannelIsIgnored() {
        assertEquals(BarsColor.isLight(0xFFF2EDE2.toInt()), BarsColor.isLight(0x00F2EDE2))
        assertEquals(BarsColor.isLight(0xFF131920.toInt()), BarsColor.isLight(0x00131920))
    }

    @Test
    fun aMidGrayFollowsTheContrastCrossover() {
        // Le gris ou le noir et le blanc donnent le meme contraste (luminance relative 0,179) est a peu pres #777777.
        assertTrue(BarsColor.isLight(0xFF808080.toInt()))
        assertFalse(BarsColor.isLight(0xFF6E6E6E.toInt()))
    }
}
