import React, { useMemo, useRef, useState } from 'react';
import {
  AudioLines,
  Disc3,
  FolderPlus,
  Layers,
  ListMusic,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  X,
} from 'lucide-react';
import { ColorTheme } from '../audio/colorThemes';
import { SYNTH_TRACKS, SynthTrackId } from '../audio/eqEngine';
import { LocalTrack, RepeatMode } from '../hooks/useAudioPlayer';

interface AudioPlayerPanelProps {
  sourceMode: 'synth' | 'file';
  activeSynthId: SynthTrackId;
  queue: LocalTrack[];
  currentTrack: LocalTrack | null;
  currentTrackIndex: number;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  masterVolume: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  sortByAlbum: boolean;
  theme: ColorTheme;
  onMasterVolumeChange: (val: number) => void;
  onTogglePlayPause: () => void;
  onStartSynth: (id: SynthTrackId) => void;
  onAddFiles: (files: FileList | File[]) => void;
  onPlayTrackAt: (index: number) => void;
  onRemoveTrack: (id: string) => void;
  onNextTrack: () => void;
  onPrevTrack: () => void;
  onToggleShuffle: () => void;
  onCycleRepeat: () => void;
  onToggleSortByAlbum: () => void;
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
  queue,
  currentTrack,
  currentTrackIndex,
  isPlaying,
  currentTime,
  duration,
  masterVolume,
  shuffle,
  repeatMode,
  sortByAlbum,
  theme,
  onMasterVolumeChange,
  onTogglePlayPause,
  onStartSynth,
  onAddFiles,
  onPlayTrackAt,
  onRemoveTrack,
  onNextTrack,
  onPrevTrack,
  onToggleShuffle,
  onCycleRepeat,
  onToggleSortByAlbum,
  onSeek,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [libraryTab, setLibraryTab] = useState<'queue' | 'signals'>('queue');
  const [isDraggingOver, setIsDraggingOver] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');

