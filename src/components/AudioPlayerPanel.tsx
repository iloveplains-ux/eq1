import React, { useRef } from 'react';
import { AudioLines, FolderOpen, Pause, Play, Volume2 } from 'lucide-react';
import { ColorTheme } from '../audio/colorThemes';
import { SYNTH_TRACKS, SynthTrackId } from '../audio/eqEngine';

interface AudioPlayerPanelProps {
  sourceMode: 'synth' | 'file';
  activeSynthId: SynthTrackId;
  fileInfo: { name: string; url: string } | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  masterVolume: number;
  theme: ColorTheme;
  onMasterVolumeChange: (val: number) => void;
  onTogglePlayPause: () => void;
  onStartSynth: (id: SynthTrackId) => void;
  onLoadFile: (file: File) => void;
  onSeek: (time: number) => void;
}

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const AudioPlayerPanel: React.FC<AudioPlayerPanelProps> = ({
  sourceMode,
  activeSynthId,
  fileInfo,
  isPlaying,
  currentTime,
  duration,
  masterVolume,
  theme,
  onMasterVolumeChange,
  onTogglePlayPause,
  onStartSynth,
  onLoadFile,
  onSeek,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activeSynth = SYNTH_TRACKS.find((t) => t.id === activeSynthId) ?? SYNTH_TRACKS[0];

  return (
    <section
      className="rounded-2xl border p-5 space-y-5"
      style={{
        backgroundColor: theme.surface,
        borderColor: theme.border,
      }}
    >
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold" style={{ color: theme.text }}>
            Audio Monitor
          </h2>
          <p className="text-xs mt-0.5" style={{ color: theme.textMuted }}>
            Play reference audio or local files out to Bluetooth
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 min-h-[44px] px-3.5 py-2 rounded-xl border text-xs font-medium transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
          style={{
            backgroundColor: theme.surfaceAlt,
            borderColor: theme.border,
            color: theme.text,
          }}
        >
          <FolderOpen className="w-4 h-4" style={{ color: theme.accent }} />
          <span>Load Audio</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) onLoadFile(file);
          }}
          className="hidden"
        />
      </div>

      {/* Transport Bar */}
      <div
        className="rounded-xl border p-4 space-y-3.5"
        style={{
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
        }}
      >
        <div className="flex items-center gap-3.5">
          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className="min-h-[48px] min-w-[48px] rounded-xl flex items-center justify-center hover:opacity-90 active:scale-[0.97] transition-all shrink-0 cursor-pointer"
            style={{
              backgroundColor: theme.accent,
              color: '#FFFFFF',
            }}
          >
            {isPlaying ? (
              <Pause className="w-5 h-5 fill-current" />
            ) : (
              <Play className="w-5 h-5 fill-current ml-0.5" />
            )}
          </button>

          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold truncate" style={{ color: theme.text }}>
              {sourceMode === 'file' && fileInfo ? fileInfo.name : activeSynth.title}
            </div>
            <div className="text-xs truncate mt-0.5" style={{ color: theme.textMuted }}>
              {sourceMode === 'file'
                ? 'Local File · Routed via Web Audio DSP'
                : `${activeSynth.subtitle} · ${activeSynth.bpm}`}
            </div>
          </div>
        </div>

        {/* File Scrubber */}
        {sourceMode === 'file' && fileInfo && (
          <div className="space-y-1.5">
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="w-full h-fader"
              aria-label="Audio seek position"
            />
            <div
              className="flex justify-between font-mono text-[11px] tabular-nums"
              style={{ color: theme.textMuted }}
            >
              <span>{formatTime(currentTime)}</span>
              <span>{formatTime(duration)}</span>
            </div>
          </div>
        )}

        {/* Master Output Volume */}
        <div className="flex items-center gap-3 pt-1">
          <Volume2 className="w-4 h-4 shrink-0" style={{ color: theme.textMuted }} />
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={masterVolume}
            onChange={(e) => onMasterVolumeChange(Number(e.target.value))}
            className="w-full h-fader"
            aria-label="Master output volume"
          />
          <span
            className="font-mono text-xs tabular-nums w-11 text-right"
            style={{ color: theme.text }}
          >
            {Math.round(masterVolume * 100)}%
          </span>
        </div>
      </div>

      {/* Reference Synth Tracks */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs" style={{ color: theme.textMuted }}>
          <span>Built-in Test Signals</span>
          <span>Zero external dependencies</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
          {SYNTH_TRACKS.map((track) => {
            const active = sourceMode === 'synth' && activeSynthId === track.id && isPlaying;
            return (
              <button
                key={track.id}
                type="button"
                onClick={() => (active ? onTogglePlayPause() : onStartSynth(track.id))}
                className="w-full min-h-[52px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between gap-3 transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? `${theme.primary}22` : theme.surfaceAlt,
                  borderColor: active ? theme.accent : theme.border,
                  color: theme.text,
                }}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AudioLines
                    className="w-4 h-4 shrink-0"
                    style={{ color: active ? theme.accent : theme.textMuted }}
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold truncate">{track.title}</div>
                    <div className="text-[11px] truncate" style={{ color: theme.textMuted }}>
                      {track.subtitle}
                    </div>
                  </div>
                </div>
                <span
                  className="font-mono text-[11px] tabular-nums shrink-0"
                  style={{ color: active ? theme.accent : theme.textMuted }}
                >
                  {active ? 'Playing' : track.bpm}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
};
