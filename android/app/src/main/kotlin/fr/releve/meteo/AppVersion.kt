package fr.releve.meteo

import android.content.Context
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.os.Build
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put

/**
 * La version installee de l'application, dite a la page par `ReleveAndroid.appVersion` : elle la compare
 * a celle de la derniere APK publiee (src/domain/apkUpdate.ts) pour proposer une mise a jour. Le numero
 * est celui que Gradle ecrit dans le manifeste (android/app/build.gradle.kts : le numero d'execution de
 * la CI, `versionName` « 0.1.<numero> »), le meme que celui que scripts/apk-notes.sh ecrit dans les
 * notes de la publication.
 *
 * Elle dit aussi le canal de distribution, celui de la variante construite (BuildConfig.CHANNEL, voir
 * android/app/build.gradle.kts) : « direct » pour l'APK de GitHub, « play » pour Google Play. La page ne
 * propose de telecharger une mise a jour que pour « direct » ; Google Play met a jour la sienne.
 */
object AppVersion {
    /**
     * Le texte lu par la page : {"versionCode":14,"versionName":"0.1.14","channel":"direct"}. Sans nom de
     * version, une chaine vide.
     */
    fun json(versionCode: Long, versionName: String?, channel: String): String =
        buildJsonObject {
            put("versionCode", versionCode)
            put("versionName", versionName.orEmpty())
            put("channel", channel)
        }.toString()

    /** La version du paquet installe, ou « {} » quand Android ne la donne pas : la page ne propose alors rien. */
    fun read(context: Context): String =
        try {
            val info = context.packageManager.getPackageInfo(context.packageName, 0)
            json(codeOf(info), info.versionName, BuildConfig.CHANNEL)
        } catch (e: PackageManager.NameNotFoundException) {
            "{}"
        }

    @Suppress("DEPRECATION")
    private fun codeOf(info: PackageInfo): Long =
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode else info.versionCode.toLong()
}
