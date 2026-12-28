package fr.releve.meteo

import org.junit.Assert.assertEquals
import org.junit.Test

/**
 * La variante « direct » est l'APK de GitHub : c'est la seule qui dit a la page de proposer des mises a
 * jour par un lien (src/domain/apkUpdate.ts).
 */
class ChannelTest {
    @Test
    fun theDirectVariantSaysDirect() {
        assertEquals("direct", BuildConfig.CHANNEL)
    }
}
