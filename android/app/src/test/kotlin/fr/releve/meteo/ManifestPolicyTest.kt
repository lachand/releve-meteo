package fr.releve.meteo

import java.io.File
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Le manifeste dit ce que l'application demande a Android et au Play Store. Ces essais lisent le fichier
 * lui-meme : une ligne retiree ou ajoutee par megarde change le comportement sur un appareil, ou la
 * publication, sans qu'aucun autre essai ne s'en apercoive.
 */
class ManifestPolicyTest {
    private val manifest: String = File("src/main/AndroidManifest.xml").readText()

    @Test
    fun theManifestIsFound() {
        assertTrue(manifest.contains("<manifest"))
    }

    /**
     * Pour une application qui vise Android 12 ou plus, la position precise ne se demande qu'avec la position
     * approximative : seule, la demande est ignoree sur certaines versions (documentation Android, « User can
     * grant only approximate location »), et l'utilisateur ne peut pas choisir « approximative ».
     */
    @Test
    fun preciseLocationIsAlwaysDeclaredWithApproximateLocation() {
        assertTrue(manifest.contains("android.permission.ACCESS_FINE_LOCATION"))
        assertTrue(manifest.contains("android.permission.ACCESS_COARSE_LOCATION"))
    }

    /** Le retour d'Android 16 (retour predictif) ne passe plus par onBackPressed : la coque s'y inscrit. */
    @Test
    fun predictiveBackIsOptedIn() {
        assertTrue(manifest.contains("android:enableOnBackInvokedCallback=\"true\""))
    }

    /** Un redimensionnement (fenetres multiples, pliable, tablette) ne doit pas recharger la page. */
    @Test
    fun theMainActivityHandlesResizesWithoutRecreation() {
        for (change in listOf("orientation", "screenSize", "smallestScreenSize", "screenLayout", "keyboardHidden", "uiMode")) {
            assertTrue("configChanges doit contenir $change", Regex("configChanges=\"[^\"]*\\b$change\\b").containsMatchIn(manifest))
        }
    }

    /** Google Play restreint cette autorisation, et l'application n'installe rien : elle ouvre un lien. */
    @Test
    fun theAppNeverAsksToInstallPackages() {
        assertFalse(manifest.contains("REQUEST_INSTALL_PACKAGES"))
    }

    @Test
    fun trafficIsEncryptedAndTheBackupIsOff() {
        assertTrue(manifest.contains("android:usesCleartextTraffic=\"false\""))
        assertTrue(manifest.contains("android:allowBackup=\"false\""))
    }

    /**
     * Rien ne part dans une sauvegarde Google ni dans un transfert d'appareil a appareil : lieux, reglages et
     * historique restent sur le telephone (la sauvegarde en fichier de l'application est celle de l'utilisateur).
     * Android 12 deprecie `allowBackup` seul : les regles disent la meme chose explicitement, pour la sauvegarde
     * et pour le transfert, et n'incluent rien.
     */
    @Test
    fun noBackupAndNoDeviceTransferLeavesThePhone() {
        assertTrue(manifest.contains("android:dataExtractionRules=\"@xml/data_extraction_rules\""))
        // Android 11 et avant ne lisent pas ces regles : `allowBackup` seul les couvre, et le lint demande de le dire aussi ici.
        assertTrue(manifest.contains("android:fullBackupContent=\"false\""))
        val rules = File("src/main/res/xml/data_extraction_rules.xml").readText()
        assertTrue(rules.contains("<cloud-backup>"))
        assertTrue(rules.contains("<device-transfer>"))
        assertFalse("une regle d'inclusion rouvrirait la sauvegarde", rules.contains("<include"))
        for (domain in listOf("root", "file", "database", "sharedpref", "external")) {
            assertEquals("chaque section exclut le domaine $domain", 2, Regex("<exclude domain=\"$domain\"").findAll(rules).count())
        }
    }

    @Test
    fun nothingIsDebuggableFromTheManifest() {
        assertFalse(manifest.contains("android:debuggable"))
    }

    /** Les seules autorisations : ce que la fiche du Play Store et la page de confidentialite annoncent. */
    @Test
    fun thePermissionsAreTheOnesTheStoreListingSays() {
        val declared =
            Regex("<uses-permission android:name=\"([^\"]+)\"").findAll(manifest).map { it.groupValues[1] }.toSet()
        val expected =
            setOf(
                "android.permission.INTERNET",
                "android.permission.ACCESS_NETWORK_STATE",
                "android.permission.ACCESS_FINE_LOCATION",
                "android.permission.ACCESS_COARSE_LOCATION",
                "android.permission.POST_NOTIFICATIONS",
            )
        assertTrue("autorisations inattendues : ${declared - expected}", declared == expected)
    }
}
