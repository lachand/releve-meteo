package fr.releve.meteo

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class RefreshPolicyTest {
    @Test
    fun theThreeChoicesOfTheSettingAreKept() {
        assertEquals(0, RefreshPolicy.normalize(0))
        assertEquals(1, RefreshPolicy.normalize(1))
        assertEquals(2, RefreshPolicy.normalize(2))
    }

    @Test
    fun anythingElseIsTheDefaultRhythmNeverANeverNobodyChose() {
        for (value in listOf(-1, 3, 4, 12, 24, Int.MAX_VALUE, Int.MIN_VALUE)) {
            assertEquals(RefreshPolicy.DEFAULT_HOURS, RefreshPolicy.normalize(value))
        }
        assertEquals(1, RefreshPolicy.DEFAULT_HOURS)
    }

    @Test
    fun turningItOffCancelsThePeriodicWork() {
        assertEquals(RefreshPolicy.Plan.CANCEL, RefreshPolicy.plan(0, null))
        assertEquals(RefreshPolicy.Plan.CANCEL, RefreshPolicy.plan(0, 1))
        assertEquals(RefreshPolicy.Plan.CANCEL, RefreshPolicy.plan(0, 2))
    }

    @Test
    fun anUnchangedRhythmKeepsTheScheduledWorkSoItsNextRunIsNotPushedBack() {
        assertEquals(RefreshPolicy.Plan.KEEP, RefreshPolicy.plan(1, 1))
        assertEquals(RefreshPolicy.Plan.KEEP, RefreshPolicy.plan(2, 2))
    }

    @Test
    fun aNewRhythmReplacesTheScheduledWork() {
        assertEquals(RefreshPolicy.Plan.UPDATE, RefreshPolicy.plan(2, 1))
        assertEquals(RefreshPolicy.Plan.UPDATE, RefreshPolicy.plan(1, 2))
    }

    @Test
    fun nothingScheduledYetOrAfterBeingOffSchedulesTheWantedRhythm() {
        assertEquals(RefreshPolicy.Plan.UPDATE, RefreshPolicy.plan(1, null))
        assertEquals(RefreshPolicy.Plan.UPDATE, RefreshPolicy.plan(2, null))
    }

    @Test
    fun anUnreadableWantedValueIsPlannedAsTheDefault() {
        assertEquals(RefreshPolicy.Plan.KEEP, RefreshPolicy.plan(7, 1))
        assertEquals(RefreshPolicy.Plan.UPDATE, RefreshPolicy.plan(7, 2))
    }

    @Test
    fun theWorkRunsEveryOneOrTwoHoursNeverBelowAndroidsMinimum() {
        assertEquals(1L, RefreshPolicy.periodHours(1))
        assertEquals(2L, RefreshPolicy.periodHours(2))
        // Android ne descend jamais sous 15 minutes : les rythmes proposes sont tres au-dessus.
        assertTrue(RefreshPolicy.periodHours(1) * 60 >= RefreshPolicy.ANDROID_MIN_PERIOD_MINUTES)
    }
}
