import React from 'react';
import { RotateCcw } from 'lucide-react';
import { ColorTheme } from '../audio/colorThemes';
import { EqBandConfig, EqFilterType } from '../audio/eqPresets';

interface BandInspectorProps {
  band: EqBandConfig;
  index: number;
  bypassed: boolean;
  theme: ColorTheme;
  onChangeBand: (index: number, patch: Partial<EqBandConfig>) => void;
  onResetBand: (index: number) => void;
}

export const BandInspector: React.FC<BandInspectorProps> = ({
  band,
  index,
  bypassed,
  theme,
  onChangeBand,
  onResetBand,
}) => {
  const minFreq = Math.max(18, Math.round(band.defaultFreq * 0.65));
  const maxFreq = Math.min(20000, Math.round(band.defaultFreq * 1.45));

  return (
    <div
      className="rounded-xl border p-3.5 sm:p-4 space-y-3.5"
      style={{
        backgroundColor: theme.surfaceAlt,
        borderColor: theme.border,
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs">
          <span className="font-semibold" style={{ color: theme.text }}>
            Band {index + 1} Parametric Inspector
          </span>
          <span style={{ color: theme.textMuted }} aria-hidden="true">
            ·
          </span>
          <span className="font-mono tabular-nums font-semibold" style={{ color: theme.accent }}>
            {Math.round(band.frequency)} Hz
          </span>
        </div>

        <div className="flex items-center gap-1.5">
          {(['lowshelf', 'peaking', 'highshelf'] as EqFilterType[]).map((type) => {
            const active = band.type === type;
            return (
              <button
                key={type}
                type="button"
                disabled={bypassed}
                onClick={() => onChangeBand(index, { type })}
                className="min-h-[34px] px-2.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer"
                style={{
                  backgroundColor: active ? theme.primary : theme.surface,
                  borderColor: active ? theme.primary : theme.border,
                  color: active ? theme.bg : theme.textMuted,
                }}
              >
                {type === 'lowshelf' ? 'Low Shelf' : type === 'highshelf' ? 'High Shelf' : 'Peak'}
              </button>
            );
          })}

          <button
            type="button"
            disabled={bypassed}
            onClick={() => onResetBand(index)}
            title="Reset this band to default frequency, Q, and 0 dB"
            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border cursor-pointer"
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              color: theme.textMuted,
            }}
            aria-label="Reset selected band"
          >
            <RotateCcw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: theme.textMuted }}>Center Frequency</span>
            <span className="font-mono tabular-nums" style={{ color: theme.text }}>
              {Math.round(band.frequency)} Hz
            </span>
          </div>
          <input
            type="range"
            min={minFreq}
            max={maxFreq}
            step={band.defaultFreq >= 1000 ? 10 : 1}
            value={band.frequency}
            disabled={bypassed}
            onChange={(e) => onChangeBand(index, { frequency: Number(e.target.value) })}
            className="w-full h-fader"
            aria-label="Band center frequency"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: theme.textMuted }}>Fine Gain (0.1 dB)</span>
            <span className="font-mono tabular-nums font-semibold" style={{ color: theme.accent }}>
              {band.gain > 0 ? `+${band.gain.toFixed(1)}` : band.gain.toFixed(1)} dB
            </span>
          </div>
          <input
            type="range"
            min={-12}
            max={12}
            step={0.1}
            value={band.gain}
            disabled={bypassed}
            onChange={(e) => onChangeBand(index, { gain: Number(e.target.value) })}
            className="w-full h-fader"
            aria-label="Band fine gain"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px]">
            <span style={{ color: theme.textMuted }}>Q-Factor (Width)</span>
            <span className="font-mono tabular-nums" style={{ color: theme.text }}>
              {band.q.toFixed(2)}
            </span>
          </div>
          <input
            type="range"
            min={0.4}
            max={8.0}
            step={0.1}
            value={band.q}
            disabled={bypassed}
            onChange={(e) => onChangeBand(index, { q: Number(e.target.value) })}
            className="w-full h-fader"
            aria-label="Band Q-factor"
          />
        </div>
      </div>
    </div>
  );
};
