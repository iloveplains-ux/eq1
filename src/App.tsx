import React, { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  Copy,
  FolderOpen,
  Music2,
  Palette,
  Pause,
  Play,
  Plus,
  Power,
  RotateCcw,
  ShieldCheck,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { eqEngine, SYNTH_TRACKS } from './audio/eqEngine';
import { COLOR_THEMES, ColorTheme } from './audio/colorThemes';
import {
  BluetoothDeviceProfile,
  CrossfeedMode,
  DEFAULT_20_BANDS,
  DEFAULT_BLUETOOTH_PROFILES,
  EqBandConfig,
  EqPreset,
  FACTORY_PRESETS,
  SubsonicFilterMode,
} from './audio/eqPresets';
import { EqCurveCanvas } from './components/EqCurveCanvas';
import { BandFaders } from './components/BandFaders';
import { BandInspector } from './components/BandInspector';
import { AudioPlayerPanel } from './components/AudioPlayerPanel';
import { BluetoothDevicePanel } from './components/BluetoothDevicePanel';
import { AndroidExportPanel } from './components/AndroidExportPanel';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { useAudioPlayer } from './hooks/useAudioPlayer';

type MobileTab = 'eq' | 'player' | 'bluetooth' | 'android';

const STORAGE_KEY = 'aethereq_state_v3';

function makeBandsFromGains(gains: number[]): EqBandConfig[] {
  return DEFAULT_20_BANDS.map((def, i) => ({
    ...def,
    gain: gains[i] ?? 0,
  }));
}

interface CurveSnapshot {
  bands: EqBandConfig[];
  preamp: number;
  bassBoost: number;
  stereoWidth: number;
  crossfeed: CrossfeedMode;
  subsonicHz: SubsonicFilterMode;
  activePresetId: string;
}

interface SavedState {
  activeSlot: 'A' | 'B';
  slotA: CurveSnapshot;
  slotB: CurveSnapshot;
  masterVolume: number;
  bypassed: boolean;
  autoGain: boolean;
  limiter: boolean;
  themeId: string;
  customPresets: EqPreset[];
  bluetoothProfiles: BluetoothDeviceProfile[];
  activeDeviceId: string;
}

function makeDefaultSnapshot(preset: EqPreset = FACTORY_PRESETS[0]): CurveSnapshot {
  return {
    bands: makeBandsFromGains(preset.gains),
    preamp: preset.preamp,
    bassBoost: preset.bassBoost,
    stereoWidth: preset.stereoWidth,
    crossfeed: preset.crossfeed ?? 'off',
    subsonicHz: preset.subsonicHz ?? 0,
    activePresetId: preset.id,
  };
}

function loadSavedState(): SavedState {
  const fallback: SavedState = {
    activeSlot: 'A',
    slotA: makeDefaultSnapshot(FACTORY_PRESETS[0]),
    slotB: makeDefaultSnapshot(FACTORY_PRESETS[1]),
    masterVolume: 0.85,
    bypassed: false,
    autoGain: false,
    limiter: true,
    themeId: COLOR_THEMES[0].id,
    customPresets: [],
    bluetoothProfiles: DEFAULT_BLUETOOTH_PROFILES,
    activeDeviceId: DEFAULT_BLUETOOTH_PROFILES[0].id,
  };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<SavedState>;
    const validSlotA =
      parsed.slotA && Array.isArray(parsed.slotA.bands) && parsed.slotA.bands.length === 20
        ? parsed.slotA
        : fallback.slotA;
    const validSlotB =
      parsed.slotB && Array.isArray(parsed.slotB.bands) && parsed.slotB.bands.length === 20
        ? parsed.slotB
        : fallback.slotB;
    return {
      ...fallback,
      ...parsed,
      slotA: validSlotA,
      slotB: validSlotB,
      bluetoothProfiles:
        Array.isArray(parsed.bluetoothProfiles) &&
        parsed.bluetoothProfiles.length > 0 &&
        parsed.bluetoothProfiles[0].gains.length === 20
          ? parsed.bluetoothProfiles
          : fallback.bluetoothProfiles,
      customPresets: Array.isArray(parsed.customPresets)
        ? parsed.customPresets.filter((p) => p.gains.length === 20)
        : [],
    };
  } catch {
    return fallback;
  }
}

