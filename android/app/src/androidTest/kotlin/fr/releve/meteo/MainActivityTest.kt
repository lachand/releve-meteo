package fr.releve.meteo

import android.content.ContentValues
import android.graphics.Bitmap
import android.graphics.drawable.ColorDrawable
import android.os.Build
import android.os.SystemClock
import android.provider.MediaStore
import android.view.InputDevice
import android.view.KeyCharacterMap
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowInsetsController
import android.webkit.WebView
import androidx.lifecycle.Lifecycle
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

/**
 * L'application elle-meme (MainActivity) sur l'emulateur, au niveau d'API qu'elle vise : c'est ici que se
 * voient les changements d'Android 15 et 16 que la CI ne pouvait pas voir, le bord a bord (la page ne doit
 * pas passer sous la barre d'etat ni sous le geste de retour) et le retour predictif (la touche Retour
 * recule dans l'historique de la page). Une capture de l'ecran est rangee avec celles des widgets
 * (Pictures/releve-widgets), pour que le rendu se juge sur l'image.
 */
@RunWith(AndroidJUnit4::class)
class MainActivityTest {
    @get:Rule
    val clean = CleanStorage()

    private val instrumentation = InstrumentationRegistry.getInstrumentation()

    private class Snapshot(
        val forced: Boolean,
        val rootPaddingTop: Int,
        val webTop: Int,
        val webProgress: Int,
        val webUrl: String?,
        val canGoBack: Boolean,
        val rootColor: Int?,
        val lightStatusBar: Boolean?,
        val state: Lifecycle.State,
    )

    private fun snapshot(scenario: ActivityScenario<MainActivity>): Snapshot {
        // L'etat du scenario attend la file principale (waitForIdleSync) : il se lit ici, sur le fil de l'essai, et
        // jamais dans onActivity, qui s'execute sur le fil principal et ferait echouer l'appel.
        val current = scenario.state
        lateinit var result: Snapshot
        scenario.onActivity { activity ->
            val root = activity.window.decorView.findViewWithTag<View>(ROOT_TAG) as ViewGroup
            val web = root.getChildAt(0) as WebView
            val background = root.background
            val appearance =
                if (Build.VERSION.SDK_INT >= 30) {
                    activity.window.insetsController?.systemBarsAppearance
                } else {
                    null
                }
            result =
                Snapshot(
                    forced = EdgeToEdge.forced(activity),
                    rootPaddingTop = root.paddingTop,
                    webTop = web.top,
                    webProgress = web.progress,
                    webUrl = web.url,
                    canGoBack = web.canGoBack(),
                    rootColor = (background as? ColorDrawable)?.color,
                    lightStatusBar = appearance?.let { (it and WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS) != 0 },
                    state = current,
                )
        }
        return result
    }

    private fun waitUntil(what: String, timeoutMs: Long, scenario: ActivityScenario<MainActivity>, condition: (Snapshot) -> Boolean): Snapshot {
        val deadline = SystemClock.elapsedRealtime() + timeoutMs
        var last = snapshot(scenario)
        while (!condition(last)) {
            if (SystemClock.elapsedRealtime() > deadline) {
                throw AssertionError("delai depasse : $what (url=${last.webUrl}, progression=${last.webProgress}, retour=${last.canGoBack})")
            }
            Thread.sleep(250)
            last = snapshot(scenario)
        }
        return last
    }

    private fun script(scenario: ActivityScenario<MainActivity>, code: String) {
        val done = CountDownLatch(1)
        scenario.onActivity { activity ->
            val root = activity.window.decorView.findViewWithTag<View>(ROOT_TAG) as ViewGroup
            (root.getChildAt(0) as WebView).evaluateJavascript(code) { done.countDown() }
        }
        assertTrue("script sans reponse : $code", done.await(10, TimeUnit.SECONDS))
    }

    private fun loaded(scenario: ActivityScenario<MainActivity>): Snapshot =
        waitUntil("la page se charge", 60_000, scenario) { it.webProgress == 100 && it.webUrl?.startsWith("https://${WebAssets.HOST}/") == true }

