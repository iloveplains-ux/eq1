package com.aethereq.audio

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
import android.media.audiofx.AudioEffect
import android.os.Binder
import android.os.Build
import android.os.IBinder
import androidx.core.content.ContextCompat

class EqForegroundService : Service() {

    inner class LocalBinder : Binder() {
        fun getService(): EqForegroundService = this@EqForegroundService
    }

    private val binder = LocalBinder()
    private val globalEngine = EqualizerEngine(audioSessionId = 0)
    private val sessionEngines = mutableMapOf<Int, EqualizerEngine>()

    private val currentGains = FloatArray(20) { 0f }
    private var currentPreamp: Float = 0f
    private var currentBypassed: Boolean = false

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
                    }
                }

                AudioEffect.ACTION_CLOSE_AUDIO_EFFECT_CONTROL_SESSION -> {
                    val sessionId = intent.getIntExtra(AudioEffect.EXTRA_AUDIO_SESSION, 0)
                    sessionEngines.remove(sessionId)?.release()
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        startForeground(101, buildNotification())
        globalEngine.initialize()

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
        globalEngine.release()
        sessionEngines.values.forEach { it.release() }
        sessionEngines.clear()
        super.onDestroy()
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
