package fr.releve.meteo

import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Build
import android.os.SystemClock
import android.provider.MediaStore
import android.util.Log
import android.view.View
import android.view.ViewGroup
import android.webkit.WebView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.json.JSONTokener
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

/**
 * Ce que les cartes en ligne persistantes (K14) demandent a la vraie WebView, et qu'aucun autre essai ne lisait.
 *
 * Sur le web, un service worker garde les tuiles. Dans l'application Android, la page est servie par
 * WebViewAssetLoader sous https://appassets.androidplatform.net sans `ServiceWorkerClient` : la WebView ne peut
 * pas lire `/sw.js` (ses requetes ne passent pas par shouldInterceptRequest), et c'est alors la page qui garde
 * les tuiles dans le Cache Storage (`PersistentTileLayer`, src/ui/mapBase.ts). Ces essais lisent, sur
 * l'emulateur, ce que cette chaine suppose : le Cache Storage existe pour l'origine de l'application, il garde
 * ses entrees quand l'activite est relancee, son quota couvre les deux caches de tuiles, et au moins un des
 * deux gardiens (le service worker ou la page) est disponible. Un rapport lisible (etat du service worker, du
 * Cache Storage, version de la WebView) est range avec les captures des widgets.
 *
 * Limites dites : le processus de l'essai est celui de l'application, donc une vraie mort du processus ne se
 * rejoue pas ici ; et aucune tuile reelle n'est lue (pas de reseau dans un essai, la page ne peut pas ouvrir
 * la carte sans prevision).
 */
@RunWith(AndroidJUnit4::class)
class WebViewStorageTest {
    @get:Rule
    val clean = CleanStorage()

    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    private fun webView(activity: MainActivity): WebView {
        val root = activity.window.decorView.findViewWithTag<View>(ROOT_TAG) as ViewGroup
        return root.getChildAt(0) as WebView
    }

    private fun waitForPage(scenario: ActivityScenario<MainActivity>) {
        val deadline = SystemClock.elapsedRealtime() + 60_000
        while (true) {
            var ready = false
            var seen: String? = null
            scenario.onActivity { activity ->
                val web = webView(activity)
                seen = "url=${web.url}, progression=${web.progress}"
                ready = web.progress == 100 && web.url?.startsWith("https://${WebAssets.HOST}/") == true
            }
            if (ready) return
            if (SystemClock.elapsedRealtime() > deadline) throw AssertionError("delai depasse : la page se charge ($seen)")
            Thread.sleep(250)
        }
    }

    /** Evalue un script dans la page et rend ce qu'il dit (la valeur JSON de sa derniere expression, `null` sinon). */
    private fun evaluate(scenario: ActivityScenario<MainActivity>, code: String): String {
        val done = CountDownLatch(1)
        val result = AtomicReference<String?>(null)
        scenario.onActivity { activity ->
            webView(activity).evaluateJavascript(code) { value ->
                result.set(value)
                done.countDown()
            }
        }
        assertTrue("script sans reponse : $code", done.await(10, TimeUnit.SECONDS))
        return result.get() ?: "null"
    }

    /**
     * Lance `body` (une fonction asynchrone de la page, qui rend un objet) et attend son resultat :
     * evaluateJavascript n'attend pas les promesses, la page range donc sa reponse dans une variable lue ensuite.
     * Une erreur de la page fait echouer l'essai avec son message.
     */
    private fun probe(scenario: ActivityScenario<MainActivity>, body: String, timeoutMs: Long = 30_000): JSONObject {
        val slot = "__releveProbe${SystemClock.elapsedRealtime()}"
        evaluate(
            scenario,
            """
            (function () {
              window.$slot = null;
              (async function () {
                try {
                  window.$slot = JSON.stringify({ ok: true, value: await (async function () { $body })() });
                } catch (e) {
                  window.$slot = JSON.stringify({ ok: false, error: String((e && e.stack) || e) });
                }
              })();
              return 'lance';
            })()
            """.trimIndent(),
        )
        val deadline = SystemClock.elapsedRealtime() + timeoutMs
        while (true) {
            val raw = evaluate(scenario, "window.$slot")
            if (raw != "null") {
                val answer = JSONObject(JSONTokener(raw).nextValue() as String)
                if (!answer.getBoolean("ok")) throw AssertionError("le script de la page a echoue : ${answer.getString("error")}")
                return answer.getJSONObject("value")
            }
            if (SystemClock.elapsedRealtime() > deadline) throw AssertionError("delai depasse : la page ne repond pas a $body")
            Thread.sleep(200)
        }
    }

