package com.aethereq.audio

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.Service
import android.bluetooth.BluetoothA2dp
import android.bluetooth.BluetoothDevice
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.media.audiofx.AudioEffect
import android.media.audiofx.Visualizer
import android.os.Binder
import android.os.Build
import android.os.IBinder
import androidx.core.content.ContextCompat
import kotlin.math.hypot
import kotlin.math.log10
import kotlin.math.pow

data class SpectrumSnapshot(
    val bins: FloatArray,
    val peakDbfs: Float,
    val isLiveAudio: Boolean
)

class EqForegroundService : Service() {

    inner class LocalBinder : Binder() {
        fun getService(): EqForegroundService = this@EqForegroundService
    }

    companion object {
        const val SPECTRUM_BIN_COUNT = 64
        private val LOG_FREQS = FloatArray(SPECTRUM_BIN_COUNT) { idx ->
            val minLog = log10(25.0)
            val maxLog = log10(16000.0)
            10.0.pow(minLog + (idx.toDouble() / (SPECTRUM_BIN_COUNT - 1)) * (maxLog - minLog)).toFloat()
        }
    }

    private val binder = LocalBinder()
    private val globalEngine = EqualizerEngine(audioSessionId = 0)
    private val sessionEngines = mutableMapOf<Int, EqualizerEngine>()

    private val currentGains = FloatArray(20) { 0f }
    private var currentPreamp: Float = 0f
    private var currentBypassed: Boolean = false

    private var visualizer: Visualizer? = null
    private var visualizerSessionId: Int = 0
    private val spectrumLock = Any()
    private val latestBins = FloatArray(SPECTRUM_BIN_COUNT) { 0f }
    private var latestPeakDb: Float = -60f
    private var lastSignalMs: Long = 0L

    var connectedBluetoothName: String? = null
        private set

