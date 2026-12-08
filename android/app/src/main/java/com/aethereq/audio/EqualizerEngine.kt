package com.aethereq.audio

import android.media.audiofx.DynamicsProcessing
import android.util.Log

/**
 * 20-band precision DSP engine using Android DynamicsProcessing (API 28+).
 * Attaches to audioSessionId = 0 for system-wide Bluetooth A2DP / speaker output,
 * or a specific media player's audio session ID.
 */
class EqualizerEngine(private val audioSessionId: Int = 0) {

    companion object {
        val BAND_FREQUENCIES = floatArrayOf(
            25f, 32f, 45f, 63f, 90f, 125f, 180f, 250f, 355f, 500f,
            710f, 1000f, 1400f, 2000f, 2800f, 4000f, 5600f, 8000f, 12000f, 16000f
        )
    }

    private var dynamics: DynamicsProcessing? = null
    private val currentGains = FloatArray(20) { 0f }
    private var preampDb: Float = 0f
    private var isBypassed: Boolean = false

    fun initialize() {
        release()
        try {
            val config = DynamicsProcessing.Config.Builder(
                DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION,
                1,
                true,   // preEqInUse
                20,     // 20-band audiophile Pre-EQ
                false,  // mbcInUse
                0,      // mbcBandCount
                false,  // postEqInUse
                0,      // postEqBandCount
                true    // limiterInUse (protects Bluetooth codec ceiling)
            ).build()

            dynamics = DynamicsProcessing(0, audioSessionId, config).apply {
                enabled = !isBypassed
                setInputGainAllChannelsTo(preampDb)
                setLimiterAllChannelsTo(
                    DynamicsProcessing.Limiter(
                        true,
                        true,
                        0,
                        2f,
                        50f,
                        10f,
                        -0.5f,
                        0f
                    )
                )
            }
            applyAllBands()
        } catch (t: Throwable) {
            Log.e("AetherEQ", "Failed to initialize 20-band DynamicsProcessing", t)
        }
    }

    fun setBandGain(index: Int, gainDb: Float) {
        if (index !in currentGains.indices) return
        currentGains[index] = gainDb.coerceIn(-12f, 12f)
        val dp = dynamics ?: return
        try {
            val cutoff = BAND_FREQUENCIES[index]
            dp.setPreEqBandAllChannelsTo(
                index,
                DynamicsProcessing.EqBand(true, cutoff, if (isBypassed) 0f else currentGains[index])
            )
        } catch (t: Throwable) {
            Log.e("AetherEQ", "Error updating band $index", t)
        }
    }

    fun setPreamp(db: Float) {
        preampDb = db.coerceIn(-12f, 12f)
        try {
            dynamics?.setInputGainAllChannelsTo(if (isBypassed) 0f else preampDb)
        } catch (t: Throwable) {
            Log.e("AetherEQ", "Error setting preamp", t)
        }
    }

    fun setBypassed(bypass: Boolean) {
        isBypassed = bypass
        try {
            dynamics?.enabled = !bypass
            dynamics?.setInputGainAllChannelsTo(if (bypass) 0f else preampDb)
            applyAllBands()
        } catch (t: Throwable) {
            Log.e("AetherEQ", "Error toggling bypass", t)
        }
    }

    private fun applyAllBands() {
        val dp = dynamics ?: return
        for (i in BAND_FREQUENCIES.indices) {
            dp.setPreEqBandAllChannelsTo(
                i,
                DynamicsProcessing.EqBand(true, BAND_FREQUENCIES[i], if (isBypassed) 0f else currentGains[i])
            )
        }
    }

    fun release() {
        try {
            dynamics?.release()
        } catch (_: Throwable) {
        }
        dynamics = null
    }
}
