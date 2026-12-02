import React, { useState } from 'react';
import { FlaskConical, Printer, Sparkles } from 'lucide-react';
import { LabMode, Language, PolymerId } from '../../types';
import { POLYMER_LIST, POLYMERS } from '../../data/polymers';

interface AshbyMapProps {
  activeId: PolymerId;
  onSelectForLab: (id: PolymerId, targetLab: LabMode) => void;
  lang: Language;
}

const LABEL_OFFSETS: Record<
  PolymerId,
  { dx: number; dy: number; anchor: 'start' | 'middle' | 'end' }
> = {
  hdpe: { dx: 0, dy: -16, anchor: 'middle' },
  tpu: { dx: 0, dy: -15, anchor: 'middle' },
  pa6: { dx: -14, dy: 22, anchor: 'end' },
  pla: { dx: 0, dy: -16, anchor: 'middle' },
  petg: { dx: 0, dy: 24, anchor: 'middle' },
  ps: { dx: 13, dy: -12, anchor: 'start' },
  abs: { dx: 14, dy: 20, anchor: 'start' },
  pc: { dx: 0, dy: -16, anchor: 'middle' },
};

function formatStiffness(mpa: number): string {
  return mpa >= 1000 ? `${(mpa / 1000).toFixed(2)} GPa` : `${mpa} MPa`;
}

/**
 * Interactive Ashby Material Selection Map:
 * Heat Resistance (Tg) vs Room-Temp Stiffness (Modulus E).
 */
