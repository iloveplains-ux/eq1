package com.aethereq

import android.Manifest
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.ServiceConnection
import android.content.pm.PackageManager
import android.os.Build
import android.os.Bundle
import android.os.IBinder
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import com.aethereq.audio.EqForegroundService
import com.aethereq.audio.EqualizerEngine
import kotlin.math.roundToInt

class MainActivity : ComponentActivity() {

    private var isBound = false
    private val engineRef = mutableStateOf<EqualizerEngine?>(null)

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val binder = service as EqForegroundService.LocalBinder
            isBound = true
            engineRef.value = binder.getEngine()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            isBound = false
            engineRef.value = null
        }
    }

    private val permissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        startAndBindEqService()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        requestRuntimePermissions()

        setContent {
            AetherEqScreen(engine = engineRef.value)
        }
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.BLUETOOTH_CONNECT) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.BLUETOOTH_CONNECT)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (needed.isNotEmpty()) {
            permissionLauncher.launch(needed.toTypedArray())
        } else {
            startAndBindEqService()
        }
    }

    private fun startAndBindEqService() {
        val intent = Intent(this, EqForegroundService::class.java)
        startForegroundService(intent)
        bindService(intent, connection, Context.BIND_AUTO_CREATE)
    }

    override fun onDestroy() {
        if (isBound) {
            unbindService(connection)
            isBound = false
        }
        super.onDestroy()
    }
}

@Composable
fun AetherEqScreen(engine: EqualizerEngine?) {
    val bg = Color(0xFF0D0F12)
    val surface = Color(0xFF15181E)
    val border = Color(0xFF242933)
    val accent = Color(0xFFFF6B2C)
    val textPrimary = Color(0xFFF4F5F7)
    val textMuted = Color(0xFF8B94A6)

    val bandLabels = listOf(
        "25", "32", "45", "63", "90", "125", "180", "250", "355", "500",
        "710", "1k", "1.4k", "2k", "2.8k", "4k", "5.6k", "8k", "12k", "16k"
    )
    val gains = remember { mutableStateListOf(*Array(20) { 0f }) }
    var preamp by remember { mutableFloatStateOf(0f) }
    var bypassed by remember { mutableStateOf(false) }

    val presets = mapOf(
        "Flat" to List(20) { 0f },
        "Chu II Bass+" to listOf(
            5f, 4.5f, 3f, 1f, -1.5f, -2.5f, -2f, -1f, 0f, 0.5f,
            1f, 1.5f, 2f, 2.5f, 2f, 1f, -1f, 0f, 1f, 1.5f
        ),
        "Harman OE" to listOf(
            3.5f, 4f, 4.5f, 3.5f, 2f, 0.5f, -0.5f, -1f, -0.5f, 0f,
            0.5f, 1f, 1.5f, 2.5f, 3f, 2f, 0.5f, -0.5f, -1f, -1.5f
        ),
        "Harman IEM" to listOf(
            4.5f, 5f, 4.5f, 3f, 1.5f, 0f, -1f, -1.5f, -0.5f, 0f,
            0.5f, 1f, 2f, 3.5f, 4f, 2.5f, 0f, -1.5f, -1f, 0.5f
        ),
        "Sub-Bass" to listOf(
            5.5f, 5f, 4f, 2.5f, 1f, -0.5f, -1f, -1f, -0.5f, 0f,
            0f, 0.5f, 1f, 1.5f, 1.5f, 1f, 0.5f, 1f, 1.5f, 1f
        )
    )

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(bg)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(
                    text = "AetherEQ",
                    color = textPrimary,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = "20-Band Audiophile Bluetooth DSP",
                    color = textMuted,
                    fontSize = 12.sp
                )
            }
            Button(
                onClick = {
                    bypassed = !bypassed
                    engine?.setBypassed(bypassed)
                },
                colors = ButtonDefaults.buttonColors(
                    containerColor = if (bypassed) surface else accent,
                    contentColor = if (bypassed) textMuted else bg
                ),
                shape = RoundedCornerShape(12.dp)
            ) {
                Text(if (bypassed) "Bypassed" else "EQ On", fontWeight = FontWeight.SemiBold)
            }
        }

        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(presets.keys.toList()) { name ->
                OutlinedButton(
                    onClick = {
                        val vals = presets[name] ?: return@OutlinedButton
                        vals.forEachIndexed { idx, v ->
                            gains[idx] = v
                            engine?.setBandGain(idx, v)
                        }
                    },
                    shape = RoundedCornerShape(12.dp),
                    colors = ButtonDefaults.outlinedButtonColors(
                        containerColor = surface,
                        contentColor = textPrimary
                    )
                ) {
                    Text(name, fontSize = 12.sp)
                }
            }
        }

        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .background(surface, RoundedCornerShape(16.dp))
                .border(1.dp, border, RoundedCornerShape(16.dp))
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp)
        ) {
            itemsIndexed(bandLabels) { index, label ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = "${label}Hz",
                        color = textMuted,
                        fontSize = 12.sp,
                        modifier = Modifier.width(50.dp)
                    )
                    Slider(
                        value = gains[index],
                        onValueChange = { raw ->
                            val snapped = (raw * 10f).roundToInt() / 10f
                            gains[index] = snapped
                            engine?.setBandGain(index, snapped)
                        },
                        valueRange = -12f..12f,
                        modifier = Modifier.weight(1f),
                        colors = SliderDefaults.colors(
                            thumbColor = textPrimary,
                            activeTrackColor = accent,
                            inactiveTrackColor = border
                        )
                    )
                    Text(
                        text = "${if (gains[index] > 0) "+" else ""}${gains[index]}",
                        color = textPrimary,
                        fontSize = 12.sp,
                        modifier = Modifier.width(44.dp)
                    )
                }
            }
        }

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(surface, RoundedCornerShape(16.dp))
                .border(1.dp, border, RoundedCornerShape(16.dp))
                .padding(14.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text("Preamp Gain", color = textPrimary, fontSize = 13.sp, fontWeight = FontWeight.Medium)
                Text("$preamp dB", color = accent, fontSize = 13.sp)
            }
            Slider(
                value = preamp,
                onValueChange = { raw ->
                    val snapped = (raw * 2f).roundToInt() / 2f
                    preamp = snapped
                    engine?.setPreamp(snapped)
                },
                valueRange = -12f..12f,
                colors = SliderDefaults.colors(
                    thumbColor = textPrimary,
                    activeTrackColor = accent,
                    inactiveTrackColor = border
                )
            )
        }
    }
}
