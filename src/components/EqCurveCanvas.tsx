import React, { useEffect, useRef, useState } from 'react';
import { eqEngine } from '../audio/eqEngine';
import { ColorTheme } from '../audio/colorThemes';
import { EqBandConfig, formatFreqLabel } from '../audio/eqPresets';

interface EqCurveCanvasProps {
  bands: EqBandConfig[];
  selectedBandIndex: number;
  bypassed: boolean;
  isPlaying: boolean;
  theme: ColorTheme;
  onSelectBand: (index: number) => void;
  onChangeBandGain: (index: number, db: number) => void;
}

const MIN_FREQ = 20;
const MAX_FREQ = 20000;
const MIN_DB = -14;
const MAX_DB = 14;

function freqToX(freq: number, width: number): number {
  const minLog = Math.log10(MIN_FREQ);
  const maxLog = Math.log10(MAX_FREQ);
  return ((Math.log10(Math.max(MIN_FREQ, Math.min(MAX_FREQ, freq))) - minLog) / (maxLog - minLog)) * width;
}

function dbToY(db: number, height: number): number {
  const clamped = Math.max(MIN_DB, Math.min(MAX_DB, db));
  const norm = (MAX_DB - clamped) / (MAX_DB - MIN_DB);
  return norm * height;
}

function yToDb(y: number, height: number): number {
  const norm = y / height;
  const db = MAX_DB - norm * (MAX_DB - MIN_DB);
  return Math.round(Math.max(-12, Math.min(12, db)) * 10) / 10;
}

