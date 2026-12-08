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
import android.os.Binder
import android.os.Build
import android.os.IBinder

class EqForegroundService : Service() {

    inner class LocalBinder : Binder() {
        fun getEngine(): EqualizerEngine = engine
    }

    private val binder = LocalBinder()
    private val engine = EqualizerEngine(audioSessionId = 0)
    var connectedBluetoothName: String? = null
        private set

    private val btReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            if (intent?.action == BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED) {
                val state = intent.getIntExtra(BluetoothA2dp.EXTRA_STATE, -1)
                val device: BluetoothDevice? =
                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                        intent.getParcelableExtra(BluetoothDevice.EXTRA_DEVICE, BluetoothDevice::class.java)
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
                    engine.initialize()
                } else if (state == BluetoothA2dp.STATE_DISCONNECTED) {
                    connectedBluetoothName = null
                }
            }
        }
    }

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
        startForeground(101, buildNotification())
        engine.initialize()
        registerReceiver(btReceiver, IntentFilter(BluetoothA2dp.ACTION_CONNECTION_STATE_CHANGED))
    }

    override fun onBind(intent: Intent?): IBinder = binder

    override fun onDestroy() {
        try {
            unregisterReceiver(btReceiver)
        } catch (_: Throwable) {
        }
        engine.release()
        super.onDestroy()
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