    /**
     * Dit une couleur au pont, et la redit tant que le fond n'est pas peint de cette couleur. La page dit aussi la
     * sienne, une fois, quand l'application est montee (useAndroidBars) : sur un emulateur lent, cet appel arrive
     * parfois apres celui de l'essai et le recouvre, le fond redevient clair et l'essai, qui ne parlait qu'une fois,
     * n'attendait plus que lui (« le fond sombre est peint », delai depasse, execution de f6c5ebd). Redire la couleur
     * a chaque lecture ne cache aucun defaut du pont : s'il ne peignait jamais, l'essai echouerait toujours.
     */
    private fun tellBarsColor(what: String, hex: String, argb: Int, timeoutMs: Long, scenario: ActivityScenario<MainActivity>): Snapshot {
        val deadline = SystemClock.elapsedRealtime() + timeoutMs
        script(scenario, "ReleveAndroid.setBarsColor('$hex')")
        var seen = snapshot(scenario)
        while (seen.rootColor != argb) {
            if (SystemClock.elapsedRealtime() > deadline) {
                throw AssertionError("delai depasse : $what (couleur lue=${seen.rootColor}, url=${seen.webUrl}, progression=${seen.webProgress})")
            }
            Thread.sleep(250)
            script(scenario, "ReleveAndroid.setBarsColor('$hex')")
            seen = snapshot(scenario)
        }
        return seen
    }

    /**
     * Dit un look au pont, et le redit tant que le magasin ne l'a pas retenu : la page dit aussi le sien, une fois, quand
     * l'application est montee (useAndroidLook), et sur un emulateur lent cet appel peut arriver apres celui de l'essai.
     */
    private fun tellLook(what: String, direction: String, theme: String, expected: AppLook, scenario: ActivityScenario<MainActivity>) {
        val context = instrumentation.targetContext
        val deadline = SystemClock.elapsedRealtime() + 10_000
        script(scenario, "ReleveAndroid.setLook('$direction','$theme')")
        while (WidgetLookStore.load(context) != expected) {
            if (SystemClock.elapsedRealtime() > deadline) {
                throw AssertionError("delai depasse : $what (lu=${WidgetLookStore.load(context)})")
            }
            Thread.sleep(250)
            script(scenario, "ReleveAndroid.setLook('$direction','$theme')")
        }
    }

    /** La page dit le style et le theme de l'application : le pont les retient pour les widgets. Un style inconnu devient le carnet. */
    @Test
    fun theLookThePageSaysIsKeptForTheWidgets() {
        try {
            ActivityScenario.launch(MainActivity::class.java).use { scenario ->
                loaded(scenario)
                tellLook("le style gazette en sombre est retenu", "gazette", "dark", AppLook(WidgetStyle.GAZETTE, AppTheme.DARK), scenario)
                // Un style que cette version ne connait pas (plus recent) devient le carnet ; le theme, valide, est garde.
                tellLook("un style inconnu devient le carnet", "inconnu", "light", AppLook(WidgetStyle.CARNET, AppTheme.LIGHT), scenario)
            }
        } finally {
            WidgetLookStore.save(instrumentation.targetContext, WidgetStyle.CARNET.key, AppTheme.AUTO.key)
        }
    }

    /** La touche Retour comme `UiDevice.pressBack()` l'envoie : source clavier, clavier virtuel. */
    private fun pressBack() {
        val automation = instrumentation.uiAutomation
        val down = SystemClock.uptimeMillis()
        fun key(action: Int, at: Long) =
            KeyEvent(down, at, action, KeyEvent.KEYCODE_BACK, 0, 0, KeyCharacterMap.VIRTUAL_KEYBOARD, 0, 0, InputDevice.SOURCE_KEYBOARD)
        automation.injectInputEvent(key(KeyEvent.ACTION_DOWN, down), true)
        automation.injectInputEvent(key(KeyEvent.ACTION_UP, SystemClock.uptimeMillis()), true)
    }