export const EqCurveCanvas: React.FC<EqCurveCanvasProps> = ({
  bands,
  selectedBandIndex,
  bypassed,
  isPlaying,
  theme,
  onSelectBand,
  onChangeBandGain,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [draggingBand, setDraggingBand] = useState<number | null>(null);
  const [hoverBand, setHoverBand] = useState<number | null>(null);
  const [peakDb, setPeakDb] = useState<number>(-60);

  useEffect(() => {
    let rafId = 0;
    let frameCount = 0;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const samplePoints = 260;
    const freqs = new Float32Array(new ArrayBuffer(samplePoints * 4));
    const minLog = Math.log10(MIN_FREQ);
    const maxLog = Math.log10(MAX_FREQ);
    for (let i = 0; i < samplePoints; i++) {
      freqs[i] = Math.pow(10, minLog + (i / (samplePoints - 1)) * (maxLog - minLog));
    }
    const spectrumBuf = new Uint8Array(new ArrayBuffer(2048));

    const draw = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = Math.max(280, Math.floor(rect.width));
      const h = Math.max(170, Math.floor(rect.height));

      if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
        canvas.width = w * dpr;
        canvas.height = h * dpr;
      }

      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const padX = 24;
      const padTop = 20;
      const padBottom = 22;
      const plotW = w - padX * 2;
      const plotH = h - padTop - padBottom;

      // Horizontal dB Grid
      const dbLines = [-12, -6, 0, 6, 12];
      ctx.font = '500 10px "JetBrains Mono", monospace';
      ctx.textBaseline = 'middle';

      for (const db of dbLines) {
        const y = padTop + dbToY(db, plotH);
        ctx.beginPath();
        ctx.moveTo(padX, y);
        ctx.lineTo(w - padX, y);
        ctx.strokeStyle =
          db === 0
            ? theme.isDark
              ? 'rgba(244, 245, 247, 0.2)'
              : 'rgba(22, 32, 51, 0.2)'
            : theme.isDark
            ? 'rgba(255, 255, 255, 0.05)'
            : 'rgba(22, 32, 51, 0.07)';
        ctx.lineWidth = db === 0 ? 1.2 : 1;
        ctx.stroke();

        ctx.fillStyle = db === 0 ? theme.text : theme.textMuted;
        ctx.fillText(db > 0 ? `+${db}` : `${db}`, 3, y);
      }

      // Vertical frequency markers
      const gridFreqs = [25, 63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
      ctx.textBaseline = 'bottom';
      ctx.textAlign = 'center';
      for (const f of gridFreqs) {
        const x = padX + freqToX(f, plotW);
        ctx.beginPath();
        ctx.moveTo(x, padTop);
        ctx.lineTo(x, padTop + plotH);
        ctx.strokeStyle = theme.isDark
          ? 'rgba(255, 255, 255, 0.045)'
          : 'rgba(22, 32, 51, 0.06)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = theme.textMuted;
        ctx.fillText(formatFreqLabel(f), x, h - 4);
      }
      ctx.textAlign = 'left';

      // High-res 4096-bin FFT Spectrum in Color 3 (Pop Accent)
      if (isPlaying && eqEngine.getSpectrumData(spectrumBuf)) {
        const sampleRate = eqEngine.getSampleRate();
        const nyquist = sampleRate / 2;
        ctx.beginPath();
        ctx.moveTo(padX, padTop + plotH);
        for (let i = 0; i < samplePoints; i++) {
          const f = freqs[i];
          const bin = Math.min(
            spectrumBuf.length - 1,
            Math.max(0, Math.round((f / nyquist) * spectrumBuf.length))
          );
          const mag = spectrumBuf[bin] / 255;
          const x = padX + freqToX(f, plotW);
          const barY = padTop + plotH - mag * plotH * 0.88;
          ctx.lineTo(x, barY);
        }
        ctx.lineTo(padX + plotW, padTop + plotH);
        ctx.closePath();
        const specGrad = ctx.createLinearGradient(0, padTop, 0, padTop + plotH);
        specGrad.addColorStop(
          0,
          bypassed ? 'rgba(156, 163, 175, 0.14)' : `rgba(${theme.accentRgb}, 0.30)`
        );
        specGrad.addColorStop(1, `rgba(${theme.primaryRgb}, 0.02)`);
        ctx.fillStyle = specGrad;
        ctx.fill();

        if (frameCount % 6 === 0) {
          setPeakDb(eqEngine.getOutputPeakDb());
        }
      } else if (frameCount % 15 === 0) {
        setPeakDb(-60);
      }

      // Composite 20-Band Response Curve in Color 2 (Primary Ink)
      const responseDb = eqEngine.getFrequencyResponse(freqs);
      const zeroY = padTop + dbToY(0, plotH);

      ctx.beginPath();
      ctx.moveTo(padX, zeroY);
      for (let i = 0; i < samplePoints; i++) {
        const x = padX + freqToX(freqs[i], plotW);
        const y = padTop + dbToY(responseDb[i], plotH);
        ctx.lineTo(x, y);
      }
      ctx.lineTo(padX + plotW, zeroY);
      ctx.closePath();
      ctx.fillStyle = bypassed ? 'rgba(156, 163, 175, 0.08)' : `rgba(${theme.primaryRgb}, 0.16)`;
      ctx.fill();

      ctx.beginPath();
      for (let i = 0; i < samplePoints; i++) {
        const x = padX + freqToX(freqs[i], plotW);
        const y = padTop + dbToY(responseDb[i], plotH);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = bypassed ? '#6B7280' : theme.primary;
      ctx.lineWidth = 2.5;
      ctx.stroke();

      // 20 Band Nodes
      bands.forEach((band, i) => {
        const x = padX + freqToX(band.frequency, plotW);
        const effectiveGain = bypassed ? 0 : band.gain;
        const y = padTop + dbToY(effectiveGain, plotH);
        const isSelected = selectedBandIndex === i;
        const isActive = draggingBand === i || hoverBand === i;

        if (isSelected && !bypassed) {
          ctx.beginPath();
          ctx.arc(x, y, 10.5, 0, Math.PI * 2);
          ctx.strokeStyle = `rgba(${theme.accentRgb}, 0.75)`;
          ctx.lineWidth = 2;
          ctx.stroke();
        }

        ctx.beginPath();
        ctx.arc(x, y, isActive || isSelected ? 5.8 : 4.0, 0, Math.PI * 2);
        ctx.fillStyle = bypassed
          ? '#6B7280'
          : isActive || isSelected
          ? theme.accent
          : theme.primary;
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = theme.surfaceAlt;
        ctx.stroke();
      });

      ctx.restore();
      frameCount++;
      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [bands, selectedBandIndex, bypassed, isPlaying, theme, draggingBand, hoverBand]);

  const findNearestBand = (clientX: number): number | null => {
    const container = containerRef.current;
    if (!container) return null;
    const rect = container.getBoundingClientRect();
    const padX = 24;
    const plotW = rect.width - padX * 2;
    const localX = clientX - rect.left - padX;

    let bestIdx = 0;
    let bestDist = Infinity;
    bands.forEach((b, i) => {
      const bx = freqToX(b.frequency, plotW);
      const dist = Math.abs(bx - localX);
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    });
    return bestDist < 24 ? bestIdx : null;
  };

  const updateBandFromPointer = (bandIdx: number, clientY: number) => {
    const container = containerRef.current;
    if (!container) return;
    const rect = container.getBoundingClientRect();
    const padTop = 20;
    const padBottom = 22;
    const plotH = rect.height - padTop - padBottom;
    const localY = clientY - rect.top - padTop;
    onChangeBandGain(bandIdx, yToDb(localY, plotH));
  };

  const activeBand = bands[selectedBandIndex];

  return (
    <div
      ref={containerRef}
      className="relative w-full h-52 sm:h-64 rounded-2xl border overflow-hidden touch-none select-none"
      style={{
        backgroundColor: theme.surfaceAlt,
        borderColor: theme.border,
      }}
      onPointerDown={(e) => {
        const idx = findNearestBand(e.clientX);
        if (idx !== null) {
          onSelectBand(idx);
          if (!bypassed) {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDraggingBand(idx);
            updateBandFromPointer(idx, e.clientY);
          }
        }
      }}
      onPointerMove={(e) => {
        if (draggingBand !== null) {
          updateBandFromPointer(draggingBand, e.clientY);
        } else {
          setHoverBand(findNearestBand(e.clientX));
        }
      }}
      onPointerUp={(e) => {
        if (draggingBand !== null) {
          try {
            (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
          } catch {
            // ignore
          }
          setDraggingBand(null);
        }
      }}
      onPointerLeave={() => {
        if (draggingBand === null) setHoverBand(null);
      }}
    >
      <canvas ref={canvasRef} className="w-full h-full block" />
      <div
        className="pointer-events-none absolute top-2.5 left-8 right-3 flex items-center justify-between text-[11px] font-mono tabular-nums"
        style={{ color: theme.textMuted }}
      >
        <span>
          B{selectedBandIndex + 1} · {Math.round(activeBand.frequency)} Hz · Q{' '}
          {activeBand.q.toFixed(1)} ·{' '}
          {activeBand.gain > 0 ? `+${activeBand.gain.toFixed(1)}` : activeBand.gain.toFixed(1)} dB
        </span>
        <span style={{ color: theme.accent, fontWeight: 600 }}>
          {isPlaying ? `Peak ${peakDb.toFixed(1)} dBFS` : bypassed ? 'Bypassed' : '20-Band DSP'}
        </span>
      </div>
    </div>
  );
};
