package fr.releve.meteo

import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File
import java.io.IOException
import java.util.Base64

/**
 * Remettre a l'utilisateur un fichier que la page a fabrique (l'image du bilan, la sauvegarde, un tableau
 * CSV) : une WebView ne telecharge pas un lien `download` et n'a pas de partage de fichier, rien ne se
 * passe, sans erreur. La page envoie le contenu en base 64 par `ReleveAndroid.shareFile` ; il est range dans le
 * cache de l'application et propose par la feuille de partage d'Android (Drive, fichiers, messagerie),
 * sans autorisation de stockage : l'application choisie recoit un acces en lecture a ce seul fichier.
 */
object SharedFiles {
    private const val DIRECTORY = "shared"

    /** Fichiers gardes au plus : le plus recent est celui qu'une application receveuse est en train de lire. */
    private const val KEPT = 5

    /** Au-dela, ce n'est plus ce que la page sait fabriquer (une image : environ 100 Ko, une sauvegarde pleine : environ 2 Mo). */
    internal const val MAX_BYTES = 12 * 1024 * 1024

    private val MIME_TYPES = setOf("image/png", "application/json", "text/csv")
    private const val NEUTRAL_MIME = "application/octet-stream"
    private const val DEFAULT_NAME = "releve"
    private const val MAX_NAME = 80
    private val UNSAFE = Regex("[^A-Za-z0-9._-]+")

    /** Le nom ecrit sur le disque : ni dossier, ni caractere douteux, ni nom cache, jamais vide. */
    internal fun safeName(name: String): String {
        val last = name.substringAfterLast('/').substringAfterLast('\\')
        val cleaned = last.replace(UNSAFE, "-").take(MAX_NAME).trim('-', '.')
        return cleaned.ifEmpty { DEFAULT_NAME }
    }

    /** Le type declare a l'application receveuse : ceux que la page fabrique, sinon un type neutre. */
    internal fun mimeFor(mimeType: String): String = if (mimeType in MIME_TYPES) mimeType else NEUTRAL_MIME

    /** Le contenu envoye par la page, ou null s'il est vide, abime ou trop gros. */
    internal fun decode(base64: String): ByteArray? {
        // Une chaine plus longue que le maximum en base 64 n'est meme pas decodee.
        if (base64.isEmpty() || base64.length > MAX_BYTES / 3 * 4 + 4) return null
        return try {
            Base64.getDecoder().decode(base64).takeIf { it.isNotEmpty() && it.size <= MAX_BYTES }
        } catch (e: IllegalArgumentException) {
            null
        }
    }

    /** Ecrit le fichier dans le cache de l'application ; null si le contenu est illisible ou si le disque refuse. */
    fun stage(context: Context, name: String, base64: String): File? {
        val bytes = decode(base64) ?: return null
        val directory = File(context.cacheDir, DIRECTORY)
        return try {
            if (!directory.isDirectory && !directory.mkdirs()) return null
            prune(directory)
            File(directory, safeName(name)).also { it.writeBytes(bytes) }
        } catch (e: IOException) {
            null
        }
    }

    /** Fait de la place pour le fichier a venir : seuls les plus recents restent. */
    private fun prune(directory: File) {
        directory.listFiles()
            ?.sortedByDescending { it.lastModified() }
            ?.drop(KEPT - 1)
            ?.forEach { it.delete() }
    }

    internal fun authority(context: Context): String = "${context.packageName}.files"

    fun uriOf(context: Context, file: File): Uri = FileProvider.getUriForFile(context, authority(context), file)

    /** La feuille de partage d'Android pour ce fichier, avec un acces en lecture pour l'application choisie. */
    fun chooser(context: Context, file: File, mimeType: String, title: String): Intent {
        val uri = uriOf(context, file)
        val send =
            Intent(Intent.ACTION_SEND).apply {
                type = mimeFor(mimeType)
                putExtra(Intent.EXTRA_STREAM, uri)
                putExtra(Intent.EXTRA_SUBJECT, title)
                clipData = ClipData.newRawUri(title, uri)
                addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
            }
        return Intent.createChooser(send, title)
    }
}
