import React from 'react';
import { Language, PolymerSimulationSnapshot, PolymerSpec } from '../types';

interface LiveChartsProps {
  polymer: PolymerSpec;
  tempC: number;
  strainPct: number;
  snapshot: PolymerSimulationSnapshot;
  lang: Language;
}

export const LiveCharts: React.FC<LiveChartsProps> = ({
  polymer,
  tempC,
  strainPct,
  snapshot,
  lang,
}) => {
  // Chart 1: Live Stress-Strain Curve (σ vs ε)
  const w = 380;
  const h = 205;
  const pad = { top: 24, right: 18, bottom: 34, left: 46 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const sMaxX = Math.max(15, snapshot.stressCurve[snapshot.stressCurve.length - 1]?.strain || 100);
  const sMaxY = Math.max(10, snapshot.utsMPa * 1.25);

  const sx = (v: number) => pad.left + (Math.min(sMaxX, Math.max(0, v)) / sMaxX) * pw;
  const sy = (v: number) => pad.top + (1 - Math.min(sMaxY, Math.max(0, v)) / sMaxY) * ph;

  const stressPath = snapshot.stressCurve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${sx(pt.strain).toFixed(1)},${sy(pt.stress).toFixed(1)}`)
    .join(' ');

  // Chart 2: Live Modulus vs Temperature Master Curve (log10 E vs T)
  const tMin = -140;
  const tMax = 300;
  const logMin = -1.0;
  const logMax = 4.0; // 0.1 MPa to 10,000 MPa

  const tx = (t: number) => pad.left + ((Math.min(tMax, Math.max(tMin, t)) - tMin) / (tMax - tMin)) * pw;
  const ty = (logE: number) => pad.top + (1 - (Math.min(logMax, Math.max(logMin, logE)) - logMin) / (logMax - logMin)) * ph;

  const modPath = snapshot.modulusCurve
    .map((pt, i) => `${i === 0 ? 'M' : 'L'}${tx(pt.temp).toFixed(1)},${ty(pt.logE).toFixed(1)}`)
    .join(' ');

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {/* Live Stress-Strain */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3">
        <div className="flex items-center justify-between mb-1">
          <div className="text-xs font-bold text-slate-200">
            {lang === 'zh' ? '实时拉伸曲线（拉多长 vs 用多大力）' : 'Live Stress–Strain Curve (σ–ε)'}
          </div>
          <span className="text-[11px] font-mono text-cyan-300">
            σ = {snapshot.currentStressMPa.toFixed(1)} MPa
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <rect x={pad.left} y={pad.top} width={pw} height={ph} fill="#0b1222" rx={4} />
          {/* Grid */}
          {[0.25, 0.5, 0.75].map((f) => (
            <line
              key={f}
              x1={pad.left}
              y1={pad.top + ph * f}
              x2={pad.left + pw}
              y2={pad.top + ph * f}
              stroke="#1e293b"
              strokeDasharray="3 3"
            />
          ))}
          {/* Fracture marker line */}
          {snapshot.state !== 'molten' && (
            <line
              x1={sx(snapshot.fractureStrainPct)}
              y1={pad.top}
              x2={sx(snapshot.fractureStrainPct)}
              y2={pad.top + ph}
              stroke="#f43f5e"
              strokeDasharray="3 3"
              strokeOpacity={0.65}
            />
          )}
          <path d={stressPath} fill="none" stroke={polymer.chainColorHex} strokeWidth={2.4} />
          {/* Current Strain Dot */}
          <circle
            cx={sx(Math.min(sMaxX, strainPct))}
            cy={sy(snapshot.currentStressMPa)}
            r={5.5}
            fill={snapshot.isFractured ? '#f43f5e' : '#fbbf24'}
            stroke="#0f172a"
            strokeWidth={2}
          />
          {/* Axes Labels */}
          <text x={pad.left + pw / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize={10.5}>
            {lang === 'zh' ? '拉伸应变 Strain (%)' : 'Strain (%)'}
          </text>
          <text
            transform={`translate(13, ${pad.top + ph / 2}) rotate(-90)`}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize={10.5}
          >
            {lang === 'zh' ? '应力 (MPa)' : 'Stress (MPa)'}
          </text>
          <text x={pad.left - 6} y={pad.top + 8} textAnchor="end" fill="#64748b" fontSize={9.5}>
            {sMaxY.toFixed(0)}
          </text>
          <text x={pad.left - 6} y={pad.top + ph} textAnchor="end" fill="#64748b" fontSize={9.5}>
            0
          </text>
          <text x={pad.left + pw} y={pad.top + ph + 14} textAnchor="end" fill="#64748b" fontSize={9.5}>
            {sMaxX.toFixed(0)}%
          </text>
          <text x={pad.left} y={pad.top + ph + 14} textAnchor="start" fill="#64748b" fontSize={9.5}>
            0%
          </text>
        </svg>
      </div>

      {/* Live Modulus-Temperature Curve (E vs T) */}
      <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-3">
        <div className="flex items-center justify-between mb-1">
          <div className="text-xs font-bold text-slate-200">
            {lang === 'zh' ? '硬度随温度变化（跨过 Tg 瞬间变软）' : 'Modulus vs Temperature (E–T)'}
          </div>
          <span className="text-[11px] font-mono text-amber-300">
            E = {snapshot.modulusMPa >= 100 ? `${snapshot.modulusMPa.toFixed(0)} MPa` : `${snapshot.modulusMPa.toFixed(1)} MPa`}
          </span>
        </div>
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
          <rect x={pad.left} y={pad.top} width={pw} height={ph} fill="#0b1222" rx={4} />
          {[0, 1, 2, 3].map((lg) => (
            <g key={lg}>
              <line
                x1={pad.left}
                y1={ty(lg)}
                x2={pad.left + pw}
                y2={ty(lg)}
                stroke="#1e293b"
                strokeDasharray="3 3"
              />
              <text x={pad.left - 6} y={ty(lg) + 3} textAnchor="end" fill="#64748b" fontSize={9}>
                10^{lg}
              </text>
            </g>
          ))}
          {/* Tg Reference Line */}
          <line x1={tx(polymer.tgC)} y1={pad.top} x2={tx(polymer.tgC)} y2={pad.top + ph} stroke="#f59e0b" strokeDasharray="4 3" />
          <text x={tx(polymer.tgC) + 4} y={pad.top + 12} fill="#fbbf24" fontSize={9.5} fontWeight="700">
            Tg={polymer.tgC}°C
          </text>
          {/* Tm Reference Line */}
          {polymer.tmC !== null && (
            <>
              <line x1={tx(polymer.tmC)} y1={pad.top} x2={tx(polymer.tmC)} y2={pad.top + ph} stroke="#f43f5e" strokeDasharray="4 3" />
              <text x={tx(polymer.tmC) + 4} y={pad.top + 24} fill="#fb7185" fontSize={9.5} fontWeight="700">
                Tm={polymer.tmC}°C
              </text>
            </>
          )}
          <path d={modPath} fill="none" stroke="#34d399" strokeWidth={2.4} />
          {/* Current Temperature Dot */}
          <circle
            cx={tx(tempC)}
            cy={ty(snapshot.logModulus)}
            r={5.5}
            fill="#f43f5e"
            stroke="#ffffff"
            strokeWidth={1.8}
          />
          <text x={pad.left + pw / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize={10.5}>
            {lang === 'zh' ? '当前温度 Temperature (°C)' : 'Temperature (°C)'}
          </text>
          <text
            transform={`translate(13, ${pad.top + ph / 2}) rotate(-90)`}
            textAnchor="middle"
            fill="#94a3b8"
            fontSize={10.5}
          >
            log E (MPa)
          </text>
          <text x={pad.left} y={pad.top + ph + 14} textAnchor="start" fill="#64748b" fontSize={9.5}>
            -140°C
          </text>
          <text x={pad.left + pw} y={pad.top + ph + 14} textAnchor="end" fill="#64748b" fontSize={9.5}>
            300°C
          </text>
        </svg>
      </div>
    </div>
  );
};
