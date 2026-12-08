package com.aethereq

import android.Manifest
import android.app.Activity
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
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.core.view.WindowCompat
import com.aethereq.audio.EqForegroundService
import kotlin.math.roundToInt

data class WadaColorTheme(
    val id: String,
    val name: String,
    val shortName: String,
    val code: String,
    val isDark: Boolean,
    val bg: Color,
    val surface: Color,
    val surfaceAlt: Color,
    val border: Color,
    val text: Color,
    val textMuted: Color,
    val primary: Color,
    val accent: Color
)

data class AndroidEqPreset(
    val id: String,
    val name: String,
    val gains: List<Float>,
    val preamp: Float
)

val WADA_THEMES = listOf(
    WadaColorTheme(
        id = "wada-indigo-vermilion",
        name = "Indigo · Mist · Vermilion",
        shortName = "Wada 142",
        code = "No. 142",
        isDark = true,
        bg = Color(0xFF111827),
        surface = Color(0xFF182235),
        surfaceAlt = Color(0xFF0E1421),
        border = Color(0xFF2A3854),
        text = Color(0xFFF3F1EC),
        textMuted = Color(0xFF99A8C2),
        primary = Color(0xFF7FA3D1),
        accent = Color(0xFFE84A27)
    ),
    WadaColorTheme(
        id = "wada-sumi-citron",
        name = "Sumi · Sand · Citron",
        shortName = "Wada 089",
        code = "No. 089",
        isDark = true,
        bg = Color(0xFF161513),
        surface = Color(0xFF201E1B),
        surfaceAlt = Color(0xFF11100E),
        border = Color(0xFF34302A),
        text = Color(0xFFF2EDE4),
        textMuted = Color(0xFFA89F91),
        primary = Color(0xFFC9B18A),
        accent = Color(0xFFD4E128)
    ),
    WadaColorTheme(
        id = "wada-plum-coral",
        name = "Aubergine · Celadon · Coral",
        shortName = "Wada 318",
        code = "No. 318",
        isDark = true,
        bg = Color(0xFF1A131E),
        surface = Color(0xFF241B29),
        surfaceAlt = Color(0xFF140E17),
        border = Color(0xFF392B42),
        text = Color(0xFFF4EFF6),
        textMuted = Color(0xFFB3A3BC),
        primary = Color(0xFF76B5A4),
        accent = Color(0xFFF25C66)
    ),
    WadaColorTheme(
        id = "wada-cedar-ochre",
        name = "Cedar · Jade · Ochre",
        shortName = "Wada 264",
        code = "No. 264",
        isDark = true,
        bg = Color(0xFF0F1A17),
        surface = Color(0xFF152521),
        surfaceAlt = Color(0xFF0A1310),
        border = Color(0xFF253D36),
        text = Color(0xFFEFF3F0),
        textMuted = Color(0xFF92ABA3),
        primary = Color(0xFF6EB59E),
        accent = Color(0xFFE89B3C)
    ),
    WadaColorTheme(
        id = "wada-obsidian-tangerine",
        name = "Obsidian · Iris · Tangerine",
        shortName = "Wada 112",
        code = "No. 112",
        isDark = true,
        bg = Color(0xFF121118),
        surface = Color(0xFF1A1824),
        surfaceAlt = Color(0xFF0D0C12),
        border = Color(0xFF2F2C40),
        text = Color(0xFFF2EFF7),
        textMuted = Color(0xFFA49EB8),
        primary = Color(0xFF9A94D4),
        accent = Color(0xFFF26D3D)
    ),
    WadaColorTheme(
        id = "wada-iron-chartreuse",
        name = "Iron · Rose Ash · Chartreuse",
        shortName = "Wada 054",
        code = "No. 054",
        isDark = true,
        bg = Color(0xFF141517),
        surface = Color(0xFF1D1F22),
        surfaceAlt = Color(0xFF0F1012),
        border = Color(0xFF31343A),
        text = Color(0xFFF2F0EE),
        textMuted = Color(0xFFA3A09E),
        primary = Color(0xFFD1949B),
        accent = Color(0xFFBFE038)
    ),
    WadaColorTheme(
        id = "wada-espresso-scarlet",
        name = "Espresso · Glaze · Scarlet",
        shortName = "Wada 339",
        code = "No. 339",
        isDark = true,
        bg = Color(0xFF171210),
        surface = Color(0xFF221B18),
        surfaceAlt = Color(0xFF110D0B),
        border = Color(0xFF3A2E29),
        text = Color(0xFFF5EFEA),
        textMuted = Color(0xFFB3A39A),
        primary = Color(0xFF8BB4C7),
        accent = Color(0xFFE0483B)
    ),
    WadaColorTheme(
        id = "wada-abyssal-amber",
        name = "Abyssal · Seafoam · Amber",
        shortName = "Wada 195",
        code = "No. 195",
        isDark = true,
        bg = Color(0xFF0D151B),
        surface = Color(0xFF131F28),
        surfaceAlt = Color(0xFF091015),
        border = Color(0xFF233745),
        text = Color(0xFFECF2F5),
        textMuted = Color(0xFF8CA5B5),
        primary = Color(0xFF68C2BA),
        accent = Color(0xFFF5B731)
    ),
    WadaColorTheme(
        id = "wada-lacquer-magenta",
        name = "Lacquer · Pewter · Peony",
        shortName = "Wada 281",
        code = "No. 281",
        isDark = true,
        bg = Color(0xFF141115),
        surface = Color(0xFF1E1920),
        surfaceAlt = Color(0xFF0E0C0F),
        border = Color(0xFF352D38),
        text = Color(0xFFF3EEF4),
        textMuted = Color(0xFFA89CAD),
        primary = Color(0xFFA6B1BA),
        accent = Color(0xFFE84C8A)
    ),
    WadaColorTheme(
        id = "wada-washi-persimmon",
        name = "Washi · Pine · Persimmon",
        shortName = "Wada 203",
        code = "No. 203",
        isDark = false,
        bg = Color(0xFFF2ECE0),
        surface = Color(0xFFFAF6EE),
        surfaceAlt = Color(0xFFE7DFCF),
        border = Color(0xFFD1C7B4),
        text = Color(0xFF1B221E),
        textMuted = Color(0xFF5B635E),
        primary = Color(0xFF264E41),
        accent = Color(0xFFDE4B26)
    ),
    WadaColorTheme(
        id = "wada-cream-marigold",
        name = "Cream · Cobalt · Marigold",
        shortName = "Wada 176",
        code = "No. 176",
        isDark = false,
        bg = Color(0xFFF4F0E6),
        surface = Color(0xFFFCF9F2),
        surfaceAlt = Color(0xFFE8E2D4),
        border = Color(0xFFD0C8B8),
        text = Color(0xFF162033),
        textMuted = Color(0xFF58647A),
        primary = Color(0xFF1E4688),
        accent = Color(0xFFE58E0D)
    )
)

