package fr.releve.meteo

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Ce que dit le fichier de construction (build.gradle.kts) sur le niveau d'API et la signature : des regles
 * que Google Play impose ou que la securite exige, et qu'un changement fait trop vite casserait sans bruit.
 */
class BuildPolicyTest {
    private val build: String = File("build.gradle.kts").readText()

    private fun number(name: String): Int = Regex("\\b$name = (\\d+)").find(build)!!.groupValues[1].toInt()

    /**
     * Depuis le 31 aout 2026, Google Play n'accepte plus de nouvelle application ni de mise a jour qui vise
     * un niveau d'API inferieur a 36 (Android 16). A relever quand Google releve son exigence.
     */
    @Test
    fun theAppTargetsTheApiLevelGooglePlayAsks() {
        assertTrue("targetSdk = ${number("targetSdk")}", number("targetSdk") >= 36)
        assertTrue("compileSdk doit etre au moins targetSdk", number("compileSdk") >= number("targetSdk"))
    }

    /**
     * La cle d'envoi du Play Store est un secret : elle se lit dans l'environnement (la CI la decode d'un secret
     * GitHub), jamais dans le depot. Le seul mot de passe ecrit est celui, public, de la cle de debug.
     */
    @Test
    fun theUploadKeyComesFromTheEnvironmentNeverFromTheRepository() {
        for (variable in listOf("RELEVE_UPLOAD_KEYSTORE", "RELEVE_UPLOAD_STORE_PASSWORD", "RELEVE_UPLOAD_KEY_ALIAS", "RELEVE_UPLOAD_KEY_PASSWORD")) {
            assertTrue("$variable doit etre lue dans l'environnement", build.contains("System.getenv(\"$variable\")"))
        }
        val literalPasswords = Regex("(storePassword|keyPassword) = \"([^\"]*)\"").findAll(build).map { it.groupValues[2] }.toList()
        assertEquals("seuls les mots de passe de la cle de debug sont ecrits", listOf("android", "android"), literalPasswords)
    }

    /** Sans cle d'envoi, le paquet reste non signe : jamais signe par la cle de debug, que Google Play refuse. */
    @Test
    fun theReleaseIsNeverSignedWithTheDebugKey() {
        val release = Regex("release \\{[^}]*\\}", RegexOption.DOT_MATCHES_ALL).find(build)?.value ?: ""
        assertTrue("le bloc release existe", release.isNotEmpty())
        assertTrue("la signature de release est celle de la cle d'envoi", release.contains("findByName(\"upload\")"))
        assertTrue("la cle de debug ne signe pas la release", !release.contains("debug"))
    }
}
