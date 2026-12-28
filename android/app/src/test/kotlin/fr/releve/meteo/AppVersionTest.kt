package fr.releve.meteo

import org.junit.Assert.assertEquals
import org.junit.Test

class AppVersionTest {
    @Test
    fun theVersionIsTheJsonThePageReads() {
        assertEquals(
            """{"versionCode":12,"versionName":"0.1.12","channel":"direct"}""",
            AppVersion.json(12, "0.1.12", "direct"),
        )
    }

    @Test
    fun theChannelIsWhatTheBuildSays() {
        assertEquals(
            """{"versionCode":12,"versionName":"0.1.12","channel":"play"}""",
            AppVersion.json(12, "0.1.12", "play"),
        )
    }

    @Test
    fun aMissingNameIsAnEmptyString() {
        assertEquals(
            """{"versionCode":12,"versionName":"","channel":"direct"}""",
            AppVersion.json(12, null, "direct"),
        )
    }

    @Test
    fun theCodeStaysAnIntegerNumber() {
        assertEquals(
            """{"versionCode":2100000000,"versionName":"0.1.2100000000","channel":"direct"}""",
            AppVersion.json(2_100_000_000L, "0.1.2100000000", "direct"),
        )
    }

    @Test
    fun aQuoteInTheNameIsEscaped() {
        assertEquals(
            """{"versionCode":1,"versionName":"a\"b","channel":"direct"}""",
            AppVersion.json(1, "a\"b", "direct"),
        )
    }
}
