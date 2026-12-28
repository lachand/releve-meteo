package fr.releve.meteo

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import java.util.concurrent.TimeUnit

/**
 * Quand recalculer. Android decide du moment exact (economie de batterie, Doze) : le
 * widget ecrit donc toujours l'age de son contenu.
 */
object WidgetScheduler {
    private const val PERIODIC = "widget-periodic"
    private const val NOW = "widget-now"
    private val NETWORK = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()

    /**
     * Un calcul periodique, au rythme choisi dans les reglages de la page (toutes les heures par defaut, toutes
     * les 2 heures, ou jamais : le travail est alors annule). Le minimum d'Android est de 15 minutes, et le
     * moment exact lui appartient. Un rythme inchange laisse le travail inscrit tel quel : le reinscrire a
     * chaque ouverture repousserait son prochain passage.
     */
    fun schedule(context: Context) {
        val manager = WorkManager.getInstance(context)
        val wanted = RefreshPolicy.wanted(context)
        when (RefreshPolicy.plan(wanted, RefreshPolicy.scheduled(context))) {
            RefreshPolicy.Plan.CANCEL -> {
                manager.cancelUniqueWork(PERIODIC)
                RefreshPolicy.setScheduled(context, null)
            }
            RefreshPolicy.Plan.KEEP -> enqueuePeriodic(manager, wanted, ExistingPeriodicWorkPolicy.KEEP)
            RefreshPolicy.Plan.UPDATE -> {
                enqueuePeriodic(manager, wanted, ExistingPeriodicWorkPolicy.UPDATE)
                RefreshPolicy.setScheduled(context, wanted)
            }
        }
    }

    private fun enqueuePeriodic(manager: WorkManager, hours: Int, policy: ExistingPeriodicWorkPolicy) {
        val request =
            PeriodicWorkRequestBuilder<WidgetWorker>(RefreshPolicy.periodHours(hours), TimeUnit.HOURS)
                .setConstraints(NETWORK)
                .build()
        manager.enqueueUniquePeriodicWork(PERIODIC, policy, request)
    }

    /** Un calcul tout de suite : un widget vient d'etre pose, ou les lieux ont change. */
    fun refreshNow(context: Context) {
        val request = OneTimeWorkRequestBuilder<WidgetWorker>().setConstraints(NETWORK).build()
        WorkManager.getInstance(context).enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE, request)
    }

    fun start(context: Context) {
        schedule(context)
        refreshNow(context)
    }
}
