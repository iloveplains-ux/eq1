import React, { useState } from 'react';
import { Check, Copy, Download, FileCode2, Smartphone } from 'lucide-react';
import { ColorTheme } from '../audio/colorThemes';
import { BluetoothDeviceProfile, EqPreset } from '../audio/eqPresets';

interface AndroidExportPanelProps {
  gains: number[];
  preamp: number;
  bassBoost: number;
  stereoWidth: number;
  presets: EqPreset[];
  devices: BluetoothDeviceProfile[];
  theme: ColorTheme;
}

const KOTLIN_DSP_SNIPPET = `// android/app/src/main/java/com/aethereq/audio/EqualizerEngine.kt
// Attaches Android DynamicsProcessing (API 28+) with 20 Pre-EQ bands
val config = DynamicsProcessing.Config.Builder(
    DynamicsProcessing.VARIANT_FAVOR_FREQUENCY_RESOLUTION,
    1, true, 20, false, 0, true, 0, true
).build()

val dp = DynamicsProcessing(0, audioSessionId, config).apply {
    enabled = true
    setInputGainAllChannelsTo(preampDb)
}

bandFrequencies.forEachIndexed { index, cutoffHz ->
    val band = DynamicsProcessing.EqBand(true, cutoffHz, gainsDb[index])
    dp.setPreEqBandAllChannelsTo(index, band)
}`;

export const AndroidExportPanel: React.FC<AndroidExportPanelProps> = ({
  gains,
  preamp,
  bassBoost,
  stereoWidth,
  presets,
  devices,
  theme,
}) => {
  const [copied, setCopied] = useState(false);

  const downloadPresetBundle = () => {
    const payload = {
      app: 'AetherEQ',
      exportedAt: new Date().toISOString(),
      activeCurve: {
        frequenciesHz: [
          25, 32, 45, 63, 90, 125, 180, 250, 355, 500, 710, 1000, 1400, 2000, 2800, 4000, 5600,
          8000, 12000, 16000,
        ],
        gainsDb: gains,
        preampDb: preamp,
        bassBoostDb: bassBoost,
        stereoWidthPct: stereoWidth,
      },
      presets,
      bluetoothProfiles: devices,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'aethereq-profiles.json';
    a.click();
    URL.revokeObjectURL(url);
  };

  const copyKotlin = async () => {
    await navigator.clipboard.writeText(KOTLIN_DSP_SNIPPET);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <section
      className="rounded-2xl border p-5 space-y-5"
      style={{
        backgroundColor: theme.surface,
        borderColor: theme.border,
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold" style={{ color: theme.text }}>
            Android APK &amp; GitHub Build
          </h2>
          <p className="text-xs mt-0.5" style={{ color: theme.textMuted }}>
            Native Kotlin project included alongside the live PWA preview
          </p>
        </div>
        <Smartphone className="w-5 h-5 shrink-0" style={{ color: theme.accent }} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div
          className="rounded-xl border p-4 space-y-1.5"
          style={{
            backgroundColor: theme.surfaceAlt,
            borderColor: theme.border,
          }}
        >
          <div className="text-xs font-semibold" style={{ color: theme.text }}>
            1. Installable Android PWA
          </div>
          <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
            Install directly from Chrome on Android. Equalizes built-in test signals and local
            MP3/FLAC/WAV files routed to your Bluetooth headphones.
          </p>
        </div>
        <div
          className="rounded-xl border p-4 space-y-1.5"
          style={{
            backgroundColor: theme.surfaceAlt,
            borderColor: theme.border,
          }}
        >
          <div className="text-xs font-semibold" style={{ color: theme.text }}>
            2. Native System-Wide APK
          </div>
          <p className="text-xs leading-relaxed" style={{ color: theme.textMuted }}>
            Full Kotlin + Jetpack Compose project in <span className="font-mono">/android</span>{' '}
            using Android <span className="font-mono">DynamicsProcessing</span> &amp;{' '}
            <span className="font-mono">BluetoothA2dp</span> for Spotify/YouTube.
          </p>
        </div>
      </div>

      <div
        className="rounded-xl border p-4 space-y-2.5"
        style={{
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
        }}
      >
        <div className="flex items-center gap-2 text-xs font-semibold" style={{ color: theme.text }}>
          <FileCode2 className="w-4 h-4" style={{ color: theme.accent }} />
          <span>Download APK via GitHub Actions</span>
        </div>
        <ol className="space-y-1.5 text-xs leading-relaxed" style={{ color: theme.textMuted }}>
          <li>1. Export this project to your GitHub repository.</li>
          <li>
            2. Push to <span className="font-mono">main</span> — the included{' '}
            <span className="font-mono">.github/workflows/android-apk.yml</span> workflow compiles
            the debug APK automatically.
          </li>
          <li>
            3. Download the <span className="font-mono">AetherEQ-debug.apk</span> artifact from the
            GitHub Actions tab straight onto your Android phone.
          </li>
        </ol>
      </div>

      <div
        className="rounded-xl border overflow-hidden"
        style={{
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
        }}
      >
        <div
          className="flex items-center justify-between px-3.5 py-2 border-b"
          style={{ borderColor: theme.border }}
        >
          <span className="font-mono text-[11px]" style={{ color: theme.textMuted }}>
            android/app/.../EqualizerEngine.kt
          </span>
          <button
            type="button"
            onClick={copyKotlin}
            className="inline-flex items-center gap-1.5 min-h-[32px] px-2.5 rounded-lg text-xs cursor-pointer"
            style={{ color: copied ? '#10B981' : theme.text }}
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </>
            )}
          </button>
        </div>
        <pre
          className="p-3.5 text-[11px] font-mono overflow-x-auto leading-relaxed"
          style={{ color: theme.text }}
        >
          {KOTLIN_DSP_SNIPPET}
        </pre>
      </div>

      <button
        type="button"
        onClick={downloadPresetBundle}
        className="w-full min-h-[44px] px-4 py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 cursor-pointer"
        style={{
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
          color: theme.text,
        }}
      >
        <Download className="w-4 h-4" style={{ color: theme.accent }} />
        <span>Export Active Curves &amp; Bluetooth Profiles (.json)</span>
      </button>
    </section>
  );
};
