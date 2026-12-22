package dev.rd.kit.camera

import com.google.mlkit.vision.face.Face
import kotlin.math.abs

/**
 * Pure Kotlin face observation decoupled from ML Kit [Face] so quality & liveness state machines
 * can be unit-tested with synthetic data.
 */
data class FaceObservation(
    val trackingId: Int?,
    val boundsLeft: Float,
    val boundsTop: Float,
    val boundsRight: Float,
    val boundsBottom: Float,
    val headEulerAngleY: Float,
    val headEulerAngleZ: Float,
    val leftEyeOpenProbability: Float? = null,
    val rightEyeOpenProbability: Float? = null,
    val smilingProbability: Float? = null,
) {
    companion object {
        fun fromMlKit(face: Face): FaceObservation = FaceObservation(
            trackingId = face.trackingId,
            boundsLeft = face.boundingBox.left.toFloat(),
            boundsTop = face.boundingBox.top.toFloat(),
            boundsRight = face.boundingBox.right.toFloat(),
            boundsBottom = face.boundingBox.bottom.toFloat(),
            headEulerAngleY = face.headEulerAngleY,
            headEulerAngleZ = face.headEulerAngleZ,
            leftEyeOpenProbability = face.leftEyeOpenProbability,
            rightEyeOpenProbability = face.rightEyeOpenProbability,
            smilingProbability = face.smilingProbability,
        )
    }
}

data class OvalBounds(
    val left: Float,
    val top: Float,
    val right: Float,
    val bottom: Float,
) {
    val width: Float get() = (right - left).coerceAtLeast(1f)
    val height: Float get() = (bottom - top).coerceAtLeast(1f)
}

data class FrameQualityMetrics(
    val brightness: Float = 128f,
    val blurVariance: Float = 100f,
)

enum class SelfieQualityStatus {
    NO_FACE,
    MULTIPLE_FACES,
    OUTSIDE_OVAL,
    TOO_SMALL,
    TOO_LARGE,
    NOT_STRAIGHT,
    EYES_CLOSED,
    TOO_DARK,
    TOO_BRIGHT,
    TOO_BLURRY,
    HOLD_STILL,
    READY,
}

data class SelfieEvaluation(
    val status: SelfieQualityStatus,
    val shouldAutoCapture: Boolean,
    val stableElapsedMs: Long,
)

class SelfieQualityAnalyzer(
    private val config: SelfieQualityConfig = SelfieQualityConfig(),
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private var stableSinceMs: Long? = null

    fun reset() {
        stableSinceMs = null
    }

    fun evaluate(
        faces: List<FaceObservation>,
        oval: OvalBounds,
        metrics: FrameQualityMetrics = FrameQualityMetrics(),
        requireEyesOpen: Boolean = true,
    ): SelfieEvaluation {
        val status = checkFrame(faces, oval, metrics, requireEyesOpen)
        val now = clock()
        if (status == SelfieQualityStatus.READY) {
            val start = stableSinceMs ?: now.also { stableSinceMs = it }
            val elapsed = (now - start).coerceAtLeast(0L)
            return SelfieEvaluation(
                status = if (elapsed >= config.stableHoldMs) SelfieQualityStatus.READY else SelfieQualityStatus.HOLD_STILL,
                shouldAutoCapture = elapsed >= config.stableHoldMs,
                stableElapsedMs = elapsed,
            )
        }
        stableSinceMs = null
        return SelfieEvaluation(
            status = status,
            shouldAutoCapture = false,
            stableElapsedMs = 0L,
        )
    }

    private fun checkFrame(
        faces: List<FaceObservation>,
        oval: OvalBounds,
        metrics: FrameQualityMetrics,
        requireEyesOpen: Boolean,
    ): SelfieQualityStatus {
        if (faces.isEmpty()) return SelfieQualityStatus.NO_FACE
        if (faces.size > 1) return SelfieQualityStatus.MULTIPLE_FACES
        val face = faces.single()

        val centerX = (face.boundsLeft + face.boundsRight) / 2f
        val centerY = (face.boundsTop + face.boundsBottom) / 2f
        if (centerX < oval.left || centerX > oval.right || centerY < oval.top || centerY > oval.bottom) {
            return SelfieQualityStatus.OUTSIDE_OVAL
        }

        val faceWidth = (face.boundsRight - face.boundsLeft).coerceAtLeast(0f)
        val sizeRatio = faceWidth / oval.width
        if (sizeRatio < config.minSizeRatio) return SelfieQualityStatus.TOO_SMALL
        if (sizeRatio > config.maxSizeRatio) return SelfieQualityStatus.TOO_LARGE

        if (abs(face.headEulerAngleY) > config.maxEulerYDeg || abs(face.headEulerAngleZ) > config.maxEulerZDeg) {
            return SelfieQualityStatus.NOT_STRAIGHT
        }

        if (requireEyesOpen) {
            val leftEye = face.leftEyeOpenProbability ?: 1f
            val rightEye = face.rightEyeOpenProbability ?: 1f
            if (leftEye < config.minEyeOpenProb || rightEye < config.minEyeOpenProb) {
                return SelfieQualityStatus.EYES_CLOSED
            }
        }

        if (metrics.brightness < config.minBrightness) return SelfieQualityStatus.TOO_DARK
        if (metrics.brightness > config.maxBrightness) return SelfieQualityStatus.TOO_BRIGHT
        if (metrics.blurVariance < config.minBlurVariance) return SelfieQualityStatus.TOO_BLURRY

        return SelfieQualityStatus.READY
    }
}