    private val btReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED -> {
                    val state = intent.getIntExtra(BluetoothA2dp.EXTRA_STATE, -1)
                    val device: BluetoothDevice? =
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            intent.getParcelableExtra(
                                BluetoothDevice.EXTRA_DEVICE,
                                BluetoothDevice::class.java
                            )
                        } else {
                            @Suppress("DEPRECATION")
                            intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE)
                        }
                    if (state == BluetoothA2dp.STATE_CONNECTED) {
                        connectedBluetoothName = try {
                            device?.name ?: "Bluetooth Audio"
                        } catch (_: SecurityException) {
                            "Bluetooth Audio"
                        }
                        globalEngine.initialize()
                        syncEngine(globalEngine)
                        attachVisualizer(visualizerSessionId)
                    } else if (state == BluetoothA2dp.STATE_DISCONNECTED) {
                        connectedBluetoothName = null
                    }
                }

                AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION -> {
                    val sessionId = intent.getIntExtra(AudioEffect.EXTRA_AUDIO_SESSION, 0)
                    val pkg = intent.getStringExtra(AudioEffect.EXTRA_PACKAGE_NAME)
                    if (sessionId > 0 && pkg != packageName) {
                        val existing = sessionEngines[sessionId]
                        if (existing == null) {
                            val eng = EqualizerEngine(audioSessionId = sessionId)
                            eng.initialize()
                            syncEngine(eng)
                            sessionEngines[sessionId] = eng
                        } else {
                            syncEngine(existing)
                        }
                        attachVisualizer(sessionId)
                    }
                }

                AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION -> {
                    val sessionId = intent.getIntExtra(AudioEffect.EXTRA_AUDIO_SESSION, 0)
                    sessionEngines.remove(sessionId)?.release()
                    if (visualizerSessionId == sessionId) {
                        val fallback = sessionEngines.keys.firstOrNull() ?: 0
                        attachVisualizer(fallback)
                    }
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        startForeground(101, buildNotification())
        globalEngine.initialize()
        attachVisualizer(0)

        val filter = IntentFilter().apply {
            addAction(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED)
            addAction(AudioEffect.ACTION_OPEN_AUDIO_EFFECT_CONTROL_SESSION)
            addAction(AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION)
        }
        ContextCompat.registerReceiver(
            this,
            btReceiver,
            filter,
            ContextCompat.RECEIVER_EXPORTED
        )
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onDestroy() {
        try {
            unregisterReceiver(btReceiver)
        } catch (_: Throwable) {
        }
        releaseVisualizer()
        globalEngine.release()
        sessionEngines.values.forEach { it.release() }
        sessionEngines.clear()
        super.onDestroy()
    }

    fun restartVisualizer() {
        val target = sessionEngines.keys.firstOrNull() ?: 0
        attachVisualizer(target)
    }

    fun readSpectrum(): SpectrumSnapshot {
        val now = System.currentTimeMillis()
        synchronized(spectrumLock) {
            val isLive = (now - lastSignalMs) < 900L
            return SpectrumSnapshot(
                bins = latestBins.copyOf(),
                peakDbfs = if (isLive) latestPeakDb else -60f,
                isLiveAudio = isLive
            )
        }
    }

    private fun attachVisualizer(sessionId: Int) {
        releaseVisualizer()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.RECORD_AUDIO)
            != PackageManager.PERMISSION_GRANTED
        ) {
            return
        }
        try {
            val range = Visualizer.getCaptureSizeRange()
            val captureSize = 1024.coerceIn(range[0], range[1])
            val viz = Visualizer(sessionId).apply {
                this.captureSize = captureSize
                scalingMode = Visualizer.SCALING_MODE_AS_PLAYED
                setDataCaptureListener(
                    object : Visualizer.OnDataCaptureListener {
                        override fun onWaveFormDataCapture(
                            v: Visualizer?,
                            waveform: ByteArray?,
                            samplingRate: Int
                        ) {
                        }

                        override fun onFftDataCapture(
                            v: Visualizer?,
                            fft: ByteArray?,
                            samplingRate: Int
                        ) {
                            if (fft == null || fft.size < 4) return
                            processFftFrame(fft, samplingRate)
                        }
                    },
                    (Visualizer.getMaxCaptureRate() / 2).coerceAtLeast(10000),
                    false,
                    true
                )
                enabled = true
            }
            visualizer = viz
            visualizerSessionId = sessionId
        } catch (_: Throwable) {
            releaseVisualizer()
        }
    }

    private fun processFftFrame(fft: ByteArray, samplingRateMilliHz: Int) {
        val sampleRateHz = (samplingRateMilliHz / 1000f).coerceAtLeast(8000f)
        val nyquist = sampleRateHz / 2f
        val binCount = fft.size / 2
        if (binCount <= 2) return

        var maxMag = 0f
        val computed = FloatArray(SPECTRUM_BIN_COUNT)

        for (i in 0 until SPECTRUM_BIN_COUNT) {
            val freq = LOG_FREQS[i]
            val k = ((freq / nyquist) * binCount).toInt().coerceIn(1, binCount - 1)
            val re = fft[2 * k].toInt()
            val im = fft[2 * k + 1].toInt()
            val rawMag = (hypot(re.toDouble(), im.toDouble()) / 96.0).toFloat().coerceIn(0f, 1.5f)
            if (rawMag > maxMag) maxMag = rawMag
            // Mild perceptual compression so quiet highs remain crisp alongside bass
            val compressed = rawMag.coerceIn(0f, 1f).pow(0.68f)
            computed[i] = compressed
        }

        val now = System.currentTimeMillis()
        synchronized(spectrumLock) {
            for (i in 0 until SPECTRUM_BIN_COUNT) {
                latestBins[i] = computed[i]
            }
            if (maxMag > 0.008f) {
                latestPeakDb = (20f * log10(maxMag.coerceIn(0.001f, 1f))).coerceIn(-60f, 0f)
                lastSignalMs = now
            }
        }
    }

    private fun releaseVisualizer() {
        try {
            visualizer?.enabled = false
            visualizer?.release()
        } catch (_: Throwable) {
        }
        visualizer = null
    }

    fun setBandGain(index: Int, gainDb: Float) {
        if (index !in currentGains.indices) return
        currentGains[index] = gainDb.coerceIn(-12f, 12f)
        globalEngine.setBandGain(index, currentGains[index])
        sessionEngines.values.forEach { it.setBandGain(index, currentGains[index]) }
    }

    fun setPreamp(db: Float) {
        currentPreamp = db.coerceIn(-12f, 12f)
        globalEngine.setPreamp(currentPreamp)
        sessionEngines.values.forEach { it.setPreamp(currentPreamp) }
    }

    fun setBypassed(bypass: Boolean) {
        currentBypassed = bypass
        globalEngine.setBypassed(bypass)
        sessionEngines.values.forEach { it.setBypassed(bypass) }
    }

    fun applyAll(gains: List<Float>, preampDb: Float, bypassed: Boolean) {
        for (i in currentGains.indices) {
            currentGains[i] = (gains.getOrNull(i) ?: 0f).coerceIn(-12f, 12f)
        }
        currentPreamp = preampDb.coerceIn(-12f, 12f)
        currentBypassed = bypassed
        syncEngine(globalEngine)
        sessionEngines.values.forEach { syncEngine(it) }
    }

    private fun syncEngine(engine: EqualizerEngine) {
        engine.setBypassed(currentBypassed)
        engine.setPreamp(currentPreamp)
        for (i in currentGains.indices) {
            engine.setBandGain(i, currentGains[i])
        }
    }

    private fun createNotificationChannel() {
        val channel = NotificationChannel(
            "aethereq_dsp",
            "AetherEQ Audio Processing",
            NotificationManager.IMPORTANCE_LOW
        )
        val manager = getSystemService(NotificationManager::class.java)
        manager.createNotificationChannel(channel)
    }

    private fun buildNotification(): Notification {
        return Notification.Builder(this, "aethereq_dsp")
            .setContentTitle("AetherEQ Active")
            .setContentText("20-Band Bluetooth Equalizer running")
            .setSmallIcon(android.R.drawable.ic_media_play)
            .setOngoing(true)
            .build()
    }
}
