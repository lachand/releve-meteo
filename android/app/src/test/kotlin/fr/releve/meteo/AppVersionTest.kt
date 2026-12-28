package fr.releve.meteo

import org.junit.Assert.assertEquals
import org.junit.Test

class AppVersionTest {
    @Test
    fun theVersionIsTheJsonThePageReads() {
        assertEquals("""{"versionCode":12,"versionName":"0.1.12"}""", AppVersion.json(12, "0.1.12"))
    }

    @Test
    fun aMissingNameIsAnEmptyString() {
        assertEquals("""{"versionCode":12,"versionName":""}""", AppVersion.json(12, null))
    }

    @Test
    fun theCodeStaysAnIntegerNumber() {
        assertEquals(
            """{"versionCode":2100000000,"versionName":"0.1.2100000000"}""",
            AppVersion.json(2_100_000_000L, "0.1.2100000000"),
        )
    }

    @Test
    fun aQuoteInTheNameIsEscaped() {
        assertEquals("""{"versionCode":1,"versionName":"a\"b"}""", AppVersion.json(1, "a\"b"))
    }
}
