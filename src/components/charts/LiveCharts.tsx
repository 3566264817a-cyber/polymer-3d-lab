import React, { useMemo, useState } from 'react';
import {
  Language,
  PolymerSimulationSnapshot,
  PolymerSpec,
  VerletTelemetry,
} from '../../types';

interface LiveChartsProps {
  polymer: PolymerSpec;
  tempC: number;
  strainPct: number;
  snapshot: PolymerSimulationSnapshot;
  verletTelemetry?: VerletTelemetry | null;
  lang: Language;
}

function formatModulusLabel(mpa: number): string {
  if (mpa >= 1000) return `${(mpa / 1000).toFixed(2)} GPa`;
  if (mpa >= 10) return `${mpa.toFixed(0)} MPa`;
  return `${mpa.toFixed(2)} MPa`;
}

export const LiveCharts: React.FC<LiveChartsProps> = ({
  polymer,
  tempC,
  strainPct,
  snapshot,
  verletTelemetry,
  lang,
}) => {
  const [hoverStrainX, setHoverStrainX] = useState<number | null>(null);
  const [hoverTempX, setHoverTempX] = useState<number | null>(null);

  const w = 420;
  const h = 196;
  // Generous top lane (30px) keeps Tg / Tm / Fracture tags completely outside the curve plot box
  const pad = { top: 30, right: 20, bottom: 32, left: 54 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  // --- Chart 1: Live Stress–Strain Curve ---
  const sMaxX = Math.max(
    15,
    snapshot.stressCurve[snapshot.stressCurve.length - 1]?.strain || 100
  );
  const liveStress = verletTelemetry
    ? verletTelemetry.liveStressMPa
    : snapshot.currentStressMPa;
  const liveStrain = verletTelemetry ? verletTelemetry.currentStrainPct : strainPct;
  const isFractured = verletTelemetry
    ? verletTelemetry.isFractured
    : snapshot.isFractured;
  const sMaxY = Math.max(10, snapshot.utsMPa * 1.25, liveStress * 1.15);

  const sx = (v: number) =>
    pad.left + (Math.min(sMaxX, Math.max(0, v)) / sMaxX) * pw;
  const sy = (v: number) =>
    pad.top + (1 - Math.min(sMaxY, Math.max(0, v)) / sMaxY) * ph;

  const stressPath = useMemo(
    () =>
      snapshot.stressCurve
        .map(
          (pt, i) =>
            `${i === 0 ? 'M' : 'L'}${sx(pt.strain).toFixed(1)},${sy(pt.stress).toFixed(1)}`
        )
        .join(' '),
    [snapshot.stressCurve, sMaxX, sMaxY]
  );

  const stressAreaPath = useMemo(() => {
    if (snapshot.stressCurve.length === 0) return '';
    const last = snapshot.stressCurve[snapshot.stressCurve.length - 1];
    return `${stressPath} L${sx(last.strain).toFixed(1)},${(pad.top + ph).toFixed(1)} L${sx(0).toFixed(1)},${(pad.top + ph).toFixed(1)} Z`;
  }, [stressPath, snapshot.stressCurve, sMaxX]);

  const hoveredStressPt = useMemo(() => {
    if (hoverStrainX === null || snapshot.stressCurve.length === 0) return null;
    const targetStrain = ((hoverStrainX - pad.left) / pw) * sMaxX;
    let best = snapshot.stressCurve[0];
    let bestDist = Math.abs(best.strain - targetStrain);
    for (const pt of snapshot.stressCurve) {
      const d = Math.abs(pt.strain - targetStrain);
      if (d < bestDist) {
        best = pt;
        bestDist = d;
      }
    }
    return best;
  }, [hoverStrainX, snapshot.stressCurve, sMaxX, pw]);

  // Clamp fracture badge inside top lane
  const fractureLabelX = Math.max(
    pad.left + 44,
    Math.min(pad.left + pw - 44, sx(snapshot.fractureStrainPct))
  );

  // --- Chart 2: Modulus vs Temperature Master Curve ---
  const tMin = -140;
  const tMax = 300;
  const logMin = -0.8;
  const logMax = 4.05; // ~0.16 MPa to ~11,200 MPa

  const tx = (t: number) =>
    pad.left + ((Math.min(tMax, Math.max(tMin, t)) - tMin) / (tMax - tMin)) * pw;
  const ty = (logE: number) =>
    pad.top +
    (1 - (Math.min(logMax, Math.max(logMin, logE)) - logMin) / (logMax - logMin)) * ph;

  const modPath = useMemo(
    () =>
      snapshot.modulusCurve
        .map(
          (pt, i) =>
            `${i === 0 ? 'M' : 'L'}${tx(pt.temp).toFixed(1)},${ty(pt.logE).toFixed(1)}`
        )
        .join(' '),
    [snapshot.modulusCurve]
  );

  const hoveredModPt = useMemo(() => {
    if (hoverTempX === null || snapshot.modulusCurve.length === 0) return null;
    const targetT = tMin + ((hoverTempX - pad.left) / pw) * (tMax - tMin);
    let best = snapshot.modulusCurve[0];
    let bestDist = Math.abs(best.temp - targetT);
    for (const pt of snapshot.modulusCurve) {
      const d = Math.abs(pt.temp - targetT);
      if (d < bestDist) {
        best = pt;
        bestDist = d;
      }
    }
    return best;
  }, [hoverTempX, snapshot.modulusCurve, pw]);

  // Collision-free top-lane badge positions for Tg & Tm
  const tgRawX = tx(polymer.tgC);
  const tmRawX = polymer.tmC !== null ? tx(polymer.tmC) : null;
  const tgBadgeX = Math.max(pad.left + 32, Math.min(pad.left + pw - 36, tgRawX));
  let tmBadgeX = tmRawX !== null ? Math.max(pad.left + 36, Math.min(pad.left + pw - 32, tmRawX)) : null;
  if (tmBadgeX !== null && Math.abs(tmBadgeX - tgBadgeX) < 72) {
    tmBadgeX = Math.min(pad.left + pw - 32, tgBadgeX + 74);
  }

  const yTicks = [
    { log: 0, label: '1 MPa' },
    { log: 1, label: '10 MPa' },
    { log: 2, label: '100 MPa' },
    { log: 3, label: '1 GPa' },
    { log: 4, label: '10 GPa' },
  ];

  const handleSvgMove = (
    e: React.MouseEvent<SVGSVGElement>,
    setter: (x: number | null) => void
  ) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * w;
    if (x < pad.left || x > pad.left + pw) {
      setter(null);
      return;
    }
    setter(x);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      {/* Chart 1: Live Stress–Strain */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-3.5 shadow-lg">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="text-xs font-bold text-slate-100">
            {lang === 'zh'
              ? '实时拉力曲线（拉长多少 vs 用多大力）'
              : 'Live Pull Curve (Stretch vs Stress)'}
          </div>
          <div className="flex items-center gap-1.5">
            {isFractured && (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/40">
                {lang === 'zh' ? '已拉断' : 'Fractured'}
              </span>
            )}
            <span className="text-[11px] font-mono tabular-nums text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded border border-cyan-500/20">
              {liveStress.toFixed(1)} MPa
            </span>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-auto select-none"
          onMouseMove={(e) => handleSvgMove(e, setHoverStrainX)}
          onMouseLeave={() => setHoverStrainX(null)}
        >
          <defs>
            <linearGradient id="stressAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={polymer.chainColorHex} stopOpacity="0.34" />
              <stop offset="100%" stopColor={polymer.chainColorHex} stopOpacity="0.02" />
            </linearGradient>
          </defs>

          <rect
            x={pad.left}
            y={pad.top}
            width={pw}
            height={ph}
            fill="#060a14"
            stroke="#1e293b"
            strokeWidth={1}
            rx={6}
          />

          {/* Horizontal Grid + Ticks */}
          {[0.25, 0.5, 0.75].map((f) => {
            const val = sMaxY * (1 - f);
            const yPos = pad.top + ph * f;
            return (
              <g key={f}>
                <line
                  x1={pad.left}
                  y1={yPos}
                  x2={pad.left + pw}
                  y2={yPos}
                  stroke="#172033"
                  strokeDasharray="3 3"
                />
                <text
                  x={pad.left - 7}
                  y={yPos + 3.5}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize={9.5}
                  className="font-mono"
                >
                  {val.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Fracture Limit Marker & Top-Lane Pill */}
          {snapshot.state !== 'molten' && (
            <>
              <line
                x1={sx(snapshot.fractureStrainPct)}
                y1={pad.top}
                x2={sx(snapshot.fractureStrainPct)}
                y2={pad.top + ph}
                stroke="#f43f5e"
                strokeDasharray="4 3"
                strokeOpacity={0.75}
              />
              <rect
                x={fractureLabelX - 42}
                y={6}
                width={84}
                height={18}
                rx={4}
                fill="#4c0519"
                stroke="#f43f5e"
                strokeOpacity={0.6}
              />
              <text
                x={fractureLabelX}
                y={18.5}
                textAnchor="middle"
                fill="#fda4af"
                fontSize={9.5}
                fontWeight="700"
                className="font-mono"
              >
                {lang === 'zh'
                  ? `断键 ${snapshot.fractureStrainPct.toFixed(0)}%`
                  : `Break ${snapshot.fractureStrainPct.toFixed(0)}%`}
              </text>
            </>
          )}

          {/* Area + Curve */}
          <path d={stressAreaPath} fill="url(#stressAreaGrad)" />
          <path
            d={stressPath}
            fill="none"
            stroke={polymer.chainColorHex}
            strokeWidth={2.4}
            strokeLinejoin="round"
          />

          {/* Interactive Hover Crosshair */}
          {hoveredStressPt && (
            <g>
              <line
                x1={sx(hoveredStressPt.strain)}
                y1={pad.top}
                x2={sx(hoveredStressPt.strain)}
                y2={pad.top + ph}
                stroke="#94a3b8"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
              <circle
                cx={sx(hoveredStressPt.strain)}
                cy={sy(hoveredStressPt.stress)}
                r={4}
                fill="#e2e8f0"
              />
              <rect
                x={Math.min(pad.left + pw - 104, Math.max(pad.left + 6, sx(hoveredStressPt.strain) - 52))}
                y={pad.top + 8}
                width={104}
                height={22}
                rx={5}
                fill="#0f172a"
                fillOpacity={0.92}
                stroke="#334155"
              />
              <text
                x={Math.min(pad.left + pw - 52, Math.max(pad.left + 58, sx(hoveredStressPt.strain)))}
                y={pad.top + 22.5}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize={9.5}
                className="font-mono"
              >
                {hoveredStressPt.strain.toFixed(0)}% · {hoveredStressPt.stress.toFixed(1)} MPa
              </text>
            </g>
          )}

          {/* Current Live Point */}
          <circle
            cx={sx(Math.min(sMaxX, liveStrain))}
            cy={sy(liveStress)}
            r={8}
            fill={isFractured ? '#f43f5e' : '#fbbf24'}
            fillOpacity={0.22}
          />
          <circle
            cx={sx(Math.min(sMaxX, liveStrain))}
            cy={sy(liveStress)}
            r={4.8}
            fill={isFractured ? '#f43f5e' : '#fbbf24'}
            stroke="#060a14"
            strokeWidth={1.8}
          />

          {/* Axes Titles & Endpoints */}
          <text x={pad.left + pw / 2} y={h - 6} textAnchor="middle" fill="#cbd5e1" fontSize={10}>
            {lang === 'zh' ? '拉长比例 Strain (%)' : 'Tensile Strain (%)'}
          </text>
          <text
            transform={`translate(14, ${pad.top + ph / 2}) rotate(-90)`}
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize={10}
          >
            {lang === 'zh' ? '内部拉力 (MPa)' : 'Stress (MPa)'}
          </text>
          <text x={pad.left - 7} y={pad.top + 9} textAnchor="end" fill="#94a3b8" fontSize={9.5} className="font-mono">
            {sMaxY.toFixed(0)}
          </text>
          <text x={pad.left - 7} y={pad.top + ph} textAnchor="end" fill="#94a3b8" fontSize={9.5} className="font-mono">
            0
          </text>
          <text x={pad.left} y={pad.top + ph + 14} textAnchor="start" fill="#94a3b8" fontSize={9.5} className="font-mono">
            0%
          </text>
          <text x={pad.left + pw} y={pad.top + ph + 14} textAnchor="end" fill="#94a3b8" fontSize={9.5} className="font-mono">
            {sMaxX.toFixed(0)}%
          </text>
        </svg>
      </div>

      {/* Chart 2: Modulus vs Temperature Master Curve */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-3.5 shadow-lg">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="text-xs font-bold text-slate-100">
            {lang === 'zh'
              ? '软硬随温度变化（跨过 Tg 瞬间变软）'
              : 'Stiffness vs Temperature (Drop Across Tg)'}
          </div>
          <span className="text-[11px] font-mono tabular-nums text-emerald-300 bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
            {formatModulusLabel(snapshot.modulusMPa)}
          </span>
        </div>

        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-auto select-none"
          onMouseMove={(e) => handleSvgMove(e, setHoverTempX)}
          onMouseLeave={() => setHoverTempX(null)}
        >
          <rect
            x={pad.left}
            y={pad.top}
            width={pw}
            height={ph}
            fill="#060a14"
            stroke="#1e293b"
            strokeWidth={1}
            rx={6}
          />

          {/* Subtle Thermal Regime Tint Bands */}
          <rect
            x={pad.left}
            y={pad.top}
            width={Math.max(0, tx(polymer.tgC) - pad.left)}
            height={ph}
            fill="#38bdf8"
            fillOpacity={0.04}
          />
          {polymer.tmC !== null && (
            <rect
              x={tx(polymer.tmC)}
              y={pad.top}
              width={Math.max(0, pad.left + pw - tx(polymer.tmC))}
              height={ph}
              fill="#f43f5e"
              fillOpacity={0.05}
            />
          )}

          {/* Human-Readable Y Grid */}
          {yTicks.map((t) => (
            <g key={t.log}>
              <line
                x1={pad.left}
                y1={ty(t.log)}
                x2={pad.left + pw}
                y2={ty(t.log)}
                stroke="#172033"
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 7}
                y={ty(t.log) + 3.5}
                textAnchor="end"
                fill="#94a3b8"
                fontSize={9}
                className="font-mono"
              >
                {t.label}
              </text>
            </g>
          ))}

          {/* Tg Reference Line + Non-overlapping Top-Lane Badge */}
          <line
            x1={tgRawX}
            y1={pad.top}
            x2={tgRawX}
            y2={pad.top + ph}
            stroke="#f59e0b"
            strokeWidth={1.5}
            strokeDasharray="4 3"
          />
          <rect
            x={tgBadgeX - 31}
            y={6}
            width={62}
            height={18}
            rx={4}
            fill="#451a03"
            stroke="#f59e0b"
            strokeOpacity={0.75}
          />
          <text
            x={tgBadgeX}
            y={18.5}
            textAnchor="middle"
            fill="#fde68a"
            fontSize={9.5}
            fontWeight="700"
            className="font-mono"
          >
            Tg {polymer.tgC}°C
          </text>

          {/* Tm Reference Line + Non-overlapping Top-Lane Badge */}
          {polymer.tmC !== null && tmRawX !== null && tmBadgeX !== null && (
            <>
              <line
                x1={tmRawX}
                y1={pad.top}
                x2={tmRawX}
                y2={pad.top + ph}
                stroke="#f43f5e"
                strokeWidth={1.5}
                strokeDasharray="4 3"
              />
              <rect
                x={tmBadgeX - 32}
                y={6}
                width={64}
                height={18}
                rx={4}
                fill="#4c0519"
                stroke="#f43f5e"
                strokeOpacity={0.75}
              />
              <text
                x={tmBadgeX}
                y={18.5}
                textAnchor="middle"
                fill="#fecdd3"
                fontSize={9.5}
                fontWeight="700"
                className="font-mono"
              >
                Tm {polymer.tmC}°C
              </text>
            </>
          )}

          {/* E-T Master Curve */}
          <path d={modPath} fill="none" stroke="#34d399" strokeWidth={2.5} strokeLinejoin="round" />

          {/* Interactive Hover Crosshair */}
          {hoveredModPt && (
            <g>
              <line
                x1={tx(hoveredModPt.temp)}
                y1={pad.top}
                x2={tx(hoveredModPt.temp)}
                y2={pad.top + ph}
                stroke="#94a3b8"
                strokeWidth={1}
                strokeDasharray="2 2"
              />
              <circle
                cx={tx(hoveredModPt.temp)}
                cy={ty(hoveredModPt.logE)}
                r={4}
                fill="#e2e8f0"
              />
              <rect
                x={Math.min(pad.left + pw - 116, Math.max(pad.left + 6, tx(hoveredModPt.temp) - 58))}
                y={pad.top + 8}
                width={116}
                height={22}
                rx={5}
                fill="#0f172a"
                fillOpacity={0.92}
                stroke="#334155"
              />
              <text
                x={Math.min(pad.left + pw - 58, Math.max(pad.left + 64, tx(hoveredModPt.temp)))}
                y={pad.top + 22.5}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize={9.5}
                className="font-mono"
              >
                {hoveredModPt.temp}°C · {formatModulusLabel(hoveredModPt.modulusMPa)}
              </text>
            </g>
          )}

          {/* Live Temperature Dot */}
          <circle cx={tx(tempC)} cy={ty(snapshot.logModulus)} r={8} fill="#f43f5e" fillOpacity={0.22} />
          <circle
            cx={tx(tempC)}
            cy={ty(snapshot.logModulus)}
            r={4.8}
            fill="#f43f5e"
            stroke="#ffffff"
            strokeWidth={1.8}
          />

          <text x={pad.left + pw / 2} y={h - 6} textAnchor="middle" fill="#cbd5e1" fontSize={10}>
            {lang === 'zh' ? '当前温度 (°C)' : 'Temperature (°C)'}
          </text>
          <text
            transform={`translate(14, ${pad.top + ph / 2}) rotate(-90)`}
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize={10}
          >
            {lang === 'zh' ? '硬挺度 (模量 E)' : 'Stiffness (Modulus E)'}
          </text>
          <text x={pad.left} y={pad.top + ph + 14} textAnchor="start" fill="#94a3b8" fontSize={9.5} className="font-mono">
            -140°C
          </text>
          <text x={tx(25)} y={pad.top + ph + 14} textAnchor="middle" fill="#94a3b8" fontSize={9} className="font-mono">
            25°C
          </text>
          <text x={pad.left + pw} y={pad.top + ph + 14} textAnchor="end" fill="#94a3b8" fontSize={9.5} className="font-mono">
            300°C
          </text>
        </svg>
      </div>
    </div>
  );
};