export default function App() {
  const [initial] = useState<SavedState>(() => loadSavedState());

  const [mobileTab, setMobileTab] = useState<MobileTab>('eq');
  const [activeSlot, setActiveSlot] = useState<'A' | 'B'>(initial.activeSlot);
  const [slotA, setSlotA] = useState<CurveSnapshot>(initial.slotA);
  const [slotB, setSlotB] = useState<CurveSnapshot>(initial.slotB);
  const [selectedBandIndex, setSelectedBandIndex] = useState<number>(3);

  const [masterVolume, setMasterVolume] = useState<number>(initial.masterVolume);
  const [bypassed, setBypassed] = useState<boolean>(initial.bypassed);
  const [autoGain, setAutoGain] = useState<boolean>(initial.autoGain);
  const [limiter, setLimiter] = useState<boolean>(initial.limiter);
  const [themeId, setThemeId] = useState<string>(initial.themeId);
  const [showThemePicker, setShowThemePicker] = useState<boolean>(false);

  const [customPresets, setCustomPresets] = useState<EqPreset[]>(initial.customPresets);
  const [bluetoothProfiles, setBluetoothProfiles] = useState<BluetoothDeviceProfile[]>(
    initial.bluetoothProfiles
  );
  const [activeDeviceId, setActiveDeviceId] = useState<string>(initial.activeDeviceId);

  const [showSavePreset, setShowSavePreset] = useState<boolean>(false);
  const [newPresetName, setNewPresetName] = useState<string>('');
  const quickFileInputRef = useRef<HTMLInputElement | null>(null);

  const player = useAudioPlayer();

  const theme: ColorTheme = COLOR_THEMES.find((t) => t.id === themeId) ?? COLOR_THEMES[0];

  const activeCurve = activeSlot === 'A' ? slotA : slotB;
  const setActiveCurve = (updater: (prev: CurveSnapshot) => CurveSnapshot) => {
    if (activeSlot === 'A') {
      setSlotA(updater);
    } else {
      setSlotB(updater);
    }
  };

  useEffect(() => {
    eqEngine.setBands(activeCurve.bands);
    eqEngine.setPreamp(activeCurve.preamp);
    eqEngine.setBassBoost(activeCurve.bassBoost);
    eqEngine.setStereoWidth(activeCurve.stereoWidth);
    eqEngine.setCrossfeedMode(activeCurve.crossfeed);
    eqEngine.setSubsonicFilter(activeCurve.subsonicHz);
  }, [activeCurve]);

  useEffect(() => {
    eqEngine.setMasterVolume(masterVolume);
  }, [masterVolume]);

  useEffect(() => {
    eqEngine.setBypassed(bypassed);
  }, [bypassed]);

  useEffect(() => {
    eqEngine.setAutoGainEnabled(autoGain);
  }, [autoGain]);

  useEffect(() => {
    eqEngine.setLimiterEnabled(limiter);
  }, [limiter]);

  useEffect(() => {
    try {
      const payload: SavedState = {
        activeSlot,
        slotA,
        slotB,
        masterVolume,
        bypassed,
        autoGain,
        limiter,
        themeId,
        customPresets,
        bluetoothProfiles,
        activeDeviceId,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // ignore
    }
  }, [
    activeSlot,
    slotA,
    slotB,
    masterVolume,
    bypassed,
    autoGain,
    limiter,
    themeId,
    customPresets,
    bluetoothProfiles,
    activeDeviceId,
  ]);

  const allPresets = [...FACTORY_PRESETS, ...customPresets];

  const handleChangeBandGain = (index: number, db: number) => {
    setActiveCurve((prev) => ({
      ...prev,
      activePresetId: 'custom',
      bands: prev.bands.map((b, i) => (i === index ? { ...b, gain: db } : b)),
    }));
  };

  const handleChangeBandParam = (index: number, patch: Partial<EqBandConfig>) => {
    setActiveCurve((prev) => ({
      ...prev,
      activePresetId: 'custom',
      bands: prev.bands.map((b, i) => (i === index ? { ...b, ...patch } : b)),
    }));
  };

  const handleResetBand = (index: number) => {
    const def = DEFAULT_20_BANDS[index];
    handleChangeBandParam(index, {
      frequency: def.defaultFreq,
      type: def.type,
      q: def.q,
      gain: 0,
    });
  };

  const applyPreset = (preset: EqPreset) => {
    setActiveCurve(() => ({
      bands: makeBandsFromGains(preset.gains),
      preamp: preset.preamp,
      bassBoost: preset.bassBoost,
      stereoWidth: preset.stereoWidth,
      crossfeed: preset.crossfeed ?? 'off',
      subsonicHz: preset.subsonicHz ?? 0,
      activePresetId: preset.id,
    }));
    if (bypassed) setBypassed(false);
  };

  const handleResetFlat = () => {
    applyPreset(FACTORY_PRESETS[0]);
  };

  const handleCopyAToOther = () => {
    if (activeSlot === 'A') {
      setSlotB({ ...slotA, bands: slotA.bands.map((b) => ({ ...b })) });
    } else {
      setSlotA({ ...slotB, bands: slotB.bands.map((b) => ({ ...b })) });
    }
  };

  const handleSaveCustomPreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newPresetName.trim();
    if (!trimmed) return;
    const id = `custom-${Date.now()}`;
    const created: EqPreset = {
      id,
      name: trimmed,
      category: 'Custom',
      gains: activeCurve.bands.map((b) => b.gain),
      preamp: activeCurve.preamp,
      bassBoost: activeCurve.bassBoost,
      stereoWidth: activeCurve.stereoWidth,
      crossfeed: activeCurve.crossfeed,
      subsonicHz: activeCurve.subsonicHz,
    };
    setCustomPresets((prev) => [...prev, created]);
    setActiveCurve((prev) => ({ ...prev, activePresetId: id }));
    setNewPresetName('');
    setShowSavePreset(false);
  };

  const handleDeleteCustomPreset = (id: string) => {
    setCustomPresets((prev) => prev.filter((p) => p.id !== id));
    if (activeCurve.activePresetId === id) {
      setActiveCurve((prev) => ({ ...prev, activePresetId: 'custom' }));
    }
  };

  const handleSelectDevice = (deviceId: string) => {
    setActiveDeviceId(deviceId);
    const found = bluetoothProfiles.find((d) => d.id === deviceId);
    if (found) {
      setActiveCurve((prev) => ({
        ...prev,
        bands: makeBandsFromGains(found.gains),
        preamp: found.preamp,
        bassBoost: found.bassBoost,
        stereoWidth: found.stereoWidth,
        activePresetId: found.presetId,
      }));
      if (bypassed) setBypassed(false);
    }
  };

  const handleSaveCurrentToDevice = (deviceId: string) => {
    setBluetoothProfiles((prev) =>
      prev.map((d) =>
        d.id === deviceId
          ? {
              ...d,
              gains: activeCurve.bands.map((b) => b.gain),
              preamp: activeCurve.preamp,
              bassBoost: activeCurve.bassBoost,
              stereoWidth: activeCurve.stereoWidth,
              presetId: activeCurve.activePresetId,
            }
          : d
      )
    );
  };

  const handleAddDevice = (name: string, type: BluetoothDeviceProfile['deviceType']) => {
    const newId = `bt-${Date.now()}`;
    const profile: BluetoothDeviceProfile = {
      id: newId,
      name,
      deviceType: type,
      codecHint: 'LDAC / AAC',
      presetId: activeCurve.activePresetId,
      gains: activeCurve.bands.map((b) => b.gain),
      preamp: activeCurve.preamp,
      bassBoost: activeCurve.bassBoost,
      stereoWidth: activeCurve.stereoWidth,
      autoConnect: true,
    };
    setBluetoothProfiles((prev) => [profile, ...prev]);
    setActiveDeviceId(newId);
  };

  const activeDevice = bluetoothProfiles.find((d) => d.id === activeDeviceId);
  const activeSynth =
    SYNTH_TRACKS.find((t) => t.id === player.activeSynthId) ?? SYNTH_TRACKS[0];

  return (
    <div
      className="min-h-screen flex flex-col pb-16 lg:pb-6 transition-colors duration-300"
      style={
        {
          backgroundColor: theme.bg,
          color: theme.text,
          '--wada-bg': theme.bg,
          '--wada-surface': theme.surface,
          '--wada-border': theme.border,
          '--wada-text': theme.text,
        } as React.CSSProperties
      }
    >
      <audio
        ref={player.audioRef}
        onTimeUpdate={() => player.setCurrentTime(player.audioRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => player.setDuration(player.audioRef.current?.duration ?? 0)}
        onEnded={() => void player.handleTrackEnded()}
        crossOrigin="anonymous"
      />
      <input
        ref={quickFileInputRef}
        type="file"
        accept="audio/*"
        multiple
        onChange={(e) => {
          if (e.target.files?.length) {
            void player.addFiles(e.target.files);
          }
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Compact Sticky Top Bar */}
      <header
        className="sticky top-0 z-30 h-12 sm:h-14 backdrop-blur-md border-b"
        style={{
          backgroundColor: `${theme.bg}E6`,
          borderColor: theme.border,
        }}
      >
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span
              className="text-base sm:text-lg font-bold tracking-tight whitespace-nowrap shrink-0"
              style={{ color: theme.primary }}
            >
              AetherEQ
            </span>

            {/* Sanzo Wada 3-Color Theme Picker */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowThemePicker((v) => !v)}
                aria-expanded={showThemePicker}
                aria-label="Choose Sanzo Wada 3-color combination"
                className="inline-flex items-center gap-2 min-h-[36px] px-2.5 rounded-xl border text-xs font-medium transition-opacity hover:opacity-90 cursor-pointer"
                style={{
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  color: theme.text,
                }}
              >
                <Palette className="w-3.5 h-3.5 shrink-0" style={{ color: theme.accent }} />
                <span className="hidden sm:inline whitespace-nowrap">{theme.shortName}</span>
                <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
                  <span
                    className="w-2.5 h-2.5 rounded-sm border"
                    style={{ backgroundColor: theme.bg, borderColor: theme.border }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-sm"
                    style={{ backgroundColor: theme.primary }}
                  />
                  <span
                    className="w-2.5 h-2.5 rounded-sm"
                    style={{ backgroundColor: theme.accent }}
                  />
                </span>
              </button>

              {showThemePicker && (
                <div
                  className="absolute left-0 top-full mt-2 w-72 max-h-[70vh] overflow-y-auto rounded-2xl border p-2 shadow-2xl z-50 space-y-1"
                  style={{
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  }}
                  onClick={() => setShowThemePicker(false)}
                >
                  <div
                    className="px-2.5 py-1.5 text-[11px] font-semibold flex items-center justify-between"
                    style={{ color: theme.textMuted }}
                  >
                    <span>Sanzo Wada · 3-Color Combinations</span>
                    <span className="font-mono text-[10px]">Haishoku</span>
                  </div>
                  {COLOR_THEMES.map((th) => {
                    const selected = theme.id === th.id;
                    return (
                      <button
                        key={th.id}
                        type="button"
                        onClick={() => setThemeId(th.id)}
                        className="w-full min-h-[42px] px-2.5 py-1.5 rounded-xl text-left text-xs flex items-center justify-between gap-2 transition-opacity hover:opacity-90 cursor-pointer"
                        style={{
                          backgroundColor: selected ? theme.surfaceAlt : 'transparent',
                          color: selected ? theme.text : theme.textMuted,
                          fontWeight: selected ? 600 : 500,
                        }}
                      >
                        <div className="min-w-0">
                          <div className="truncate" style={{ color: selected ? theme.accent : theme.text }}>
                            {th.name}
                          </div>
                          <div className="text-[10px] font-mono" style={{ color: theme.textMuted }}>
                            {th.code} · {th.isDark ? 'Dark' : 'Paper Light'}
                          </div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <span
                            className="w-3.5 h-3.5 rounded-sm border"
                            style={{ backgroundColor: th.bg, borderColor: theme.border }}
                            title="Ground"
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm border"
                            style={{ backgroundColor: th.primary, borderColor: theme.border }}
                            title="Primary"
                          />
                          <span
                            className="w-3.5 h-3.5 rounded-sm border"
                            style={{ backgroundColor: th.accent, borderColor: theme.border }}
                            title="Pop Accent"
                          />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 text-xs truncate" style={{ color: theme.textMuted }}>
            <span>{activeDevice ? activeDevice.name : 'Default Output'}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {bypassed ? 'Bypassed' : `20-Band Parametric · Slot ${activeSlot}`}
            </span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton theme={theme} />
            <button
              type="button"
              onClick={() => setBypassed((b) => !b)}
              aria-pressed={!bypassed}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={{
                backgroundColor: bypassed ? theme.surface : `rgba(${theme.accentRgb}, 0.14)`,
                borderColor: bypassed ? theme.border : theme.accent,
                color: bypassed ? theme.textMuted : theme.accent,
              }}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{bypassed ? 'Bypassed' : 'EQ On'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Workstation */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-4 sm:py-6">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
          {/* Left Column */}
          <div
            className={`lg:col-span-7 xl:col-span-8 space-y-5 ${
              mobileTab === 'eq' ? 'block' : 'hidden lg:block'
            }`}
          >
            {/* Inline Preview Audio Monitor Bar */}
            <div
              className="rounded-2xl border p-3.5 sm:px-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              style={{
                backgroundColor: theme.surface,
                borderColor: theme.border,
              }}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                {player.sourceMode === 'file' && player.currentTrack?.coverUrl && (
                  <img
                    src={player.currentTrack.coverUrl}
                    alt={player.currentTrack.title}
                    className="w-11 h-11 rounded-xl object-cover border shrink-0"
                    style={{ borderColor: theme.border }}
                  />
                )}

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => void player.prevTrack()}
                    aria-label="Previous track"
                    className="min-h-[40px] min-w-[34px] rounded-lg flex items-center justify-center hover:opacity-80 cursor-pointer"
                    style={{ color: theme.textMuted }}
                  >
                    <SkipBack className="w-4 h-4 fill-current" />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      if (!player.isPlaying && player.sourceMode === 'synth') {
                        void player.startSynth(player.activeSynthId);
                      } else {
                        void player.togglePlayPause();
                      }
                    }}
                    aria-label={player.isPlaying ? 'Pause audio monitor' : 'Play audio monitor'}
                    className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center hover:opacity-90 active:scale-[0.97] transition-all shrink-0 cursor-pointer"
                    style={{
                      backgroundColor: theme.primary,
                      color: theme.bg,
                    }}
                  >
                    {player.isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void player.nextTrack()}
                    aria-label="Next track"
                    className="min-h-[40px] min-w-[34px] rounded-lg flex items-center justify-center hover:opacity-80 cursor-pointer"
                    style={{ color: theme.textMuted }}
                  >
                    <SkipForward className="w-4 h-4 fill-current" />
                  </button>
                </div>

                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate" style={{ color: theme.text }}>
                    {player.sourceMode === 'file' && player.currentTrack
                      ? player.currentTrack.title
                      : player.isPlaying
                        ? activeSynth.title
                        : 'Press Play or add songs to hear EQ live'}
                  </div>
                  <div className="text-[11px] truncate" style={{ color: theme.textMuted }}>
                    {player.sourceMode === 'file' && player.currentTrack
                      ? `${player.currentTrack.artist} · Track ${player.currentTrackIndex + 1}/${player.queue.length}`
                      : 'Built-in Retro player · 20-Band EQ DSP'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => quickFileInputRef.current?.click()}
                className="inline-flex items-center justify-center gap-2 min-h-[40px] px-3 py-1.5 rounded-xl border text-xs font-medium hover:opacity-85 transition-opacity whitespace-nowrap shrink-0 cursor-pointer"
                style={{
                  backgroundColor: theme.surfaceAlt,
                  borderColor: theme.border,
                  color: theme.text,
                }}
              >
                <FolderOpen className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                <span>Add Songs</span>
              </button>
            </div>

            <section
              className="rounded-2xl border p-4 sm:p-5 space-y-5"
              style={{
                backgroundColor: theme.surface,
                borderColor: theme.border,
              }}
            >
              {/* Top Console Bar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h1 className="text-base sm:text-lg font-semibold" style={{ color: theme.text }}>
                    20-Band Audiophile Equalizer
                  </h1>
                  <p className="text-xs mt-0.5" style={{ color: theme.textMuted }}>
                    25Hz–16kHz ISO parametric banks · 4096-pt FFT · 0.1 dB precision
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <div
                    className="inline-flex items-center p-1 rounded-xl border"
                    style={{
                      backgroundColor: theme.surfaceAlt,
                      borderColor: theme.border,
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveSlot('A')}
                      className="min-h-[34px] px-3 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer"
                      style={{
                        backgroundColor: activeSlot === 'A' ? theme.primary : 'transparent',
                        color: activeSlot === 'A' ? theme.bg : theme.textMuted,
                      }}
                    >
                      A
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveSlot('B')}
                      className="min-h-[34px] px-3 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer"
                      style={{
                        backgroundColor: activeSlot === 'B' ? theme.primary : 'transparent',
                        color: activeSlot === 'B' ? theme.bg : theme.textMuted,
                      }}
                    >
                      B
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={handleCopyAToOther}
                    title={`Copy Slot ${activeSlot} to Slot ${activeSlot === 'A' ? 'B' : 'A'}`}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
                    style={{
                      backgroundColor: theme.surfaceAlt,
                      borderColor: theme.border,
                      color: theme.text,
                    }}
                  >
                    <Copy className="w-3.5 h-3.5" style={{ color: theme.textMuted }} />
                    <span>
                      {activeSlot}→{activeSlot === 'A' ? 'B' : 'A'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowSavePreset((v) => !v)}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
                    style={{
                      backgroundColor: theme.surfaceAlt,
                      borderColor: theme.border,
                      color: theme.text,
                    }}
                  >
                    <Plus className="w-3.5 h-3.5" style={{ color: theme.accent }} />
                    <span>Save</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleResetFlat}
                    className="inline-flex items-center gap-1.5 min-h-[42px] px-3 py-2 rounded-xl border text-xs font-medium hover:opacity-85 transition-opacity cursor-pointer"
                    style={{
                      backgroundColor: theme.surfaceAlt,
                      borderColor: theme.border,
                      color: theme.textMuted,
                    }}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Flat</span>
                  </button>
                </div>
              </div>

              {showSavePreset && (
                <form
                  onSubmit={handleSaveCustomPreset}
                  className="flex flex-col sm:flex-row gap-2 rounded-xl border p-3"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  }}
                >
                  <input
                    type="text"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                    placeholder="Preset name (e.g. Sennheiser HD650 Harman)"
                    className="flex-1 min-h-[44px] px-3 rounded-xl border text-sm focus:outline-none"
                    style={{
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                      color: theme.text,
                    }}
                  />
                  <button
                    type="submit"
                    className="min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer"
                    style={{
                      backgroundColor: theme.primary,
                      color: theme.bg,
                    }}
                  >
                    Save Curve
                  </button>
                </form>
              )}

              {/* Target & Reference Presets */}
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {allPresets.map((preset) => {
                  const active = activeCurve.activePresetId === preset.id;
                  return (
                    <div key={preset.id} className="inline-flex items-center shrink-0">
                      <button
                        type="button"
                        onClick={() => applyPreset(preset)}
                        className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs border transition-opacity whitespace-nowrap cursor-pointer ${
                          active ? 'font-semibold' : 'font-medium hover:opacity-85'
                        }`}
                        style={{
                          backgroundColor: active ? theme.primary : theme.surfaceAlt,
                          color: active ? theme.bg : theme.text,
                          borderColor: active ? theme.primary : theme.border,
                        }}
                      >
                        {preset.name}
                      </button>
                      {preset.category === 'Custom' && (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomPreset(preset.id)}
                          aria-label={`Delete ${preset.name}`}
                          className="ml-1 min-h-[38px] min-w-[34px] flex items-center justify-center rounded-xl hover:opacity-80 cursor-pointer"
                          style={{ color: theme.accent }}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* High-Resolution Curve Canvas */}
              <EqCurveCanvas
                bands={activeCurve.bands}
                selectedBandIndex={selectedBandIndex}
                bypassed={bypassed}
                isPlaying={player.isPlaying}
                theme={theme}
                onSelectBand={setSelectedBandIndex}
                onChangeBandGain={handleChangeBandGain}
              />

              {/* 20-Band Faders */}
              <BandFaders
                bands={activeCurve.bands}
                selectedBandIndex={selectedBandIndex}
                bypassed={bypassed}
                theme={theme}
                onSelectBand={setSelectedBandIndex}
                onChangeBandGain={handleChangeBandGain}
              />

              {/* Band Inspector */}
              <BandInspector
                band={activeCurve.bands[selectedBandIndex]}
                index={selectedBandIndex}
                bypassed={bypassed}
                theme={theme}
                onChangeBand={handleChangeBandParam}
                onResetBand={handleResetBand}
              />
            </section>

            {/* Output Stage & Dynamics */}
            <section
              className="rounded-2xl border p-4 sm:p-5 space-y-5"
              style={{
                backgroundColor: theme.surface,
                borderColor: theme.border,
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold" style={{ color: theme.text }}>
                    Output Stage, Crossfeed &amp; Dynamics
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: theme.textMuted }}>
                    Binaural crossfeed, subsonic HPF, auto-headroom, and Bluetooth peak limiter
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setAutoGain((v) => !v)}
                    aria-pressed={autoGain}
                    className="min-h-[40px] px-3 rounded-xl text-xs font-medium border transition-colors cursor-pointer"
                    style={{
                      backgroundColor: autoGain
                        ? `rgba(${theme.primaryRgb}, 0.16)`
                        : theme.surfaceAlt,
                      borderColor: autoGain ? theme.primary : theme.border,
                      color: autoGain ? theme.primary : theme.textMuted,
                    }}
                  >
                    Auto-Gain {autoGain ? 'On' : 'Off'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setLimiter((v) => !v)}
                    aria-pressed={limiter}
                    className="inline-flex items-center gap-1.5 min-h-[40px] px-3 rounded-xl text-xs font-medium border transition-colors cursor-pointer"
                    style={{
                      backgroundColor: limiter
                        ? `rgba(${theme.accentRgb}, 0.14)`
                        : theme.surfaceAlt,
                      borderColor: limiter ? theme.accent : theme.border,
                      color: limiter ? theme.accent : theme.textMuted,
                    }}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Ceiling Limiter {limiter ? 'On' : 'Off'}</span>
                  </button>
                </div>
              </div>

              {/* Preamp / Sub-Bass / Width */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div
                  className="rounded-xl border p-4 space-y-2.5"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium" style={{ color: theme.text }}>
                      Preamp Gain
                    </span>
                    <span
                      className="font-mono text-xs tabular-nums font-semibold"
                      style={{ color: theme.accent }}
                    >
                      {activeCurve.preamp > 0
                        ? `+${activeCurve.preamp.toFixed(1)}`
                        : activeCurve.preamp.toFixed(1)}{' '}
                      dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-12}
                    max={12}
                    step={0.5}
                    value={activeCurve.preamp}
                    onChange={(e) =>
                      setActiveCurve((prev) => ({
                        ...prev,
                        preamp: Number(e.target.value),
                        activePresetId: 'custom',
                      }))
                    }
                    className="w-full h-fader"
                    aria-label="Preamp gain"
                  />
                </div>

                <div
                  className="rounded-xl border p-4 space-y-2.5"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium" style={{ color: theme.text }}>
                      Sub-Bass Shelf
                    </span>
                    <span
                      className="font-mono text-xs tabular-nums font-semibold"
                      style={{ color: theme.accent }}
                    >
                      +{activeCurve.bassBoost.toFixed(1)} dB
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={9}
                    step={0.5}
                    value={activeCurve.bassBoost}
                    onChange={(e) =>
                      setActiveCurve((prev) => ({
                        ...prev,
                        bassBoost: Number(e.target.value),
                        activePresetId: 'custom',
                      }))
                    }
                    className="w-full h-fader"
                    aria-label="Bass boost"
                  />
                </div>

                <div
                  className="rounded-xl border p-4 space-y-2.5"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  }}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium" style={{ color: theme.text }}>
                      Stereo Width
                    </span>
                    <span
                      className="font-mono text-xs tabular-nums font-semibold"
                      style={{ color: theme.accent }}
                    >
                      {activeCurve.stereoWidth}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={150}
                    step={5}
                    value={activeCurve.stereoWidth}
                    onChange={(e) =>
                      setActiveCurve((prev) => ({
                        ...prev,
                        stereoWidth: Number(e.target.value),
                        activePresetId: 'custom',
                      }))
                    }
                    className="w-full h-fader"
                    aria-label="Stereo width"
                  />
                </div>
              </div>

              {/* Headphone Crossfeed & Subsonic Filter */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div
                  className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  }}
                >
                  <div>
                    <div className="text-xs font-medium" style={{ color: theme.text }}>
                      Headphone Crossfeed
                    </div>
                    <div className="text-[11px]" style={{ color: theme.textMuted }}>
                      280µs ITD + 700Hz natural stage
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-1 p-1 rounded-xl border"
                    style={{
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    }}
                  >
                    {(['off', 'subtle', 'studio'] as CrossfeedMode[]).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() =>
                          setActiveCurve((prev) => ({ ...prev, crossfeed: mode }))
                        }
                        className={`min-h-[34px] px-2.5 rounded-lg text-xs font-medium capitalize transition-colors cursor-pointer ${
                          activeCurve.crossfeed === mode ? 'font-semibold' : ''
                        }`}
                        style={{
                          backgroundColor:
                            activeCurve.crossfeed === mode ? theme.primary : 'transparent',
                          color: activeCurve.crossfeed === mode ? theme.bg : theme.textMuted,
                        }}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                </div>

                <div
                  className="rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  }}
                >
                  <div>
                    <div className="text-xs font-medium" style={{ color: theme.text }}>
                      Subsonic Filter (HPF)
                    </div>
                    <div className="text-[11px]" style={{ color: theme.textMuted }}>
                      12 dB/oct rumble &amp; driver protection
                    </div>
                  </div>
                  <div
                    className="flex items-center gap-1 p-1 rounded-xl border"
                    style={{
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    }}
                  >
                    {([0, 20, 30] as SubsonicFilterMode[]).map((hz) => (
                      <button
                        key={hz}
                        type="button"
                        onClick={() =>
                          setActiveCurve((prev) => ({ ...prev, subsonicHz: hz }))
                        }
                        className={`min-h-[34px] px-2.5 rounded-lg text-xs font-mono font-medium transition-colors cursor-pointer ${
                          activeCurve.subsonicHz === hz ? 'font-semibold' : ''
                        }`}
                        style={{
                          backgroundColor:
                            activeCurve.subsonicHz === hz ? theme.primary : 'transparent',
                          color: activeCurve.subsonicHz === hz ? theme.bg : theme.textMuted,
                        }}
                      >
                        {hz === 0 ? 'Off' : `${hz}Hz`}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* Right Column */}
          <div className="lg:col-span-5 xl:col-span-4 space-y-5">
            <div className={mobileTab === 'player' ? 'block' : 'hidden lg:block'}>
              <AudioPlayerPanel
                sourceMode={player.sourceMode}
                activeSynthId={player.activeSynthId}
                queue={player.queue}
                currentTrack={player.currentTrack}
                currentTrackIndex={player.currentTrackIndex}
                isPlaying={player.isPlaying}
                currentTime={player.currentTime}
                duration={player.duration}
                masterVolume={masterVolume}
                shuffle={player.shuffle}
                repeatMode={player.repeatMode}
                sortByAlbum={player.sortByAlbum}
                theme={theme}
                onMasterVolumeChange={setMasterVolume}
                onTogglePlayPause={() => void player.togglePlayPause()}
                onStartSynth={(id) => void player.startSynth(id)}
                onAddFiles={(files) => void player.addFiles(files)}
                onPlayTrackAt={(idx) => void player.playTrackAt(idx)}
                onRemoveTrack={player.removeTrack}
                onNextTrack={() => void player.nextTrack()}
                onPrevTrack={() => void player.prevTrack()}
                onToggleShuffle={player.toggleShuffle}
                onCycleRepeat={player.cycleRepeat}
                onToggleSortByAlbum={player.toggleSortByAlbum}
                onSeek={player.seek}
              />
            </div>

            <div className={mobileTab === 'bluetooth' ? 'block' : 'hidden lg:block'}>
              <BluetoothDevicePanel
                profiles={bluetoothProfiles}
                activeDeviceId={activeDeviceId}
                theme={theme}
                onSelectDevice={handleSelectDevice}
                onSaveCurrentToDevice={handleSaveCurrentToDevice}
                onAddDevice={handleAddDevice}
              />
            </div>

            <div className={mobileTab === 'android' ? 'block' : 'hidden lg:block'}>
              <AndroidExportPanel
                gains={activeCurve.bands.map((b) => b.gain)}
                preamp={activeCurve.preamp}
                bassBoost={activeCurve.bassBoost}
                stereoWidth={activeCurve.stereoWidth}
                presets={allPresets}
                devices={bluetoothProfiles}
                theme={theme}
              />
            </div>
          </div>
        </div>
      </main>

      {/* Mobile Bottom Navigation */}
      <nav
        aria-label="Mobile Navigation"
        className="fixed bottom-0 left-0 right-0 z-40 h-14 pb-safe backdrop-blur-md border-t lg:hidden grid grid-cols-4"
        style={{
          backgroundColor: `${theme.bg}F2`,
          borderColor: theme.border,
        }}
      >
        <button
          type="button"
          onClick={() => setMobileTab('eq')}
          className="flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer"
          style={{
            color: mobileTab === 'eq' ? theme.accent : theme.textMuted,
          }}
        >
          <SlidersHorizontal className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight mt-0.5">20-Band EQ</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('player')}
          className="flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer"
          style={{
            color: mobileTab === 'player' ? theme.accent : theme.textMuted,
          }}
        >
          <Music2 className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight mt-0.5">Player</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('bluetooth')}
          className="flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer"
          style={{
            color: mobileTab === 'bluetooth' ? theme.accent : theme.textMuted,
          }}
        >
          <Bluetooth className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight mt-0.5">Bluetooth</span>
        </button>

        <button
          type="button"
          onClick={() => setMobileTab('android')}
          className="flex flex-col items-center justify-center min-h-[44px] transition-colors cursor-pointer"
          style={{
            color: mobileTab === 'android' ? theme.accent : theme.textMuted,
          }}
        >
          <Smartphone className="w-5 h-5" />
          <span className="text-[10px] font-medium tracking-tight mt-0.5">Android</span>
        </button>
      </nav>

      <OfflineIndicator theme={theme} />
    </div>
  );
}
