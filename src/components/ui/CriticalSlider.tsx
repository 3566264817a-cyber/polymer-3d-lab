import React, { useMemo } from 'react';

export interface CriticalMarker {
  id: string;
  value: number;
  label: string;
  color: string;
  title?: string;
}

interface CriticalSliderProps {
  label: string;
  icon?: React.ReactNode;
  value: number;
  min: number;
  max: number;
  step?: number;
  valueDisplay: string;
  accentColor?: string;
  markers?: CriticalMarker[];
  onChange: (value: number) => void;
  minLabel?: string;
  maxLabel?: string;
  hint?: string;
}

interface PositionedMarker extends CriticalMarker {
  pct: number;
  lane: 0 | 1;
  align: 'left' | 'center' | 'right';
}

/**
 * Precision studio slider with physical threshold tick lines (e.g. Tg, Tm)
 * and collision-free clickable marker badges.
 */
export const CriticalSlider: React.FC<CriticalSliderProps> = ({
  label,
  icon,
  value,
  min,
  max,
  step = 1,
  valueDisplay,
  accentColor = '#22d3ee',
  markers = [],
  onChange,
  minLabel,
  maxLabel,
  hint,
}) => {
  const span = Math.max(1e-6, max - min);
  const pct = Math.max(0, Math.min(100, ((value - min) / span) * 100));

  const positionedMarkers = useMemo<PositionedMarker[]>(() => {
    const valid = markers
      .filter((m) => Number.isFinite(m.value) && m.value >= min && m.value <= max)
      .map((m) => ({
        ...m,
        pct: ((m.value - min) / span) * 100,
      }))
      .sort((a, b) => a.pct - b.pct);

    return valid.map((m, idx) => {
      const prev = idx > 0 ? valid[idx - 1] : null;
      const tooCloseToPrev = prev !== null && m.pct - prev.pct < 18;
      const lane: 0 | 1 = tooCloseToPrev ? 1 : 0;
      let align: 'left' | 'center' | 'right' = 'center';
      if (m.pct < 12) align = 'left';
      else if (m.pct > 88) align = 'right';
      return { ...m, lane, align };
    });
  }, [markers, min, max, span]);

  const hasMarkers = positionedMarkers.length > 0;
  const hasLowerLane = positionedMarkers.some((m) => m.lane === 1);

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-200">
          {icon}
          <span>{label}</span>
        </label>
        <span
          className="font-mono tabular-nums text-xs font-bold px-2 py-0.5 rounded-md bg-slate-800/90 border border-white/10 text-white"
          style={{ borderColor: `${accentColor}45` }}
        >
          {valueDisplay}
        </span>
      </div>

      {/* Track + Physical Threshold Markers */}
      <div
        className={`relative select-none ${hasMarkers ? 'pt-6' : 'pt-1'} ${
          hasLowerLane ? 'pb-6' : minLabel || maxLabel ? 'pb-4' : 'pb-1'
        }`}
      >
        {/* Colored Marker Labels & Vertical Tick Lines */}
        {positionedMarkers.map((m) => {
          const translateClass =
            m.align === 'left'
              ? 'translate-x-0'
              : m.align === 'right'
                ? '-translate-x-full'
                : '-translate-x-1/2';
          const isBottom = m.lane === 1;
          return (
            <React.Fragment key={m.id}>
              {/* Vertical threshold tick directly crossing the track */}
              <div
                className="pointer-events-none absolute w-[2px] rounded-full z-10"
                style={{
                  left: `${m.pct}%`,
                  top: hasMarkers ? '22px' : '2px',
                  height: '18px',
                  backgroundColor: m.color,
                  boxShadow: `0 0 8px ${m.color}99`,
                }}
              />
              {/* Clickable Threshold Pill */}
              <button
                type="button"
                onClick={() => onChange(m.value)}
                title={m.title ?? `${m.label} (${m.value})`}
                className={`absolute ${translateClass} z-20 px-1.5 py-[1px] rounded text-[10px] font-mono font-bold leading-tight border transition-transform hover:scale-105 cursor-pointer whitespace-nowrap`}
                style={{
                  left: `${m.pct}%`,
                  top: isBottom ? undefined : '1px',
                  bottom: isBottom ? '1px' : undefined,
                  color: '#f8fafc',
                  backgroundColor: `${m.color}26`,
                  borderColor: `${m.color}88`,
                }}
              >
                {m.label}
              </button>
            </React.Fragment>
          );
        })}

        {/* Track background + active fill */}
        <div className="relative h-[22px] flex items-center">
          <div className="absolute inset-x-0 h-[6px] rounded-full bg-slate-800/95 border border-white/[0.06] overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-75"
              style={{
                width: `${pct}%`,
                background: `linear-gradient(90deg, ${accentColor}88, ${accentColor})`,
              }}
            />
          </div>

          <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-label={label}
            className="studio-range relative z-20 w-full"
            style={{ '--range-accent': accentColor } as React.CSSProperties}
          />
        </div>

        {/* Min / Max Labels (only when no lower marker lane collides) */}
        {(minLabel || maxLabel) && !hasLowerLane && (
          <div className="flex items-center justify-between text-[10px] font-mono text-slate-500 mt-0.5">
            <span>{minLabel}</span>
            <span>{maxLabel}</span>
          </div>
        )}
      </div>

      {hint && <p className="text-[11px] text-slate-400 leading-snug">{hint}</p>}
    </div>
  );
};
