package fr.releve.meteo

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.long
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

/**
 * La version que l'application dit a la page est celle du paquet installe, et son nom suit la regle des
 * notes de la publication (« 0.1.<numero> » pour le numero de version) : un APK dont le nom ne suivrait
 * pas le numero ferait proposer sans fin une mise a jour deja installee (scripts/apk-notes.sh la controle
 * aussi avant de publier).
 */
@RunWith(AndroidJUnit4::class)
class InstalledVersionTest {
    private val context: Context = ApplicationProvider.getApplicationContext()

    @Test
    fun theBridgeSaysTheVersionTheManifestCarries() {
        val said = Json.parseToJsonElement(AppVersion.read(context)).jsonObject
        val code = said.getValue("versionCode").jsonPrimitive.long
        val name = said.getValue("versionName").jsonPrimitive.content
        assertTrue("numero de version : $code", code >= 1)
        assertEquals("0.1.$code", name)
    }
}