  const filteredTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return queue
      .map((track, index) => ({ track, index }))
      .filter(({ track }) => {
        if (!q) return true;
        return (
          track.title.toLowerCase().includes(q) ||
          track.artist.toLowerCase().includes(q) ||
          track.album.toLowerCase().includes(q) ||
          track.fileName.toLowerCase().includes(q)
        );
      });
  }, [queue, searchQuery]);

  const albumGroups = useMemo(() => {
    const groups: Array<{
      id: string;
      albumName: string;
      coverUrl?: string;
      items: Array<{ track: LocalTrack; index: number }>;
    }> = [];

    for (const entry of filteredTracks) {
      const alb = entry.track.album || 'Local Audio';
      const last = groups[groups.length - 1];
      if (last && last.albumName.toLowerCase() === alb.toLowerCase()) {
        last.items.push(entry);
        if (!last.coverUrl && entry.track.coverUrl) {
          last.coverUrl = entry.track.coverUrl;
        }
      } else {
        groups.push({
          id: `${alb}-${entry.index}`,
          albumName: alb,
          coverUrl: entry.track.coverUrl,
          items: [entry],
        });
      }
    }
    return groups;
  }, [filteredTracks]);

  const activeSynth = SYNTH_TRACKS.find((t) => t.id === activeSynthId) ?? SYNTH_TRACKS[0];
  const isFileMode = sourceMode === 'file' && currentTrack !== null;

  const displayTitle = isFileMode ? currentTrack.title : activeSynth.title;
  const displaySubtitle = isFileMode
    ? `${currentTrack.artist} · ${currentTrack.format}`
    : `${activeSynth.subtitle} · ${activeSynth.bpm}`;

  return (
    <section
      className="rounded-2xl border p-4 sm:p-5 space-y-5 transition-colors"
      style={{
        backgroundColor: theme.surface,
        borderColor: isDraggingOver ? theme.accent : theme.border,
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingOver(true);
      }}
      onDragLeave={() => setIsDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingOver(false);
        if (e.dataTransfer.files?.length) {
          onAddFiles(e.dataTransfer.files);
          setLibraryTab('queue');
        }
      }}
    >
      {/* Top Bar */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold" style={{ color: theme.text }}>
            Now Playing
          </h2>
          <p className="text-xs mt-0.5" style={{ color: theme.textMuted }}>
            {isFileMode && queue.length > 0
              ? `Track ${currentTrackIndex + 1} of ${queue.length} · 20-Band DSP`
              : 'Add songs from Files / iCloud or test signals'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="inline-flex items-center gap-2 min-h-[42px] px-3.5 py-2 rounded-xl border text-xs font-semibold transition-opacity hover:opacity-90 whitespace-nowrap shrink-0 cursor-pointer"
          style={{
            backgroundColor: theme.surfaceAlt,
            borderColor: theme.border,
            color: theme.text,
          }}
        >
          <FolderPlus className="w-4 h-4" style={{ color: theme.accent }} />
          <span>Add Songs</span>
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*"
          multiple
          onChange={(e) => {
            if (e.target.files?.length) {
              onAddFiles(e.target.files);
              setLibraryTab('queue');
            }
            e.target.value = '';
          }}
          className="hidden"
        />
      </div>

      {/* Retro Music Player Hero Card */}
      <div
        className="rounded-2xl border p-4 sm:p-5 space-y-4"
        style={{
          backgroundColor: theme.surfaceAlt,
          borderColor: theme.border,
        }}
      >
        {/* Artwork Centerpiece */}
        <div className="flex flex-col items-center text-center space-y-3.5">
          <div
            className="relative w-44 h-44 sm:w-48 sm:h-48 lg:w-40 lg:h-40 rounded-3xl overflow-hidden border shadow-xl flex items-center justify-center transition-transform duration-500"
            style={{
              backgroundColor: theme.surface,
              borderColor: isPlaying ? theme.primary : theme.border,
              transform: isPlaying ? 'scale(1)' : 'scale(0.96)',
            }}
          >
            {isFileMode && currentTrack.coverUrl ? (
              <img
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                className="w-full h-full object-cover"
              />
            ) : (
              <svg
                viewBox="0 0 160 160"
                className="w-full h-full"
                aria-hidden="true"
              >
                <rect width="160" height="160" fill={theme.bg} />
                <circle
                  cx="80"
                  cy="80"
                  r="58"
                  fill={theme.surface}
                  stroke={theme.border}
                  strokeWidth="2"
                />
                <circle
                  cx="80"
                  cy="80"
                  r="42"
                  fill="none"
                  stroke={theme.primary}
                  strokeOpacity="0.45"
                  strokeWidth="1.5"
                  strokeDasharray="6 4"
                />
                <circle
                  cx="80"
                  cy="80"
                  r="24"
                  fill={theme.primary}
                  fillOpacity="0.2"
                  stroke={theme.primary}
                  strokeWidth="2"
                />
                <circle cx="80" cy="80" r="8" fill={theme.accent} />
              </svg>
            )}
          </div>

          <div className="w-full min-w-0 px-2">
            <div className="text-base font-bold truncate" style={{ color: theme.text }}>
              {displayTitle}
            </div>
            <div className="text-xs truncate mt-0.5" style={{ color: theme.textMuted }}>
              {displaySubtitle}
            </div>
          </div>
        </div>

        {/* Scrubber */}
        {isFileMode ? (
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
        ) : (
          <div
            className="text-center font-mono text-[11px] py-1"
            style={{ color: theme.textMuted }}
          >
            Continuous reference loop active
          </div>
        )}

        {/* Retro 5-Button Expressive Transport */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={onToggleShuffle}
            aria-label="Toggle shuffle"
            aria-pressed={shuffle}
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-opacity hover:opacity-80 cursor-pointer"
            style={{
              color: shuffle ? theme.accent : theme.textMuted,
              backgroundColor: shuffle ? `rgba(${theme.accentRgb}, 0.12)` : 'transparent',
            }}
          >
            <Shuffle className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={onPrevTrack}
            aria-label="Previous track"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-opacity hover:opacity-80 cursor-pointer"
            style={{ color: theme.text }}
          >
            <SkipBack className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onTogglePlayPause}
            aria-label={isPlaying ? 'Pause audio' : 'Play audio'}
            className={`w-14 h-14 flex items-center justify-center shadow-lg hover:opacity-90 active:scale-95 transition-all cursor-pointer ${
              isPlaying ? 'rounded-full' : 'rounded-2xl'
            }`}
            style={{
              backgroundColor: theme.primary,
              color: theme.bg,
            }}
          >
            {isPlaying ? (
              <Pause className="w-6 h-6 fill-current" />
            ) : (
              <Play className="w-6 h-6 fill-current ml-0.5" />
            )}
          </button>

          <button
            type="button"
            onClick={onNextTrack}
            aria-label="Next track"
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-opacity hover:opacity-80 cursor-pointer"
            style={{ color: theme.text }}
          >
            <SkipForward className="w-5 h-5 fill-current" />
          </button>

          <button
            type="button"
            onClick={onCycleRepeat}
            aria-label={`Repeat mode: ${repeatMode}`}
            className="min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-opacity hover:opacity-80 cursor-pointer"
            style={{
              color: repeatMode !== 'off' ? theme.accent : theme.textMuted,
              backgroundColor:
                repeatMode !== 'off' ? `rgba(${theme.accentRgb}, 0.12)` : 'transparent',
            }}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="w-4 h-4" />
            ) : (
              <Repeat className="w-4 h-4" />
            )}
          </button>
        </div>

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
            className="font-mono text-xs tabular-nums w-10 text-right"
            style={{ color: theme.text }}
          >
            {Math.round(masterVolume * 100)}%
          </span>
        </div>
      </div>

      {/* Queue vs Built-in Signals Tabs */}
      <div className="space-y-3">
        <div
          className="grid grid-cols-2 p-1 rounded-xl border"
          style={{
            backgroundColor: theme.surfaceAlt,
            borderColor: theme.border,
          }}
        >
          <button
            type="button"
            onClick={() => setLibraryTab('queue')}
            className="min-h-[36px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            style={{
              backgroundColor: libraryTab === 'queue' ? theme.primary : 'transparent',
              color: libraryTab === 'queue' ? theme.bg : theme.textMuted,
            }}
          >
            <ListMusic className="w-3.5 h-3.5" />
            <span>Queue ({queue.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setLibraryTab('signals')}
            className="min-h-[36px] rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
            style={{
              backgroundColor: libraryTab === 'signals' ? theme.primary : 'transparent',
              color: libraryTab === 'signals' ? theme.bg : theme.textMuted,
            }}
          >
            <AudioLines className="w-3.5 h-3.5" />
            <span>Test Signals</span>
          </button>
        </div>

        {libraryTab === 'queue' ? (
          queue.length === 0 ? (
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="w-full rounded-xl border border-dashed p-5 text-center space-y-1.5 hover:opacity-90 transition-opacity cursor-pointer"
              style={{
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
              }}
            >
              <Disc3 className="w-6 h-6 mx-auto" style={{ color: theme.accent }} />
              <div className="text-xs font-semibold" style={{ color: theme.text }}>
                Tap to load your music library
              </div>
              <div className="text-[11px]" style={{ color: theme.textMuted }}>
                Select multiple MP3, FLAC, WAV, or M4A songs from iPhone Files / iCloud Drive
              </div>
            </button>
          ) : (
            <div className="space-y-2.5">
              {/* Search & Sort Toolbar */}
              <div className="flex items-center gap-2">
                <div
                  className="flex items-center gap-2 flex-1 min-w-0 px-2.5 py-1.5 rounded-xl border"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  }}
                >
                  <Search className="w-3.5 h-3.5 shrink-0" style={{ color: theme.textMuted }} />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search songs, artists, albums…"
                    className="w-full bg-transparent text-xs outline-none"
                    style={{ color: theme.text }}
                    aria-label="Search songs in queue"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="Clear search"
                      className="shrink-0 cursor-pointer hover:opacity-80"
                      style={{ color: theme.textMuted }}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  onClick={onToggleSortByAlbum}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors"
                  style={{
                    backgroundColor: sortByAlbum
                      ? `rgba(${theme.primaryRgb}, 0.16)`
                      : theme.surfaceAlt,
                    borderColor: sortByAlbum ? theme.primary : theme.border,
                    color: sortByAlbum ? theme.primary : theme.textMuted,
                  }}
                  title="Toggle sorting by Album"
                >
                  <Layers className="w-3.5 h-3.5" />
                  <span>{sortByAlbum ? 'By Album' : 'Order'}</span>
                </button>
              </div>

              {filteredTracks.length === 0 ? (
                <div
                  className="rounded-xl border p-4 text-center space-y-1.5"
                  style={{
                    backgroundColor: theme.surfaceAlt,
                    borderColor: theme.border,
                  }}
                >
                  <div className="text-xs" style={{ color: theme.textMuted }}>
                    No songs matching &ldquo;{searchQuery}&rdquo;
                  </div>
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    className="text-xs font-semibold cursor-pointer"
                    style={{ color: theme.accent }}
                  >
                    Clear Search
                  </button>
                </div>
              ) : (
                <div className="space-y-2 max-h-64 overflow-y-auto pr-0.5">
                  {sortByAlbum
                    ? albumGroups.map((group) => (
                        <div key={group.id} className="space-y-1.5">
                          <div className="flex items-center justify-between gap-2 px-1 pt-1">
                            <div className="flex items-center gap-2 min-w-0">
                              <div
                                className="w-5 h-5 rounded overflow-hidden border shrink-0 flex items-center justify-center"
                                style={{
                                  backgroundColor: theme.surface,
                                  borderColor: theme.border,
                                }}
                              >
                                {group.coverUrl ? (
                                  <img
                                    src={group.coverUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Disc3 className="w-3 h-3" style={{ color: theme.primary }} />
                                )}
                              </div>
                              <span
                                className="text-[11px] font-bold truncate"
                                style={{ color: theme.primary }}
                              >
                                {group.albumName}
                              </span>
                            </div>
                            <span
                              className="font-mono text-[10px] px-1.5 py-0.5 rounded"
                              style={{
                                backgroundColor: theme.surfaceAlt,
                                color: theme.textMuted,
                              }}
                            >
                              {group.items.length}
                            </span>
                          </div>

                          {group.items.map(({ track, index: idx }) => {
                            const active = isFileMode && idx === currentTrackIndex;
                            return (
                              <div
                                key={track.id}
                                className="w-full min-h-[50px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2.5 transition-colors"
                                style={{
                                  backgroundColor: active
                                    ? `rgba(${theme.primaryRgb}, 0.14)`
                                    : theme.surfaceAlt,
                                  borderColor: active ? theme.accent : theme.border,
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => onPlayTrackAt(idx)}
                                  className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                                >
                                  <div
                                    className="w-8 h-8 rounded-lg overflow-hidden border shrink-0 flex items-center justify-center"
                                    style={{
                                      backgroundColor: theme.surface,
                                      borderColor: theme.border,
                                    }}
                                  >
                                    {track.coverUrl ? (
                                      <img
                                        src={track.coverUrl}
                                        alt=""
                                        className="w-full h-full object-cover"
                                      />
                                    ) : (
                                      <Disc3
                                        className="w-4 h-4"
                                        style={{ color: active ? theme.accent : theme.textMuted }}
                                      />
                                    )}
                                  </div>
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      {track.trackNumber > 0 && (
                                        <span
                                          className="font-mono text-[10px] shrink-0"
                                          style={{ color: active ? theme.accent : theme.textMuted }}
                                        >
                                          {track.trackNumber.toString().padStart(2, '0')}
                                        </span>
                                      )}
                                      <span
                                        className="text-xs font-semibold truncate"
                                        style={{ color: active ? theme.accent : theme.text }}
                                      >
                                        {track.title}
                                      </span>
                                    </div>
                                    <div className="text-[11px] truncate" style={{ color: theme.textMuted }}>
                                      {track.artist} · {track.format}
                                    </div>
                                  </div>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => onRemoveTrack(track.id)}
                                  aria-label={`Remove ${track.title}`}
                                  className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg hover:opacity-75 cursor-pointer"
                                  style={{ color: theme.textMuted }}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      ))
                    : filteredTracks.map(({ track, index: idx }) => {
                        const active = isFileMode && idx === currentTrackIndex;
                        return (
                          <div
                            key={track.id}
                            className="w-full min-h-[52px] px-3 py-2 rounded-xl border flex items-center justify-between gap-2.5 transition-colors"
                            style={{
                              backgroundColor: active
                                ? `rgba(${theme.primaryRgb}, 0.14)`
                                : theme.surfaceAlt,
                              borderColor: active ? theme.accent : theme.border,
                            }}
                          >
                            <button
                              type="button"
                              onClick={() => onPlayTrackAt(idx)}
                              className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                            >
                              <div
                                className="w-9 h-9 rounded-lg overflow-hidden border shrink-0 flex items-center justify-center"
                                style={{
                                  backgroundColor: theme.surface,
                                  borderColor: theme.border,
                                }}
                              >
                                {track.coverUrl ? (
                                  <img
                                    src={track.coverUrl}
                                    alt=""
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <Disc3
                                    className="w-4 h-4"
                                    style={{ color: active ? theme.accent : theme.textMuted }}
                                  />
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div
                                  className="text-xs font-semibold truncate"
                                  style={{ color: active ? theme.accent : theme.text }}
                                >
                                  {track.title}
                                </div>
                                <div className="text-[11px] truncate" style={{ color: theme.textMuted }}>
                                  {track.artist} · {track.format}
                                </div>
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => onRemoveTrack(track.id)}
                              aria-label={`Remove ${track.title}`}
                              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:opacity-75 cursor-pointer"
                              style={{ color: theme.textMuted }}
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                </div>
              )}
            </div>
          )
        ) : (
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
                    backgroundColor: active
                      ? `rgba(${theme.primaryRgb}, 0.14)`
                      : theme.surfaceAlt,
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
        )}
      </div>
    </section>
  );
};