val ANDROID_PRESETS = listOf(
    AndroidEqPreset("flat", "Flat", List(20) { 0f }, 0f),
    AndroidEqPreset(
        "moondrop-chu2-bass",
        "Chu II Bass+",
        listOf(
            5.0f, 4.5f, 3.0f, 1.0f, -1.5f, -2.5f, -2.0f, -1.0f, 0.0f, 0.5f,
            1.0f, 1.5f, 2.0f, 2.5f, 2.0f, 1.0f, -1.0f, 0.0f, 1.0f, 1.5f
        ),
        -5.5f
    ),
    AndroidEqPreset(
        "harman-oe",
        "Harman OE",
        listOf(
            3.5f, 4.0f, 4.5f, 3.5f, 2.0f, 0.5f, -0.5f, -1.0f, -0.5f, 0.0f,
            0.5f, 1.0f, 1.5f, 2.5f, 3.0f, 2.0f, 0.5f, -0.5f, -1.0f, -1.5f
        ),
        -4.5f
    ),
    AndroidEqPreset(
        "harman-ie",
        "Harman IEM",
        listOf(
            4.5f, 5.0f, 4.5f, 3.0f, 1.5f, 0.0f, -1.0f, -1.5f, -0.5f, 0.0f,
            0.5f, 1.0f, 2.0f, 3.5f, 4.0f, 2.5f, 0.0f, -1.5f, -1.0f, 0.5f
        ),
        -5.0f
    ),
    AndroidEqPreset(
        "diffuse-field",
        "Diffuse Field",
        listOf(
            0.5f, 0.5f, 0.0f, -0.5f, -1.0f, -1.5f, -1.5f, -1.0f, -0.5f, 0.0f,
            0.5f, 1.5f, 2.5f, 3.5f, 3.0f, 2.0f, 1.0f, 0.5f, 1.0f, 0.5f
        ),
        -3.5f
    ),
    AndroidEqPreset(
        "sub-extension",
        "Sub-Bass",
        listOf(
            5.5f, 5.0f, 4.0f, 2.5f, 1.0f, -0.5f, -1.0f, -1.0f, -0.5f, 0.0f,
            0.0f, 0.5f, 1.0f, 1.5f, 1.5f, 1.0f, 0.5f, 1.0f, 1.5f, 1.0f
        ),
        -4.5f
    ),
    AndroidEqPreset(
        "vocal-acoustic",
        "Vocal & Acoustic",
        listOf(
            -1.5f, -1.5f, -1.0f, -0.5f, 0.0f, 0.5f, 0.5f, -1.0f, -1.5f, 0.0f,
            1.0f, 2.0f, 3.0f, 3.5f, 3.0f, 2.0f, 1.0f, 1.5f, 2.0f, 1.0f
        ),
        -3.0f
    )
)

