package dev.rd.kit.camera

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FaceAndLivenessTest {

    private val oval = OvalBounds(100f, 100f, 500f, 600f) // width = 400

    private fun goodFace(
        trackingId: Int? = 1,
        width: Float = 220f, // 55% of oval
        yaw: Float = 0f,
        roll: Float = 0f,
        leftEye: Float = 0.9f,
        rightEye: Float = 0.9f,
        smile: Float = 0.1f,
        cx: Float = 300f,
        cy: Float = 350f,
    ) = FaceObservation(
        trackingId = trackingId,
        boundsLeft = cx - width / 2f,
        boundsTop = cy - width / 2f,
        boundsRight = cx + width / 2f,
        boundsBottom = cy + width / 2f,
        headEulerAngleY = yaw,
        headEulerAngleZ = roll,
        leftEyeOpenProbability = leftEye,
        rightEyeOpenProbability = rightEye,
        smilingProbability = smile,
    )

    @Test
    fun selfieQualityChecksAllConditionsAndAutoCapturesAfterHold() {
        var now = 1_000L
        val analyzer = SelfieQualityAnalyzer(SelfieQualityConfig(stableHoldMs = 700L), clock = { now })

        assertEquals(SelfieQualityStatus.NO_FACE, analyzer.evaluate(emptyList(), oval).status)
        assertEquals(SelfieQualityStatus.MULTIPLE_FACES, analyzer.evaluate(listOf(goodFace(), goodFace(trackingId = 2)), oval).status)
        assertEquals(SelfieQualityStatus.OUTSIDE_OVAL, analyzer.evaluate(listOf(goodFace(cx = 50f)), oval).status)
        assertEquals(SelfieQualityStatus.TOO_SMALL, analyzer.evaluate(listOf(goodFace(width = 80f)), oval).status)
        assertEquals(SelfieQualityStatus.TOO_LARGE, analyzer.evaluate(listOf(goodFace(width = 360f)), oval).status)
        assertEquals(SelfieQualityStatus.NOT_STRAIGHT, analyzer.evaluate(listOf(goodFace(yaw = 22f)), oval).status)
        assertEquals(SelfieQualityStatus.EYES_CLOSED, analyzer.evaluate(listOf(goodFace(leftEye = 0.2f)), oval).status)
        assertEquals(
            SelfieQualityStatus.TOO_DARK,
            analyzer.evaluate(listOf(goodFace()), oval, FrameQualityMetrics(brightness = 20f)).status,
        )
        assertEquals(
            SelfieQualityStatus.TOO_BLURRY,
            analyzer.evaluate(listOf(goodFace()), oval, FrameQualityMetrics(blurVariance = 10f)).status,
        )

        val hold1 = analyzer.evaluate(listOf(goodFace()), oval)
        assertEquals(SelfieQualityStatus.HOLD_STILL, hold1.status)
        assertFalse(hold1.shouldAutoCapture)

        now += 750L
        val hold2 = analyzer.evaluate(listOf(goodFace()), oval)
        assertEquals(SelfieQualityStatus.READY, hold2.status)
        assertTrue(hold2.shouldAutoCapture)
    }

    @Test
    fun livenessStateMachinePassesBlinkSmileTurnAndFinalFrontal() {
        var now = 1_000L
        val machine = LivenessStateMachine(
            config = LivenessConfig(challengeTimeoutMs = 5_000L, maxAttempts = 2),
            challenges = listOf(LivenessChallenge.BLINK, LivenessChallenge.SMILE, LivenessChallenge.TURN_LEFT),
            clock = { now },
        )

        // Blink: open -> closed -> open
        assertTrue(machine.onFrame(listOf(goodFace(leftEye = 0.9f, rightEye = 0.9f))) is LivenessState.InProgress)
        now += 200L
        assertTrue(machine.onFrame(listOf(goodFace(leftEye = 0.1f, rightEye = 0.1f))) is LivenessState.InProgress)
        now += 200L
        val afterBlink = machine.onFrame(listOf(goodFace(leftEye = 0.9f, rightEye = 0.9f)))
        assertEquals(LivenessChallenge.SMILE, (afterBlink as LivenessState.InProgress).challenge)

        // Smile
        now += 300L
        val afterSmile = machine.onFrame(listOf(goodFace(smile = 0.9f)))
        assertEquals(LivenessChallenge.TURN_LEFT, (afterSmile as LivenessState.InProgress).challenge)

        // Turn left
        now += 300L
        val afterTurn = machine.onFrame(listOf(goodFace(yaw = 25f)))
        assertTrue(afterTurn is LivenessState.AwaitingFinalFrontal)

        // Final frontal
        now += 300L
        val finalState = machine.onFrame(listOf(goodFace(yaw = 2f, roll = 1f)))
        assertTrue(finalState is LivenessState.Completed)
        val completed = finalState as LivenessState.Completed
        assertTrue(completed.passed)
        assertEquals(3, completed.outcomes.size)
        assertTrue(completed.outcomes.all { it.passed })
    }

    @Test
    fun livenessFailsWhenTrackingIdChangesOrTimesOutBeyondMaxAttempts() {
        var now = 1_000L
        val machine = LivenessStateMachine(
            config = LivenessConfig(challengeTimeoutMs = 1_000L, maxAttempts = 2),
            challenges = listOf(LivenessChallenge.SMILE),
            clock = { now },
        )

        machine.onFrame(listOf(goodFace(trackingId = 1)))
        // Tracking ID changes -> resets to attempt 2
        val attempt2 = machine.onFrame(listOf(goodFace(trackingId = 99)))
        assertEquals(2, (attempt2 as LivenessState.InProgress).attempt)

        // Timeout on attempt 2 -> Failed
        now += 2_000L
        val failed = machine.onFrame(listOf(goodFace(trackingId = 99)))
        assertTrue(failed is LivenessState.Failed)
    }
}
