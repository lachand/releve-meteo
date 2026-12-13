package fr.releve.meteo

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import java.io.File
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/**
 * Remettre un fichier a l'utilisateur : le fichier que la page envoie est range dans le cache de
 * l'application, et l'application choisie dans la feuille de partage le lit par le FileProvider
 * declare dans le manifeste (ce que seul un appareil verifie : adresse, chemins, droit de lecture).
 */
@RunWith(AndroidJUnit4::class)
class StagedFileTest {
    private val context: Context = ApplicationProvider.getApplicationContext()
    private val directory = File(context.cacheDir, "shared")

    // La signature d'un fichier PNG, en base 64 : de l'octet brut, pas du texte.
    private val signature = byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
    private val signatureBase64 = "iVBORw0KGgo="

    @Before
    fun before() {
        directory.deleteRecursively()
    }

    @After
    fun after() {
        directory.deleteRecursively()
    }

    @Test
    fun theContentIsWrittenUnderASafeNameInTheCache() {
        val file = SharedFiles.stage(context, "../releve.png", signatureBase64)
        assertNotNull(file)
        assertEquals("releve.png", file!!.name)
        assertEquals(directory.canonicalPath, file.parentFile!!.canonicalPath)
        assertArrayEquals(signature, file.readBytes())
    }

    @Test
    fun aBrokenContentLeavesNothingBehind() {
        assertNull(SharedFiles.stage(context, "releve.png", "pas du base 64 !"))
        assertFalse(File(directory, "releve.png").exists())
    }

    @Test
    fun onlyTheFiveNewestFilesAreKept() {
        for (index in 0..6) {
            val file = SharedFiles.stage(context, "f$index.png", signatureBase64)
            // Les dates du systeme de fichiers sont grossieres : l'ordre est fixe a la main.
            file!!.setLastModified(1_000_000L + index * 10_000L)
        }
        assertEquals(listOf("f2.png", "f3.png", "f4.png", "f5.png", "f6.png"), directory.list()!!.sorted())
    }

    @Test
    fun theOtherApplicationReadsTheFileThroughTheProvider() {
        val file = SharedFiles.stage(context, "releve.png", signatureBase64)!!
        val uri = SharedFiles.uriOf(context, file)
        assertEquals("fr.releve.meteo.files", uri.authority)
        val read = context.contentResolver.openInputStream(uri)!!.use { it.readBytes() }
        assertArrayEquals(signature, read)
    }

    @Suppress("DEPRECATION")
    @Test
    fun theShareSheetCarriesTheFileItsTypeAndTheReadGrant() {
        val file = SharedFiles.stage(context, "releve.png", signatureBase64)!!
        val chooser = SharedFiles.chooser(context, file, "image/png", "Lyon")
        assertEquals(Intent.ACTION_CHOOSER, chooser.action)
        val send = chooser.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)!!
        assertEquals(Intent.ACTION_SEND, send.action)
        assertEquals("image/png", send.type)
        assertEquals(SharedFiles.uriOf(context, file), send.getParcelableExtra<Uri>(Intent.EXTRA_STREAM))
        assertEquals("Lyon", send.getStringExtra(Intent.EXTRA_SUBJECT))
        assertTrue(send.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION != 0)
    }

    @Suppress("DEPRECATION")
    @Test
    fun anUnknownTypeIsDeclaredNeutral() {
        val file = SharedFiles.stage(context, "releve.bin", signatureBase64)!!
        val chooser = SharedFiles.chooser(context, file, "text/html", "Lyon")
        val send = chooser.getParcelableExtra<Intent>(Intent.EXTRA_INTENT)!!
        assertEquals("application/octet-stream", send.type)
    }
}
