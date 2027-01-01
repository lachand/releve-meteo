package fr.releve.meteo

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

/** Le style et le theme de l'application que la page dit aux widgets : gardes, relus, et redits sans bruit. */
@RunWith(AndroidJUnit4::class)
class WidgetLookStoreTest {
    private val context: Context = ApplicationProvider.getApplicationContext()

    @Before
    fun clean() = reset()

    @After
    fun restore() = reset()

    private fun reset() {
        context.getSharedPreferences("releve_widget_look", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @Test
    fun untilThePageSaysOtherwiseTheLookIsTheNotebookFollowingThePhone() {
        assertEquals(AppLook(WidgetStyle.CARNET, AppTheme.AUTO), WidgetLookStore.load(context))
    }

    @Test
    fun aLookIsKeptAndSayingItAgainChangesNothing() {
        assertTrue(WidgetLookStore.save(context, "gazette", "dark"))
        assertEquals(AppLook(WidgetStyle.GAZETTE, AppTheme.DARK), WidgetLookStore.load(context))
        assertFalse("la page redit le meme look a chaque ouverture", WidgetLookStore.save(context, "gazette", "dark"))
        assertTrue(WidgetLookStore.save(context, "gazette", "light"))
        assertTrue(WidgetLookStore.save(context, "ciel", "light"))
        assertEquals(AppLook(WidgetStyle.CIEL, AppTheme.LIGHT), WidgetLookStore.load(context))
    }

    @Test
    fun sayingTheDefaultLookFirstIsNotAChange() {
        assertFalse(WidgetLookStore.save(context, "carnet", "auto"))
    }

    @Test
    fun anUnknownLookBecomesTheNotebookInsteadOfAnError() {
        assertTrue(WidgetLookStore.save(context, "lisible", "dark"))
        assertTrue(WidgetLookStore.save(context, "inconnu", "rose"))
        assertEquals(AppLook(WidgetStyle.CARNET, AppTheme.AUTO), WidgetLookStore.load(context))
        assertTrue(WidgetLookStore.save(context, "console", null))
        assertEquals(AppLook(WidgetStyle.CONSOLE, AppTheme.AUTO), WidgetLookStore.load(context))
    }
}