export const AshbyMap: React.FC<AshbyMapProps> = ({
  activeId,
  onSelectForLab,
  lang,
}) => {
  const [hoveredId, setHoveredId] = useState<PolymerId | null>(null);
  const focusPolymer = POLYMERS[hoveredId ?? activeId];

  const w = 720;
  const h = 360;
  const pad = { top: 34, right: 28, bottom: 42, left: 68 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const xMin = -140;
  const xMax = 175;
  const logMin = 1.0; // 10 MPa
  const logMax = 3.8; // ~6300 MPa

  const px = (tg: number) => pad.left + ((tg - xMin) / (xMax - xMin)) * pw;
  const py = (E: number) =>
    pad.top + (1 - (Math.log10(Math.max(10, E)) - logMin) / (logMax - logMin)) * ph;

  const yTicks = [
    { E: 30, label: '30 MPa' },
    { E: 100, label: '100 MPa' },
    { E: 300, label: '300 MPa' },
    { E: 1000, label: '1 GPa' },
    { E: 3000, label: '3 GPa' },
  ];

  const roomLineX = px(25);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
      {/* Left 8 cols: Interactive Ashby Plot */}
      <div className="lg:col-span-8 rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-4 shadow-xl flex flex-col justify-between">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div>
            <h2 className="text-sm font-bold text-white">
              {lang === 'zh'
                ? '📊 一张图选塑料：耐热温度 (Tg) vs 室温软硬 (模量 E)'
                : '📊 Ashby Polymer Picker: Heat Resistance (Tg) vs Room Stiffness (E)'}
            </h2>
            <p className="text-xs text-slate-400">
              {lang === 'zh'
                ? '悬停查看通俗特性，点击圆点一键载入 3D 拉伸实验室'
                : 'Hover any bubble for details, or click to jump directly into 3D simulation'}
            </p>
          </div>
          <span className="text-[11px] font-mono text-sky-300 bg-sky-500/10 border border-sky-500/25 px-2.5 py-1 rounded-full">
            {lang === 'zh' ? '竖虚线 = 室温 25°C' : 'Dashed = 25°C Room Temp'}
          </span>
        </div>

        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto select-none">
          <rect
            x={pad.left}
            y={pad.top}
            width={pw}
            height={ph}
            fill="#060a14"
            stroke="#1e293b"
            strokeWidth={1}
            rx={8}
          />

          {/* Rubbery vs Glassy Region Shading */}
          <rect
            x={pad.left}
            y={pad.top}
            width={roomLineX - pad.left}
            height={ph}
            fill="#38bdf8"
            fillOpacity={0.04}
          />
          <rect
            x={roomLineX}
            y={pad.top}
            width={pad.left + pw - roomLineX}
            height={ph}
            fill="#fb923c"
            fillOpacity={0.04}
          />

          {/* Top-lane Zone Headers (Zero collision with bubbles!) */}
          <text
            x={(pad.left + roomLineX) / 2}
            y={20}
            textAnchor="middle"
            fill="#7dd3fc"
            fontSize={10.5}
            fontWeight="600"
          >
            {lang === 'zh' ? '← 室温已软 / 橡胶高弹态' : '← Rubbery / Flexible at 25°C'}
          </text>
          <text
            x={(roomLineX + pad.left + pw) / 2}
            y={20}
            textAnchor="middle"
            fill="#fdba74"
            fontSize={10.5}
            fontWeight="600"
          >
            {lang === 'zh' ? '室温硬挺 / 玻璃态结构塑料 →' : 'Glassy / Rigid Engineering Plastics →'}
          </text>

          {/* 25°C Vertical Divider */}
          <line
            x1={roomLineX}
            y1={pad.top}
            x2={roomLineX}
            y2={pad.top + ph}
            stroke="#38bdf8"
            strokeWidth={1.5}
            strokeDasharray="5 4"
            strokeOpacity={0.7}
          />

          {/* Horizontal Grid + Human-Readable Ticks */}
          {yTicks.map((t) => (
            <g key={t.E}>
              <line
                x1={pad.left}
                y1={py(t.E)}
                x2={pad.left + pw}
                y2={py(t.E)}
                stroke="#172033"
                strokeDasharray="3 3"
              />
              <text
                x={pad.left - 8}
                y={py(t.E) + 3.5}
                textAnchor="end"
                fill="#94a3b8"
                fontSize={10}
                className="font-mono"
              >
                {t.label}
              </text>
            </g>
          ))}

          {/* X Axis Temperature Ticks */}
          {[-100, -50, 0, 50, 100, 150].map((t) => (
            <g key={t}>
              <line
                x1={px(t)}
                y1={pad.top}
                x2={px(t)}
                y2={pad.top + ph}
                stroke="#172033"
                strokeOpacity={0.6}
                strokeDasharray="2 4"
              />
              <text
                x={px(t)}
                y={pad.top + ph + 15}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize={9.5}
                className="font-mono"
              >
                {t}°C
              </text>
            </g>
          ))}

          {/* Polymer Bubbles with Guaranteed Collision-Free Labels */}
          {POLYMER_LIST.map((p) => {
            const cx = px(p.tgC);
            const cy = py(p.roomModulusMPa);
            const isFocused = p.id === focusPolymer.id;
            const isSelected = p.id === activeId;
            const off = LABEL_OFFSETS[p.id];
            return (
              <g
                key={p.id}
                onMouseEnter={() => setHoveredId(p.id)}
                onMouseLeave={() => setHoveredId(null)}
                onClick={() => onSelectForLab(p.id, 'tensile')}
                className="cursor-pointer"
              >
                {isFocused && (
                  <circle
                    cx={cx}
                    cy={cy}
                    r={18}
                    fill={p.chainColorHex}
                    fillOpacity={0.18}
                  />
                )}
                <circle
                  cx={cx}
                  cy={cy}
                  r={isFocused ? 12 : isSelected ? 11 : 9}
                  fill={p.chainColorHex}
                  fillOpacity={isFocused ? 0.98 : 0.78}
                  stroke={isFocused ? '#ffffff' : '#060a14'}
                  strokeWidth={isFocused ? 2.5 : 1.5}
                />
                <text
                  x={cx + off.dx}
                  y={cy + off.dy}
                  textAnchor={off.anchor}
                  fill={isFocused ? '#ffffff' : '#cbd5e1'}
                  fontSize={isFocused ? 12 : 10.5}
                  fontWeight={isFocused ? '700' : '600'}
                  className="font-mono"
                >
                  {p.shortName}
                </text>
              </g>
            );
          })}

          <text x={pad.left + pw / 2} y={h - 6} textAnchor="middle" fill="#cbd5e1" fontSize={11}>
            {lang === 'zh'
              ? '玻璃化变软温度 Tg (°C) —— 越往右越不怕高温烫变形'
              : 'Glass Transition Temp Tg (°C) — Higher Means Better Heat Resistance'}
          </text>
          <text
            transform={`translate(16, ${pad.top + ph / 2}) rotate(-90)`}
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize={11}
          >
            {lang === 'zh' ? '室温软硬程度（模量 E）' : 'Room-Temp Stiffness (Modulus E)'}
          </text>
        </svg>
      </div>

      {/* Right 4 cols: Live Focused Polymer Selection Card */}
      <div className="lg:col-span-4 rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-4 shadow-xl flex flex-col justify-between gap-4">
        <div className="space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <span
                  className="w-3 h-3 rounded-full"
                  style={{ backgroundColor: focusPolymer.chainColorHex }}
                />
                <h3 className="text-base font-bold text-white">
                  {lang === 'zh' ? focusPolymer.nameZh : focusPolymer.nameEn}
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                {lang === 'zh' ? focusPolymer.everydayZh : focusPolymer.everydayEn}
              </p>
            </div>
            <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-amber-500/15 text-amber-300 border border-amber-500/30">
              Tg {focusPolymer.tgC}°C
            </span>
          </div>

          {/* Key Specs */}
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-xl bg-slate-900/90 border border-white/[0.06] p-2.5">
              <div className="text-[11px] text-slate-400">
                {lang === 'zh' ? '室温有多硬' : 'Room Stiffness'}
              </div>
              <div className="text-sm font-bold font-mono text-emerald-300 mt-0.5">
                {formatStiffness(focusPolymer.roomModulusMPa)}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/90 border border-white/[0.06] p-2.5">
              <div className="text-[11px] text-slate-400">
                {lang === 'zh' ? '室温能拉多长' : 'Room Stretch'}
              </div>
              <div className="text-sm font-bold font-mono text-cyan-300 mt-0.5">
                {focusPolymer.roomElongationPct}%
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/90 border border-white/[0.06] p-2.5">
              <div className="text-[11px] text-slate-400">
                {lang === 'zh' ? '熔化温度 / 软化流' : 'Melt / Flow Temp'}
              </div>
              <div className="text-sm font-bold font-mono text-rose-300 mt-0.5">
                {focusPolymer.tmC !== null
                  ? `${focusPolymer.tmC}°C`
                  : lang === 'zh'
                    ? `无定形 ~${focusPolymer.tfC}°C`
                    : `Amorph ~${focusPolymer.tfC}°C`}
              </div>
            </div>
            <div className="rounded-xl bg-slate-900/90 border border-white/[0.06] p-2.5">
              <div className="text-[11px] text-slate-400">
                {lang === 'zh' ? '分子规整结晶度' : 'Crystallinity'}
              </div>
              <div className="text-sm font-bold font-mono text-indigo-300 mt-0.5">
                {Math.round(focusPolymer.crystallinity * 100)}%
              </div>
            </div>
          </div>

          <div className="rounded-xl bg-cyan-950/30 border border-cyan-500/25 p-3 text-xs leading-relaxed text-cyan-100">
            <div className="flex items-center gap-1 font-bold text-cyan-300 mb-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? '为什么长这样？（大白话）' : 'Why it behaves like this'}</span>
            </div>
            {lang === 'zh' ? focusPolymer.microExplainZh : focusPolymer.microExplainEn}
          </div>
        </div>

        {/* Jump into 3D Labs */}
        <div className="space-y-2 pt-2 border-t border-white/[0.08]">
          <button
            type="button"
            onClick={() => onSelectForLab(focusPolymer.id, 'tensile')}
            className="w-full inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-lg shadow-cyan-500/20 cursor-pointer transition-colors"
          >
            <FlaskConical className="w-4 h-4" />
            <span>
              {lang === 'zh'
                ? `去实验室拉扯 ${focusPolymer.shortName} 分子链`
                : `Pull ${focusPolymer.shortName} Chains in 3D`}
            </span>
          </button>

          {focusPolymer.fdmPrint && (
            <button
              type="button"
              onClick={() => onSelectForLab(focusPolymer.id, 'fdm')}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/40 text-xs font-semibold cursor-pointer transition-colors"
            >
              <Printer className="w-4 h-4" />
              <span>
                {lang === 'zh'
                  ? `去模拟 ${focusPolymer.shortName} 的 3D 打印翘边`
                  : `Simulate ${focusPolymer.shortName} 3D Printing`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
