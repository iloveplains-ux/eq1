import React, { useRef, useState } from 'react';
import { ColorTheme } from '../audio/colorThemes';
import { EqBandConfig, formatFreqLabel } from '../audio/eqPresets';

interface BandFadersProps {
  bands: EqBandConfig[];
  selectedBandIndex: number;
  bypassed: boolean;
  theme: ColorTheme;
  onSelectBand: (index: number) => void;
  onChangeBandGain: (index: number, db: number) => void;
}

export const BandFaders: React.FC<BandFadersProps> = ({
  bands,
  selectedBandIndex,
  bypassed,
  theme,
  onSelectBand,
  onChangeBandGain,
}) => {
  const [activeBand, setActiveBand] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const trackRefs = useRef<(HTMLDivElement | null)[]>([]);

  const updateFromClientY = (index: number, clientY: number) => {
    const el = trackRefs.current[index];
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const db = ratio * 24 - 12;
    const snapped = Math.round(db * 2) / 2;
    onChangeBandGain(index, snapped);
  };

  const scrollToRange = (ratio: number) => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    el.scrollTo({ left: maxScroll * ratio, behavior: 'smooth' });
  };

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2 lg:hidden">
        <span className="text-[11px]" style={{ color: theme.textMuted }}>
          Jump to spectrum
        </span>
        <div className="flex items-center gap-1.5">
          {[
            { label: '25–180', ratio: 0 },
            { label: '250–2k', ratio: 0.45 },
            { label: '2.8k–16k', ratio: 1 },
          ].map((btn) => (
            <button
              key={btn.label}
              type="button"
              onClick={() => scrollToRange(btn.ratio)}
              className="min-h-[34px] px-2.5 rounded-lg border text-[11px] font-mono cursor-pointer"
              style={{
                backgroundColor: theme.surfaceAlt,
                borderColor: theme.border,
                color: theme.text,
              }}
            >
              {btn.label}
            </button>
          ))}
        </div>
      </div>

      <div ref={scrollRef} className="w-full overflow-x-auto pb-1.5">
        <div className="grid grid-cols-20 gap-1 min-w-[780px] xl:min-w-0">
          {bands.map((band, index) => {
            const gain = band.gain;
            const pct = ((gain + 12) / 24) * 100;
            const isPositive = gain >= 0;
            const fillBottom = isPositive ? 50 : pct;
            const fillHeight = Math.abs(pct - 50);
            const isSelected = selectedBandIndex === index;

            return (
              <div
                key={index}
                className="flex flex-col items-center select-none rounded-xl py-1.5 transition-colors"
                style={{
                  backgroundColor: isSelected ? theme.surfaceAlt : 'transparent',
                }}
              >
                {/* Gain readout */}
                <span
                  className="font-mono text-[10px] tabular-nums mb-1.5 transition-colors"
                  style={{
                    color: bypassed
                      ? theme.textMuted
                      : activeBand === index || isSelected
                      ? theme.accent
                      : gain !== 0
                      ? theme.text
                      : theme.textMuted,
                    fontWeight: activeBand === index || isSelected ? 600 : 400,
                  }}
                >
                  {gain > 0 ? `+${gain.toFixed(1)}` : gain.toFixed(1)}
                </span>

                {/* Vertical Fader Track */}
                <div
                  ref={(el) => {
                    trackRefs.current[index] = el;
                  }}
                  role="slider"
                  tabIndex={0}
                  aria-label={`Band ${index + 1} ${formatFreqLabel(band.frequency)} Hz gain`}
                  aria-valuemin={-12}
                  aria-valuemax={12}
                  aria-valuenow={gain}
                  onKeyDown={(e) => {
                    if (bypassed) return;
                    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
                      e.preventDefault();
                      onChangeBandGain(index, Math.min(12, Math.round((gain + 0.5) * 10) / 10));
                    } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
                      e.preventDefault();
                      onChangeBandGain(index, Math.max(-12, Math.round((gain - 0.5) * 10) / 10));
                    } else if (e.key === '0' || e.key === 'Home') {
                      e.preventDefault();
                      onChangeBandGain(index, 0);
                    }
                  }}
                  onDoubleClick={() => {
                    if (!bypassed) onChangeBandGain(index, 0);
                  }}
                  onPointerDown={(e) => {
                    onSelectBand(index);
                    if (bypassed) return;
                    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
                    setActiveBand(index);
                    updateFromClientY(index, e.clientY);
                  }}
                  onPointerMove={(e) => {
                    if (activeBand === index) {
                      updateFromClientY(index, e.clientY);
                    }
                  }}
                  onPointerUp={(e) => {
                    if (activeBand === index) {
                      try {
                        (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
                      } catch {
                        // ignore
                      }
                      setActiveBand(null);
                    }
                  }}
                  className="relative w-full min-w-[36px] h-40 sm:h-48 flex items-center justify-center touch-none cursor-ns-resize focus-visible:outline-none rounded-lg"
                >
                  {/* Track rail */}
                  <div
                    className="relative w-1.5 h-full rounded-full overflow-hidden"
                    style={{ backgroundColor: theme.border }}
                  >
                    <div
                      className="absolute left-0 right-0 top-1/2 -translate-y-px h-[2px]"
                      style={{ backgroundColor: theme.textMuted, opacity: 0.45 }}
                    />
                    <div
                      className="absolute left-0 right-0 transition-colors"
                      style={{
                        bottom: `${fillBottom}%`,
                        height: `${fillHeight}%`,
                        backgroundColor: bypassed ? theme.textMuted : theme.primary,
                      }}
                    />
                  </div>

                  {/* Tactile fader cap */}
                  <div
                    className="absolute w-7 h-4 rounded border shadow-md flex items-center justify-center pointer-events-none transition-transform duration-100"
                    style={{
                      bottom: `calc(${pct}% - 8px)`,
                      backgroundColor: bypassed
                        ? theme.border
                        : activeBand === index || isSelected
                        ? theme.accent
                        : theme.text,
                      borderColor: theme.bg,
                    }}
                  >
                    <span
                      className="w-3.5 h-[2px] rounded-full"
                      style={{ backgroundColor: theme.bg }}
                    />
                  </div>
                </div>

                {/* Clickable Frequency Selector */}
                <button
                  type="button"
                  onClick={() => onSelectBand(index)}
                  className="mt-1.5 px-1 py-0.5 rounded font-mono text-[10px] tabular-nums transition-colors cursor-pointer"
                  style={{
                    color: isSelected ? theme.accent : theme.textMuted,
                    fontWeight: isSelected ? 600 : 400,
                  }}
                >
                  {formatFreqLabel(band.frequency)}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
