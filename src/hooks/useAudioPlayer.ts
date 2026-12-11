import { useEffect, useRef, useState } from 'react';
import { eqEngine, SYNTH_TRACKS, SynthTrackId } from '../audio/eqEngine';
import { parseAudioMetadata } from '../audio/id3Parser';

export type RepeatMode = 'off' | 'all' | 'one';

export interface LocalTrack {
  id: string;
  fileName: string;
  url: string;
  title: string;
  artist: string;
  album: string;
  trackNumber: number;
  format: string;
  coverUrl?: string;
}

function compareTracksByAlbum(a: LocalTrack, b: LocalTrack): number {
  const aLib = a.album.toLowerCase() === 'local audio';
  const bLib = b.album.toLowerCase() === 'local audio';
  if (aLib !== bLib) return aLib ? 1 : -1;
  const alb = a.album.localeCompare(b.album, undefined, { numeric: true, sensitivity: 'base' });
  if (alb !== 0) return alb;
  const aNum = a.trackNumber > 0 ? a.trackNumber : 9999;
  const bNum = b.trackNumber > 0 ? b.trackNumber : 9999;
  if (aNum !== bNum) return aNum - bNum;
  return a.title.localeCompare(b.title, undefined, { numeric: true, sensitivity: 'base' });
}