    /** Range une entree de 4 096 octets dans un cache a part (jamais dans ceux de l'application). */
    private fun putProbeEntry(scenario: ActivityScenario<MainActivity>) {
        val stored =
            probe(
                scenario,
                """
                const cache = await caches.open('$PROBE_CACHE');
                await cache.put('$PROBE_URL', new Response(new Blob([new Uint8Array(4096)]), { headers: { 'content-type': 'image/png' } }));
                return { stored: (await cache.keys()).length };
                """.trimIndent(),
            )
        assertEquals("l'entree est rangee", 1, stored.getInt("stored"))
    }

    /** Relit l'entree rangee (sa taille, -1 si elle manque), et supprime le cache de l'essai. */
    private fun readAndDropProbeEntry(scenario: ActivityScenario<MainActivity>): JSONObject =
        probe(
            scenario,
            """
            const found = await caches.match('$PROBE_URL');
            const size = found ? (await found.blob()).size : -1;
            await caches.delete('$PROBE_CACHE');
            return { size: size, secure: self.isSecureContext };
            """.trimIndent(),
        )

    /** Le Cache Storage existe pour l'origine de l'application et rend ce qu'on lui a confie. */
    @Test
    fun cacheStorageWorksForTheAppOrigin() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForPage(scenario)
            putProbeEntry(scenario)
            val read = readAndDropProbeEntry(scenario)
            assertTrue("l'origine de l'application est un contexte securise (sinon `caches` n'existe pas)", read.getBoolean("secure"))
            assertEquals("l'entree est relue telle qu'elle a ete rangee", 4096, read.getInt("size"))
        }
    }

    /**
     * L'activite est terminee et sa WebView detruite, puis une autre est creee : le Cache Storage garde l'entree.
     * Un stockage propre a chaque WebView (ou vide a la fermeture) ferait perdre toutes les tuiles a chaque lancement.
     */
    @Test
    fun cacheStorageKeepsAnEntryWhenTheActivityIsRelaunched() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForPage(scenario)
            putProbeEntry(scenario)
        }
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForPage(scenario)
            assertEquals("l'entree est encore la dans la WebView suivante", 4096, readAndDropProbeEntry(scenario).getInt("size"))
        }
    }

    /**
     * Le plafond des deux caches de tuiles (1 500 tuiles du fond de carte et 300 du radar, au plus 30 ko chacune)
     * doit tenir dans le quota de l'origine : au-dela, l'ecriture echoue et la page retombe sur le reseau.
     */
    @Test
    fun theStorageQuotaHoldsTheTileCaches() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForPage(scenario)
            val estimate = probe(scenario, "const e = await navigator.storage.estimate(); return { quota: e.quota, usage: e.usage };")
            val needed = (1_500 + 300) * 30_000L
            assertTrue("quota ${estimate.getLong("quota")} octets, il en faut ${needed} au plus", estimate.getLong("quota") >= needed)
        }
    }

    /**
     * Au moins un gardien de tuiles est disponible, et l'etat des deux est rapporte (image rangee avec les rendus
     * des widgets). Les deux etats sont valides pour l'application : un service worker qui prend la page en charge
     * garde les tuiles lui-meme, sinon c'est la page ; seul « aucun des deux » est un defaut.
     */
    @Test
    fun aTileKeeperIsAvailableAndItsStateIsReported() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            waitForPage(scenario)
            // Le service worker s'enregistre apres `load` ; on lui laisse le temps de prendre, ou non, le controle.
            Thread.sleep(8_000)
            val facts =
                probe(
                    scenario,
                    """
                    const hasWorker = 'serviceWorker' in navigator;
                    let registrations = -1;
                    let registerError = null;
                    if (hasWorker) {
                      registrations = (await navigator.serviceWorker.getRegistrations()).length;
                      if (registrations === 0) {
                        // Inscription refusee par la WebView ? On relance la demande nous-memes pour lire son message.
                        try {
                          await navigator.serviceWorker.register('/sw.js');
                          registrations = (await navigator.serviceWorker.getRegistrations()).length;
                        } catch (e) {
                          registerError = String(e);
                        }
                      }
                    }
                    const controlled = hasWorker && navigator.serviceWorker.controller != null;
                    const facts = {
                      caches: typeof caches !== 'undefined',
                      secure: self.isSecureContext,
                      hasWorker: hasWorker,
                      controlled: controlled,
                      registrations: registrations,
                      registerError: registerError,
                      keptByPage: typeof caches !== 'undefined' && !controlled,
                      agent: navigator.userAgent
                    };
                    // Rien ne reste inscrit apres l'essai : les suivants partent d'une page sans service worker.
                    if (hasWorker) {
                      for (const registration of await navigator.serviceWorker.getRegistrations()) {
                        await registration.unregister();
                      }
                    }
                    return facts;
                    """.trimIndent(),
                )
            val webViewPackage = WebView.getCurrentWebViewPackage()
            val report =
                listOf(
                    "Stockage des tuiles dans la WebView (K14) : api ${Build.VERSION.SDK_INT}",
                    "WebView : ${webViewPackage?.packageName} ${webViewPackage?.versionName}",
                    "Cache Storage (caches) : ${facts.getBoolean("caches")}   contexte securise : ${facts.getBoolean("secure")}",
                    "navigator.serviceWorker : ${facts.getBoolean("hasWorker")}   inscriptions : ${facts.getInt("registrations")}",
                    "service worker qui controle la page : ${facts.getBoolean("controlled")}",
                    "erreur d'inscription de /sw.js : ${if (facts.isNull("registerError")) "aucune" else facts.getString("registerError")}",
                    "tuiles gardees par la page (PersistentTileLayer) : ${facts.getBoolean("keptByPage")}",
                    "agent : ${facts.getString("agent")}",
                )
            report.forEach { Log.i(TAG, it) }
            savePicture(render(report), "webview-stockage-api${Build.VERSION.SDK_INT}.png")
            assertTrue(
                "ni le service worker ni le Cache Storage ne peuvent garder les tuiles : ${report.joinToString(" | ")}",
                facts.getBoolean("caches") || facts.getBoolean("controlled"),
            )
        }
    }

    /** Le rapport, en texte a chasse fixe sur fond blanc : lisible dans l'artefact sans rien ouvrir d'autre. */
    private fun render(lines: List<String>): Bitmap {
        val wrapped = lines.flatMap { it.chunked(LINE_WIDTH) }
        val paint =
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.BLACK
                textSize = 24f
                typeface = Typeface.MONOSPACE
            }
        val bitmap = Bitmap.createBitmap(LINE_WIDTH * 15 + 40, 40 + wrapped.size * 34, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.drawColor(Color.WHITE)
        wrapped.forEachIndexed { index, line -> canvas.drawText(line, 20f, 40f + index * 34f, paint) }
        return bitmap
    }

    private fun savePicture(bitmap: Bitmap, name: String) {
        val values =
            ContentValues().apply {
                put(MediaStore.Images.Media.DISPLAY_NAME, name)
                put(MediaStore.Images.Media.MIME_TYPE, "image/png")
                put(MediaStore.Images.Media.RELATIVE_PATH, "Pictures/releve-widgets")
            }
        val resolver = instrumentation.targetContext.contentResolver
        val uri = resolver.insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values) ?: error("impossible d'enregistrer $name")
        resolver.openOutputStream(uri)!!.use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private companion object {
        const val TAG = "ReleveStockage"
        const val LINE_WIDTH = 96
        const val PROBE_CACHE = "releve-probe"
        val PROBE_URL = "https://${WebAssets.HOST}/__releve-probe__/tuile.png"
    }
}
