import { useEffect, useRef, useState } from 'react';
import { eqEngine, SynthTrackId } from '../audio/eqEngine';

export function useAudioPlayer() {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [sourceMode, setSourceMode] = useState<'synth' | 'file'>('synth');
  const [activeSynthId, setActiveSynthId] = useState<SynthTrackId>('lofi-warm');
  const [fileInfo, setFileInfo] = useState<{ name: string; url: string } | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    return () => {
      eqEngine.stopSynthTrack();
      if (fileInfo?.url) {
        URL.revokeObjectURL(fileInfo.url);
      }
    };
  }, []);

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
    } else if (audioRef.current && fileInfo) {
      const ctx = eqEngine.ensureContext();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      eqEngine.attachAudioElement(audioRef.current);
      if (audioRef.current.paused) {
        await audioRef.current.play();
        setIsPlaying(true);
      } else {
        audioRef.current.pause();
        setIsPlaying(false);
      }
    }
  };

  const loadFile = async (file: File) => {
    eqEngine.stopSynthTrack();
    if (fileInfo?.url) {
      URL.revokeObjectURL(fileInfo.url);
    }
    const url = URL.createObjectURL(file);
    setFileInfo({ name: file.name, url });
    setSourceMode('file');

    const ctx = eqEngine.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    setTimeout(async () => {
      if (audioRef.current) {
        eqEngine.attachAudioElement(audioRef.current);
        audioRef.current.src = url;
        try {
          await audioRef.current.play();
          setIsPlaying(true);
        } catch {
          setIsPlaying(false);
        }
      }
    }, 30);
  };

  const seek = (time: number) => {
    setCurrentTime(time);
    if (audioRef.current) {
      audioRef.current.currentTime = time;
    }
  };

  return {
    audioRef,
    sourceMode,
    activeSynthId,
    fileInfo,
    isPlaying,
    currentTime,
    duration,
    setCurrentTime,
    setDuration,
    setIsPlaying,
    startSynth,
    togglePlayPause,
    loadFile,
    seek,
  };
}