export function useAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [sourceMode, setSourceMode] = useState<'synth' | 'file'>('synth');
  const [activeSynthId, setActiveSynthId] = useState<SynthTrackId>('lofi-warm');

  const [queue, setQueue] = useState<LocalTrack[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(-1);
  const [shuffle, setShuffle] = useState<boolean>(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [sortByAlbum, setSortByAlbum] = useState<boolean>(true);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  const queueRef = useRef<LocalTrack[]>([]);
  queueRef.current = queue;

  const currentTrack =
    currentTrackIndex >= 0 && currentTrackIndex < queue.length ? queue[currentTrackIndex] : null;

  useEffect(() => {
    return () => {
      eqEngine.stopSynthTrack();
      queueRef.current.forEach((t) => {
        URL.revokeObjectURL(t.url);
        if (t.coverUrl) URL.revokeObjectURL(t.coverUrl);
      });
    };
  }, []);

  const playUrlAt = async (track: LocalTrack) => {
    eqEngine.stopSynthTrack();
    setSourceMode('file');

    const ctx = eqEngine.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    setTimeout(async () => {
      if (!audioRef.current) return;
      eqEngine.attachAudioElement(audioRef.current);
      audioRef.current.src = track.url;
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      try {
        await audioRef.current.play();
        setIsPlaying(true);
      } catch {
        setIsPlaying(false);
      }
    }, 25);
  };

  const startSynth = async (id: SynthTrackId = activeSynthId) => {
    if (audioRef.current && !audioRef.current.paused) {
      audioRef.current.pause();
    }
    const ctx = eqEngine.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    setSourceMode('synth');
    setActiveSynthId(id);
    eqEngine.startSynthTrack(id);
    setIsPlaying(true);
  };

  const togglePlayPause = async () => {
    if (sourceMode === 'synth') {
      if (isPlaying) {
        eqEngine.stopSynthTrack();
        setIsPlaying(false);
      } else {
        await startSynth(activeSynthId);
      }
    } else if (audioRef.current && currentTrack) {
      const ctx = eqEngine.ensureContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      eqEngine.attachAudioElement(audioRef.current);
      if (!audioRef.current.src) {
        audioRef.current.src = currentTrack.url;
      }
      if (audioRef.current.paused) {
        try {
          await audioRef.current.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      } else {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    }
  };

  const addFiles = async (fileList: FileList | File[], playFirstAdded = true) => {
    const files = Array.from(fileList).filter((f) => f.type.startsWith('audio/') || /\.(mp3|flac|wav|m4a|aac|ogg|opus|aiff)$/i.test(f.name));
    if (files.length === 0) return;

    const added: LocalTrack[] = await Promise.all(
      files.map(async (file, i) => {
        const meta = await parseAudioMetadata(file);
        return {
          id: `trk-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          fileName: file.name,
          url: URL.createObjectURL(file),
          title: meta.title,
          artist: meta.artist,
          album: meta.album,
          trackNumber: meta.trackNumber,
          format: meta.format,
          coverUrl: meta.coverUrl,
        };
      })
    );

    const nextQueue = [...queue, ...added];
    if (sortByAlbum) {
      nextQueue.sort(compareTracksByAlbum);
    }
    setQueue(nextQueue);

    if (playFirstAdded || currentTrackIndex === -1) {
      const targetIdx = nextQueue.findIndex((t) => t.id === added[0].id);
      const safeIdx = targetIdx >= 0 ? targetIdx : 0;
      setCurrentTrackIndex(safeIdx);
      await playUrlAt(nextQueue[safeIdx]);
    } else if (currentTrack) {
      const keptIdx = nextQueue.findIndex((t) => t.id === currentTrack.id);
      if (keptIdx >= 0) setCurrentTrackIndex(keptIdx);
    }
  };

  const loadFile = async (file: File) => {
    await addFiles([file], true);
  };

  const playTrackAt = async (index: number) => {
    if (index < 0 || index >= queue.length) return;
    setCurrentTrackIndex(index);
    await playUrlAt(queue[index]);
  };

  const removeTrack = (id: string) => {
    const idx = queue.findIndex((t) => t.id === id);
    if (idx === -1) return;
    const removed = queue[idx];
    URL.revokeObjectURL(removed.url);
    if (removed.coverUrl) URL.revokeObjectURL(removed.coverUrl);

    const nextQueue = queue.filter((t) => t.id !== id);
    setQueue(nextQueue);

    if (nextQueue.length === 0) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current.removeAttribute('src');
      }
      setCurrentTrackIndex(-1);
      setIsPlaying(false);
      setSourceMode('synth');
    } else if (idx === currentTrackIndex) {
      const nextIdx = Math.min(idx, nextQueue.length - 1);
      setCurrentTrackIndex(nextIdx);
      if (sourceMode === 'file') {
        void playUrlAt(nextQueue[nextIdx]);
      }
    } else if (idx < currentTrackIndex) {
      setCurrentTrackIndex((c) => Math.max(0, c - 1));
    }
  };

  const nextTrack = async () => {
    if (sourceMode === 'synth') {
      const idx = SYNTH_TRACKS.findIndex((t) => t.id === activeSynthId);
      const next = SYNTH_TRACKS[(idx + 1) % SYNTH_TRACKS.length];
      await startSynth(next.id);
      return;
    }
    if (queue.length === 0) return;

    let nextIdx: number;
    if (shuffle && queue.length > 1) {
      do {
        nextIdx = Math.floor(Math.random() * queue.length);
      } while (nextIdx === currentTrackIndex);
    } else {
      nextIdx = (currentTrackIndex + 1) % queue.length;
    }
    await playTrackAt(nextIdx);
  };

  const prevTrack = async () => {
    if (sourceMode === 'synth') {
      const idx = SYNTH_TRACKS.findIndex((t) => t.id === activeSynthId);
      const prev = SYNTH_TRACKS[(idx - 1 + SYNTH_TRACKS.length) % SYNTH_TRACKS.length];
      await startSynth(prev.id);
      return;
    }
    if (queue.length === 0) return;

    if (audioRef.current && audioRef.current.currentTime > 3) {
      audioRef.current.currentTime = 0;
      setCurrentTime(0);
      return;
    }
    const prevIdx = (currentTrackIndex - 1 + queue.length) % queue.length;
    await playTrackAt(prevIdx);
  };

  const handleTrackEnded = async () => {
    if (sourceMode !== 'file' || queue.length === 0) {
      setIsPlaying(false);
      return;
    }
    if (repeatMode === 'one') {
      if (audioRef.current) {
        audioRef.current.currentTime = 0;
        await audioRef.current.play().catch(() => setIsPlaying(false));
      }
      return;
    }
    if (repeatMode === 'off' && !shuffle && currentTrackIndex >= queue.length - 1) {
      setIsPlaying(false);
      return;
    }
    await nextTrack();
  };

  const seek = (time: number) => {
    setCurrentTime(time);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
    }
  };

  const toggleShuffle = () => setShuffle((s) => !s);
  const cycleRepeat = () =>
    setRepeatMode((m) => (m === 'all' ? 'one' : m === 'one' ? 'off' : 'all'));

  const toggleSortByAlbum = () => {
    const nextSort = !sortByAlbum;
    setSortByAlbum(nextSort);
    if (nextSort && queue.length > 1) {
      const activeId = currentTrack?.id;
      const sorted = [...queue].sort(compareTracksByAlbum);
      setQueue(sorted);
      if (activeId) {
        const newIdx = sorted.findIndex((t) => t.id === activeId);
        if (newIdx >= 0) setCurrentTrackIndex(newIdx);
      }
    }
  };

  // Sync with iOS Lock Screen / Control Center / Bluetooth media keys
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    try {
      const activeSynth = SYNTH_TRACKS.find((t) => t.id === activeSynthId) ?? SYNTH_TRACKS[0];
      const title =
        sourceMode === 'file' && currentTrack ? currentTrack.title : activeSynth.title;
      const artist =
        sourceMode === 'file' && currentTrack ? currentTrack.artist : 'AetherEQ Reference';
      const album =
        sourceMode === 'file' && currentTrack ? currentTrack.album : activeSynth.subtitle;

      navigator.mediaSession.metadata = new MediaMetadata({
        title,
        artist,
        album,
        artwork:
          sourceMode === 'file' && currentTrack?.coverUrl
            ? [{ src: currentTrack.coverUrl, sizes: '512x512', type: 'image/jpeg' }]
            : [{ src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }],
      });
      navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

      navigator.mediaSession.setActionHandler('play', () => void togglePlayPause());
      navigator.mediaSession.setActionHandler('pause', () => void togglePlayPause());
      navigator.mediaSession.setActionHandler('nexttrack', () => void nextTrack());
      navigator.mediaSession.setActionHandler('previoustrack', () => void prevTrack());
      navigator.mediaSession.setActionHandler('seekto', (details) => {
        if (typeof details.seekTime === 'number') seek(details.seekTime);
      });
    } catch {
      // ignore unsupported MediaSession actions
    }
  });

  return {
    audioRef,
    sourceMode,
    activeSynthId,
    queue,
    currentTrack,
    currentTrackIndex,
    fileInfo: currentTrack ? { name: currentTrack.title, url: currentTrack.url } : null,
    isPlaying,
    currentTime,
    duration,
    shuffle,
    repeatMode,
    sortByAlbum,
    setCurrentTime,
    setDuration,
    setIsPlaying,
    startSynth,
    togglePlayPause,
    loadFile,
    addFiles,
    playTrackAt,
    removeTrack,
    nextTrack,
    prevTrack,
    handleTrackEnded,
    toggleShuffle,
    cycleRepeat,
    toggleSortByAlbum,
    seek,
  };
}