class MainActivity : ComponentActivity() {

    private var isBound = false
    private val serviceRef = mutableStateOf<EqForegroundService?>(null)

    private val connection = object : ServiceConnection {
        override fun onServiceConnected(name: ComponentName?, service: IBinder?) {
            val binder = service as EqForegroundService.LocalBinder
            isBound = true
            serviceRef.value = binder.getService()
        }

        override fun onServiceDisconnected(name: ComponentName?) {
            isBound = false
            serviceRef.value = null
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
            AetherEqScreen(service = serviceRef.value)
        }
    }

    private fun requestRuntimePermissions() {
        val needed = mutableListOf<String>()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.BLUETOOTH_CONNECT
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            needed.add(Manifest.permission.BLUETOOTH_CONNECT)
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(
                this,
                Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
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

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun AetherEqScreen(service: EqForegroundService?) {
    val context = LocalContext.current
    val view = LocalView.current
    val prefs = remember { context.getSharedPreferences("aethereq_android_v2", Context.MODE_PRIVATE) }

    val bandLabels = remember {
        listOf(
            "25", "32", "45", "63", "90", "125", "180", "250", "355", "500",
            "710", "1k", "1.4k", "2k", "2.8k", "4k", "5.6k", "8k", "12k", "16k"
        )
    }

    var themeId by remember {
        mutableStateOf(prefs.getString("theme_id", WADA_THEMES[0].id) ?: WADA_THEMES[0].id)
    }
    var activePresetId by remember {
        mutableStateOf(prefs.getString("preset_id", "flat") ?: "flat")
    }
    val gains = remember {
        val savedStr = prefs.getString("gains_csv", null)
        val parsed = savedStr?.split(",")?.mapNotNull { it.toFloatOrNull() }
        val initial = if (parsed != null && parsed.size == 20) parsed else List(20) { 0f }
        mutableStateListOf(*initial.toTypedArray())
    }
    var preamp by remember { mutableFloatStateOf(prefs.getFloat("preamp", 0f)) }
    var bypassed by remember { mutableStateOf(prefs.getBoolean("bypassed", false)) }
    var selectedBandIndex by remember { mutableIntStateOf(3) }
    var showPaletteSheet by remember { mutableStateOf(false) }

    val theme = WADA_THEMES.find { it.id == themeId } ?: WADA_THEMES[0]

    // Sync system bars with active dark/paper-light Sanzo Wada palette
    SideEffect {
        val window = (view.context as? Activity)?.window ?: return@SideEffect
        @Suppress("DEPRECATION")
        window.statusBarColor = theme.bg.toArgb()
        @Suppress("DEPRECATION")
        window.navigationBarColor = theme.bg.toArgb()
        val controller = WindowCompat.getInsetsController(window, view)
        controller.isAppearanceLightStatusBars = !theme.isDark
        controller.isAppearanceLightNavigationBars = !theme.isDark
    }

    // Push saved curve whenever foreground DSP service binds
    LaunchedEffect(service) {
        service?.applyAll(gains.toList(), preamp, bypassed)
    }

    // Persist user curve & palette locally
    fun savePrefs() {
        prefs.edit()
            .putString("theme_id", themeId)
            .putString("preset_id", activePresetId)
            .putString("gains_csv", gains.joinToString(","))
            .putFloat("preamp", preamp)
            .putBoolean("bypassed", bypassed)
            .apply()
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(theme.bg)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(horizontal = 16.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Top Header with Sanzo Wada 3-Color Palette Selector + EQ Power Toggle
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "AetherEQ",
                    color = theme.primary,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    text = service?.connectedBluetoothName?.let { "$it · 20-Band DSP" }
                        ?: "20-Band System Bluetooth DSP",
                    color = theme.textMuted,
                    fontSize = 11.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
            }

            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                // Sanzo Wada 3-Color Swatch Button
                Row(
                    modifier = Modifier
                        .height(40.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(theme.surface)
                        .border(1.dp, theme.border, RoundedCornerShape(12.dp))
                        .clickable { showPaletteSheet = true }
                        .padding(horizontal = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = theme.shortName,
                        color = theme.text,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium
                    )
                    Row(horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(RoundedCornerShape(3.dp))
                                .background(theme.bg)
                                .border(0.75.dp, theme.border, RoundedCornerShape(3.dp))
                        )
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(RoundedCornerShape(3.dp))
                                .background(theme.primary)
                        )
                        Box(
                            modifier = Modifier
                                .size(10.dp)
                                .clip(RoundedCornerShape(3.dp))
                                .background(theme.accent)
                        )
                    }
                }

                // EQ On / Bypassed Button
                Box(
                    modifier = Modifier
                        .height(40.dp)
                        .clip(RoundedCornerShape(12.dp))
                        .background(if (bypassed) theme.surface else theme.accent.copy(alpha = 0.16f))
                        .border(
                            1.dp,
                            if (bypassed) theme.border else theme.accent,
                            RoundedCornerShape(12.dp)
                        )
                        .clickable {
                            bypassed = !bypassed
                            service?.setBypassed(bypassed)
                            savePrefs()
                        }
                        .padding(horizontal = 14.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = if (bypassed) "Bypass" else "EQ On",
                        color = if (bypassed) theme.textMuted else theme.accent,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }

        // Preset Pills Row
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(ANDROID_PRESETS) { preset ->
                val isSelected = activePresetId == preset.id
                Box(
                    modifier = Modifier
                        .height(36.dp)
                        .clip(RoundedCornerShape(11.dp))
                        .background(if (isSelected) theme.primary else theme.surface)
                        .border(
                            1.dp,
                            if (isSelected) theme.primary else theme.border,
                            RoundedCornerShape(11.dp)
                        )
                        .clickable {
                            activePresetId = preset.id
                            preset.gains.forEachIndexed { idx, v -> gains[idx] = v }
                            preamp = preset.preamp
                            if (bypassed) bypassed = false
                            service?.applyAll(preset.gains, preset.preamp, false)
                            savePrefs()
                        }
                        .padding(horizontal = 12.dp),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = preset.name,
                        color = if (isSelected) theme.bg else theme.text,
                        fontSize = 12.sp,
                        fontWeight = if (isSelected) FontWeight.SemiBold else FontWeight.Medium
                    )
                }
            }
        }

        // 20-Band Sanzo Wada Live Curve Graph
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(theme.surface)
                .border(1.dp, theme.border, RoundedCornerShape(16.dp))
                .padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                val activeGain = gains[selectedBandIndex]
                val sign = if (activeGain > 0f) "+" else ""
                Text(
                    text = "B${selectedBandIndex + 1} · ${bandLabels[selectedBandIndex]} Hz · $sign${"%.1f".format(activeGain)} dB",
                    color = theme.textMuted,
                    fontSize = 11.sp,
                    fontFamily = FontFamily.Monospace
                )
                Text(
                    text = if (bypassed) "BYPASSED" else "20-BAND DSP",
                    color = if (bypassed) theme.textMuted else theme.accent,
                    fontSize = 11.sp,
                    fontWeight = FontWeight.SemiBold,
                    fontFamily = FontFamily.Monospace
                )
            }

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(104.dp)
                    .clip(RoundedCornerShape(12.dp))
                    .background(theme.surfaceAlt)
                    .border(1.dp, theme.border, RoundedCornerShape(12.dp))
            ) {
                Canvas(modifier = Modifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 10.dp)) {
                    val w = size.width
                    val h = size.height
                    val midY = h / 2f

                    // +/- 6 dB and 0 dB reference gridlines
                    drawLine(
                        color = theme.border.copy(alpha = 0.6f),
                        start = Offset(0f, h * 0.25f),
                        end = Offset(w, h * 0.25f),
                        strokeWidth = 1f
                    )
                    drawLine(
                        color = theme.border,
                        start = Offset(0f, midY),
                        end = Offset(w, midY),
                        strokeWidth = 1.5f
                    )
                    drawLine(
                        color = theme.border.copy(alpha = 0.6f),
                        start = Offset(0f, h * 0.75f),
                        end = Offset(w, h * 0.75f),
                        strokeWidth = 1f
                    )

                    val pts = gains.mapIndexed { i, g ->
                        val x = if (gains.size > 1) (i.toFloat() / (gains.size - 1)) * w else w / 2f
                        val effectiveG = if (bypassed) 0f else g
                        val y = midY - (effectiveG / 12f) * (h * 0.45f)
                        Offset(x, y)
                    }

                    if (pts.isNotEmpty()) {
                        val linePath = Path().apply {
                            moveTo(pts.first().x, pts.first().y)
                            for (i in 0 until pts.size - 1) {
                                val p0 = pts[i]
                                val p1 = pts[i + 1]
                                val cx = (p0.x + p1.x) / 2f
                                cubicTo(cx, p0.y, cx, p1.y, p1.x, p1.y)
                            }
                        }
                        val fillPath = Path().apply {
                            addPath(linePath)
                            lineTo(pts.last().x, midY)
                            lineTo(pts.first().x, midY)
                            close()
                        }

                        val curveColor = if (bypassed) theme.textMuted else theme.primary
                        drawPath(
                            path = fillPath,
                            brush = Brush.verticalGradient(
                                colors = listOf(
                                    curveColor.copy(alpha = 0.26f),
                                    curveColor.copy(alpha = 0.03f)
                                )
                            )
                        )
                        drawPath(
                            path = linePath,
                            color = curveColor,
                            style = Stroke(
                                width = 3.2f,
                                cap = StrokeCap.Round,
                                join = StrokeJoin.Round
                            )
                        )

                        pts.forEachIndexed { idx, pt ->
                            val isSel = idx == selectedBandIndex
                            if (isSel) {
                                drawCircle(
                                    color = theme.accent.copy(alpha = 0.24f),
                                    radius = 12f,
                                    center = pt
                                )
                                drawCircle(
                                    color = theme.accent,
                                    radius = 6f,
                                    center = pt
                                )
                            } else {
                                drawCircle(
                                    color = theme.surfaceAlt,
                                    radius = 4f,
                                    center = pt
                                )
                                drawCircle(
                                    color = curveColor,
                                    radius = 3f,
                                    center = pt
                                )
                            }
                        }
                    }
                }
            }
        }

        // 20-Band Sliders List
        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(theme.surface)
                .border(1.dp, theme.border, RoundedCornerShape(16.dp))
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp)
        ) {
            itemsIndexed(bandLabels) { index, label ->
                val isSelected = selectedBandIndex == index
                val gain = gains[index]
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(10.dp))
                        .background(if (isSelected) theme.surfaceAlt else Color.Transparent)
                        .clickable { selectedBandIndex = index }
                        .padding(horizontal = 8.dp, vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        text = if (label.endsWith("k")) label else "${label}Hz",
                        color = if (isSelected) theme.accent else theme.textMuted,
                        fontSize = 11.sp,
                        fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier.width(46.dp)
                    )
                    Slider(
                        value = gain,
                        onValueChange = { raw ->
                            selectedBandIndex = index
                            activePresetId = "custom"
                            val snapped = (raw * 10f).roundToInt() / 10f
                            gains[index] = snapped
                            service?.setBandGain(index, snapped)
                        },
                        onValueChangeFinished = { savePrefs() },
                        valueRange = -12f..12f,
                        modifier = Modifier.weight(1f),
                        colors = SliderDefaults.colors(
                            thumbColor = if (isSelected) theme.accent else theme.text,
                            activeTrackColor = if (isSelected) theme.accent else theme.primary,
                            inactiveTrackColor = theme.border
                        )
                    )
                    Text(
                        text = "${if (gain > 0f) "+" else ""}${"%.1f".format(gain)}",
                        color = if (isSelected) theme.accent else theme.text,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        fontFamily = FontFamily.Monospace,
                        modifier = Modifier.width(42.dp)
                    )
                }
            }
        }

        // Preamp Card
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(theme.surface)
                .border(1.dp, theme.border, RoundedCornerShape(16.dp))
                .padding(horizontal = 14.dp, vertical = 10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = "Preamp Headroom",
                    color = theme.text,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
                Text(
                    text = "${if (preamp > 0f) "+" else ""}${"%.1f".format(preamp)} dB",
                    color = theme.accent,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold,
                    fontFamily = FontFamily.Monospace
                )
            }
            Slider(
                value = preamp,
                onValueChange = { raw ->
                    activePresetId = "custom"
                    val snapped = (raw * 2f).roundToInt() / 2f
                    preamp = snapped
                    service?.setPreamp(snapped)
                },
                onValueChangeFinished = { savePrefs() },
                valueRange = -12f..12f,
                colors = SliderDefaults.colors(
                    thumbColor = theme.text,
                    activeTrackColor = theme.primary,
                    inactiveTrackColor = theme.border
                )
            )
        }
    }

    // Bottom Sheet with all 11 Sanzo Wada 3-Color Combinations
    if (showPaletteSheet) {
        val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            onDismissRequest = { showPaletteSheet = false },
            sheetState = sheetState,
            containerColor = theme.surface,
            contentColor = theme.text
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .navigationBarsPadding()
                    .padding(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 4.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = "Sanzo Wada · 3-Color Palettes",
                        color = theme.text,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = "Haishoku",
                        color = theme.textMuted,
                        fontSize = 11.sp,
                        fontFamily = FontFamily.Monospace
                    )
                }

                LazyColumn(
                    modifier = Modifier.heightIn(max = 420.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    items(WADA_THEMES) { item ->
                        val selected = item.id == theme.id
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(14.dp))
                                .background(if (selected) theme.surfaceAlt else Color.Transparent)
                                .border(
                                    1.dp,
                                    if (selected) item.accent else theme.border.copy(alpha = 0.6f),
                                    RoundedCornerShape(14.dp)
                                )
                                .clickable {
                                    themeId = item.id
                                    savePrefs()
                                    showPaletteSheet = false
                                }
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = item.name,
                                    color = if (selected) item.accent else theme.text,
                                    fontSize = 13.sp,
                                    fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium
                                )
                                Text(
                                    text = "${item.code} · ${if (item.isDark) "Dark" else "Paper Light"}",
                                    color = theme.textMuted,
                                    fontSize = 11.sp,
                                    fontFamily = FontFamily.Monospace
                                )
                            }

                            Row(
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clip(CircleShape)
                                        .background(item.bg)
                                        .border(1.dp, theme.border, CircleShape)
                                )
                                Box(
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clip(CircleShape)
                                        .background(item.primary)
                                        .border(1.dp, theme.border, CircleShape)
                                )
                                Box(
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clip(CircleShape)
                                        .background(item.accent)
                                        .border(1.dp, theme.border, CircleShape)
                                )
                            }
                        }
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))
            }
        }
    }
}
