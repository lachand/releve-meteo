package fr.releve.meteo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Test

/**
 * La variante « play » est celle de Google Play : Google Play interdit a une application de se mettre
 * a jour par une autre voie, donc cette variante ne doit jamais dire « direct » a la page, qui ne
 * propose des fichiers a telecharger que pour ce canal-la.
 */
class ChannelTest {
    @Test
    fun thePlayVariantSaysPlay() {
        assertEquals("play", BuildConfig.CHANNEL)
    }

    @Test
    fun thePlayVariantNeverTellsThePageItIsDirect() {
        assertFalse(AppVersion.json(1, "0.1.1", BuildConfig.CHANNEL).contains("\"direct\""))
    }
}
