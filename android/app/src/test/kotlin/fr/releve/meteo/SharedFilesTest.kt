package fr.releve.meteo

import java.util.Base64
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class SharedFilesTest {
    @Test
    fun aPlainNameIsKept() {
        assertEquals("releve-fiabilite-lyon-2026-09-28.png", SharedFiles.safeName("releve-fiabilite-lyon-2026-09-28.png"))
        assertEquals("releve-sauvegarde-2026-12-13.json", SharedFiles.safeName("releve-sauvegarde-2026-12-13.json"))
    }

    @Test
    fun aNameLosesItsFolders() {
        assertEquals("passwd", SharedFiles.safeName("../../etc/passwd"))
        assertEquals("x.png", SharedFiles.safeName("C:\\Users\\moi\\x.png"))
    }

    @Test
    fun oddCharactersBecomeDashesAndAHiddenNameIsNotHidden() {
        assertEquals("c-.json", SharedFiles.safeName("a b/ c?.json"))
        assertEquals("hidden", SharedFiles.safeName(".hidden"))
        assertEquals("Relev-.png", SharedFiles.safeName("Relev\u00e9.png"))
    }

    @Test
    fun anEmptyNameBecomesTheDefault() {
        assertEquals("releve", SharedFiles.safeName(""))
        assertEquals("releve", SharedFiles.safeName(".."))
        assertEquals("releve", SharedFiles.safeName("///"))
        assertEquals("releve", SharedFiles.safeName("???"))
    }

    @Test
    fun aLongNameIsCut() {
        assertEquals(80, SharedFiles.safeName("a".repeat(200)).length)
    }

    @Test
    fun onlyTheTypesThePageMakesAreDeclared() {
        assertEquals("image/png", SharedFiles.mimeFor("image/png"))
        assertEquals("application/json", SharedFiles.mimeFor("application/json"))
        assertEquals("text/csv", SharedFiles.mimeFor("text/csv"))
        assertEquals("application/octet-stream", SharedFiles.mimeFor("text/html"))
        assertEquals("application/octet-stream", SharedFiles.mimeFor(""))
    }

    @Test
    fun theContentIsDecodedByteForByte() {
        // La signature d'un fichier PNG : de l'octet brut, pas du texte (le meme test existe cote page).
        val signature = byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)
        assertArrayEquals(signature, SharedFiles.decode("iVBORw0KGgo="))
    }

    @Test
    fun anEmptyOrBrokenContentIsRefused() {
        assertNull(SharedFiles.decode(""))
        assertNull(SharedFiles.decode("pas du base 64 !"))
        assertNull(SharedFiles.decode("===="))
    }

    @Test
    fun aContentLongerThanTheLimitIsNotEvenDecoded() {
        assertNull(SharedFiles.decode("A".repeat(SharedFiles.MAX_BYTES / 3 * 4 + 8)))
    }

    @Test
    fun theBiggestContentIsKeptAndOneByteMoreIsRefused() {
        val biggest = Base64.getEncoder().encodeToString(ByteArray(SharedFiles.MAX_BYTES) { 1 })
        assertEquals(SharedFiles.MAX_BYTES, SharedFiles.decode(biggest)?.size)
        // Un octet de plus passe le controle de longueur du texte, puis est refuse une fois decode.
        val tooBig = Base64.getEncoder().encodeToString(ByteArray(SharedFiles.MAX_BYTES + 1) { 1 })
        assertNull(SharedFiles.decode(tooBig))
    }
}