    /** Une capture de l'ecran (rangee avec celles des widgets) ; l'emulateur n'en donne pas toujours : sans image, rien n'est range. */
    private fun savePicture(bitmap: Bitmap?, name: String) {
        if (bitmap == null) return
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

    /**
     * Android 15 et plus, pour une application qui vise l'API 35 ou plus : la fenetre passe sous les barres. La page
     * doit rester dans la zone libre, la marge etre peinte, et les icones de la barre d'etat lisibles dessus.
     */
    @Test
    fun theWebViewStaysInsideTheSystemBars() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            val ready = loaded(scenario)
            assertEquals("l'application vise l'API 36, le bord a bord est force des Android 15", Build.VERSION.SDK_INT >= 35, ready.forced)
            if (ready.forced) {
                val inset = waitUntil("les marges des barres sont posees", 15_000, scenario) { it.rootPaddingTop > 0 }
                assertEquals("la WebView commence sous la barre d'etat", inset.rootPaddingTop, inset.webTop)
            }
            Thread.sleep(2_000)
            savePicture(instrumentation.uiAutomation.takeScreenshot(), "application-api${Build.VERSION.SDK_INT}-clair.png")
        }
    }

    /** La page dit sa couleur : le fond derriere les barres la suit, et les icones passent au clair sur un fond sombre. */
    @Test
    fun theBarsFollowTheColorThePageSays() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            loaded(scenario)
            val dark = tellBarsColor("le fond sombre est peint", "#131920", 0xFF131920.toInt(), 10_000, scenario)
            if (dark.forced && dark.lightStatusBar != null) {
                assertEquals("icones claires sur un fond sombre", false, dark.lightStatusBar)
            }
            Thread.sleep(1_000)
            savePicture(instrumentation.uiAutomation.takeScreenshot(), "application-api${Build.VERSION.SDK_INT}-sombre.png")

            val light = tellBarsColor("le fond clair est peint", "#F2EDE2", 0xFFF2EDE2.toInt(), 10_000, scenario)
            if (light.forced && light.lightStatusBar != null) {
                assertEquals("icones sombres sur un fond clair", true, light.lightStatusBar)
            }
            // Un texte qui n'est pas une couleur est ignore : le fond ne change pas.
            script(scenario, "ReleveAndroid.setBarsColor('rouge')")
            Thread.sleep(500)
            assertEquals(0xFFF2EDE2.toInt(), snapshot(scenario).rootColor)
        }
    }

    /**
     * Le retour recule dans l'historique de la page tant qu'il y en a un, et laisse l'application ouverte :
     * sur Android 16 `onBackPressed` n'est plus appele, c'est le rappel de PredictiveBack qui le fait.
     */
    @Test
    fun theBackKeyGoesBackInThePageHistory() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            val start = loaded(scenario)
            // Une entree ajoutee par un script sans geste de l'utilisateur (history.pushState lance par evaluateJavascript)
            // est ignoree par le retour de Chromium (intervention sur la manipulation de l'historique) : canGoBack reste
            // faux, comme l'a montre la premiere execution. On navigue donc comme un lien touche, depuis l'application.
            val target = (start.webUrl ?: error("pas d'adresse")).substringBefore('#') + "#etape-un"
            scenario.onActivity { activity ->
                val root = activity.window.decorView.findViewWithTag<View>(ROOT_TAG) as ViewGroup
                (root.getChildAt(0) as WebView).loadUrl(target)
            }
            val pushed = waitUntil("l'historique a une entree de plus", 15_000, scenario) { it.canGoBack && it.webUrl?.endsWith("#etape-un") == true }
            assertEquals(Lifecycle.State.RESUMED, pushed.state)

            pressBack()
            val back = waitUntil("le retour a recule dans l'historique", 15_000, scenario) { it.webUrl?.endsWith("#etape-un") == false }
            assertTrue("l'application reste ouverte apres le retour : ${back.state}", back.state == Lifecycle.State.RESUMED)
            assertTrue("l'adresse d'avant : ${back.webUrl} (depart : ${start.webUrl})", back.webUrl?.startsWith("https://${WebAssets.HOST}/") == true)
        }
    }
}