sealed interface LivenessState {
    data class InProgress(
        val challenge: LivenessChallenge,
        val stepIndex: Int,
        val totalSteps: Int,
        val attempt: Int,
    ) : LivenessState

    data object AwaitingFinalFrontal : LivenessState

    data class Completed(
        val passed: Boolean,
        val outcomes: List<LivenessChallengeOutcome>,
    ) : LivenessState

    data class Failed(
        val reason: String,
        val outcomes: List<LivenessChallengeOutcome>,
    ) : LivenessState
}

/**
 * Active on-device liveness state machine.
 * Enforces same ML Kit `trackingId` throughout, per-challenge timeout, max attempts,
 * and final frontal capture. (On-device active liveness, not certified PAD.)
 */
class LivenessStateMachine(
    private val config: LivenessConfig = LivenessConfig(),
    challenges: List<LivenessChallenge> = LivenessChallenge.entries.shuffled().take(config.challengeCount.coerceIn(2, 3)),
    private val clock: () -> Long = System::currentTimeMillis,
) {
    private val plannedChallenges = challenges.ifEmpty { listOf(LivenessChallenge.BLINK, LivenessChallenge.SMILE) }
    private var attempt = 1
    private var stepIndex = 0
    private var trackedId: Int? = null
    private var stepStartedMs: Long = clock()
    private val outcomes = mutableListOf<LivenessChallengeOutcome>()
    private var blinkPhase = BlinkPhase.WAIT_OPEN_OR_CLOSE

    private enum class BlinkPhase { WAIT_OPEN_OR_CLOSE, SAW_CLOSED }

    var state: LivenessState = LivenessState.InProgress(
        challenge = plannedChallenges.first(),
        stepIndex = 0,
        totalSteps = plannedChallenges.size,
        attempt = attempt,
    )
        private set

    fun onFrame(faces: List<FaceObservation>): LivenessState {
        if (state is LivenessState.Completed || state is LivenessState.Failed) return state

        val now = clock()
        if (faces.size != 1) {
            return handleTrackingBreak("Face lost or multiple faces", now)
        }
        val face = faces.single()
        val id = face.trackingId
        if (id == null) {
            return handleTrackingBreak("Missing face trackingId", now)
        }
        if (trackedId == null) {
            trackedId = id
        } else if (trackedId != id) {
            return handleTrackingBreak("Face trackingId changed", now)
        }

        if (state is LivenessState.AwaitingFinalFrontal) {
            val isFrontal = abs(face.headEulerAngleY) <= config.frontalYawToleranceDeg &&
                abs(face.headEulerAngleZ) <= config.frontalYawToleranceDeg
            if (isFrontal) {
                state = LivenessState.Completed(passed = true, outcomes = outcomes.toList())
            }
            return state
        }

        val currentChallenge = plannedChallenges[stepIndex]
        if (now - stepStartedMs > config.challengeTimeoutMs) {
            outcomes.add(LivenessChallengeOutcome(currentChallenge, passed = false, durationMs = now - stepStartedMs))
            return handleTrackingBreak("Challenge timed out: $currentChallenge", now)
        }

        val challengeDone = when (currentChallenge) {
            LivenessChallenge.BLINK -> checkBlink(face)
            LivenessChallenge.SMILE -> (face.smilingProbability ?: 0f) >= config.minSmileProb
            LivenessChallenge.TURN_LEFT -> face.headEulerAngleY >= config.minTurnYawDeg
            LivenessChallenge.TURN_RIGHT -> face.headEulerAngleY <= -config.minTurnYawDeg
        }

        if (challengeDone) {
            outcomes.add(
                LivenessChallengeOutcome(
                    challenge = currentChallenge,
                    passed = true,
                    durationMs = (now - stepStartedMs).coerceAtLeast(0L),
                ),
            )
            stepIndex++
            blinkPhase = BlinkPhase.WAIT_OPEN_OR_CLOSE
            stepStartedMs = now
            state = if (stepIndex >= plannedChallenges.size) {
                LivenessState.AwaitingFinalFrontal
            } else {
                LivenessState.InProgress(
                    challenge = plannedChallenges[stepIndex],
                    stepIndex = stepIndex,
                    totalSteps = plannedChallenges.size,
                    attempt = attempt,
                )
            }
        }
        return state
    }

    private fun checkBlink(face: FaceObservation): Boolean {
        val left = face.leftEyeOpenProbability ?: return false
        val right = face.rightEyeOpenProbability ?: return false
        return when (blinkPhase) {
            BlinkPhase.WAIT_OPEN_OR_CLOSE -> {
                if (left <= config.blinkClosedThreshold && right <= config.blinkClosedThreshold) {
                    blinkPhase = BlinkPhase.SAW_CLOSED
                }
                false
            }
            BlinkPhase.SAW_CLOSED -> {
                left >= config.blinkOpenThreshold && right >= config.blinkOpenThreshold
            }
        }
    }

    private fun handleTrackingBreak(reason: String, now: Long): LivenessState {
        if (attempt >= config.maxAttempts) {
            state = LivenessState.Failed(reason = reason, outcomes = outcomes.toList())
            return state
        }
        attempt++
        stepIndex = 0
        trackedId = null
        blinkPhase = BlinkPhase.WAIT_OPEN_OR_CLOSE
        stepStartedMs = now
        state = LivenessState.InProgress(
            challenge = plannedChallenges.first(),
            stepIndex = 0,
            totalSteps = plannedChallenges.size,
            attempt = attempt,
        )
        return state
    }
}
