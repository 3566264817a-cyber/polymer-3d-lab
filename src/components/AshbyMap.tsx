import React from 'react';
import { Language, PolymerId } from '../types';
import { POLYMER_LIST } from '../data/polymers';

interface AshbyMapProps {
  activeId: PolymerId;
  onSelect: (id: PolymerId) => void;
  lang: Language;
}

/** Interactive Ashby Property Selection Map: Heat Resistance (Tg) vs Room-Temp Stiffness (Modulus E). */
export const AshbyMap: React.FC<AshbyMapProps> = ({ activeId, onSelect, lang }) => {
  const w = 640;
  const h = 250;
  const pad = { top: 22, right: 24, bottom: 38, left: 56 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const xMin = -140;
  const xMax = 175;
  const logMin = 1.0; // 10 MPa
  const logMax = 3.8; // ~6300 MPa

  const px = (tg: number) => pad.left + ((tg - xMin) / (xMax - xMin)) * pw;
  const py = (E: number) =>
    pad.top + (1 - (Math.log10(Math.max(10, E)) - logMin) / (logMax - logMin)) * ph;

  return (
    <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
        <div>
          <h3 className="text-sm font-bold text-white">
            {lang === 'zh' ? '一张图选材料：耐热温度 (Tg) vs 室温硬度 (模量 E)' : 'Interactive Ashby Map: Heat Resistance (Tg) vs Room Stiffness (E)'}
          </h3>
          <p className="text-[11px] text-slate-400">
            {lang === 'zh' ? '点击任意材料圆点，上方 3D 分子实验室立刻切到该材料' : 'Click any polymer node to load it into the 3D lab immediately'}
          </p>
        </div>
        <span className="text-[11px] text-slate-400 bg-slate-800 px-2.5 py-1 rounded-full">
          {lang === 'zh' ? '竖虚线 = 室温 25°C' : 'Dashed Line = 25°C Room Temp'}
        </span>
      </div>

      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-auto">
        <rect x={pad.left} y={pad.top} width={pw} height={ph} fill="#0b1222" rx={6} />
        {/* Room temp divider */}
        <line x1={px(25)} y1={pad.top} x2={px(25)} y2={pad.top + ph} stroke="#38bdf8" strokeDasharray="4 4" strokeOpacity={0.55} />
        <text x={px(25) - 6} y={pad.top + 14} textAnchor="end" fill="#7dd3fc" fontSize={10}>
          {lang === 'zh' ? '← 室温已软/高弹' : '← Rubbery at 25°C'}
        </text>
        <text x={px(25) + 6} y={pad.top + 14} textAnchor="start" fill="#fca5a5" fontSize={10}>
          {lang === 'zh' ? '室温硬挺/玻璃态 →' : 'Glassy at 25°C →'}
        </text>

        {/* Y grid */}
        {[30, 100, 1000, 3000].map((E) => (
          <g key={E}>
            <line x1={pad.left} y1={py(E)} x2={pad.left + pw} y2={py(E)} stroke="#1e293b" strokeDasharray="3 3" />
            <text x={pad.left - 8} y={py(E) + 3.5} textAnchor="end" fill="#64748b" fontSize={10}>
              {E}
            </text>
          </g>
        ))}

        {/* Polymer Bubbles */}
        {POLYMER_LIST.map((p) => {
          const cx = px(p.tgC);
          const cy = py(p.roomModulusMPa);
          const isActive = p.id === activeId;
          return (
            <g
              key={p.id}
              onClick={() => onSelect(p.id)}
              className="cursor-pointer transition-transform"
            >
              <circle
                cx={cx}
                cy={cy}
                r={isActive ? 13 : 9}
                fill={p.chainColorHex}
                fillOpacity={isActive ? 0.95 : 0.72}
                stroke={isActive ? '#ffffff' : '#0f172a'}
                strokeWidth={isActive ? 2.5 : 1.5}
              />
              <text
                x={cx}
                y={p.id === 'pa6' ? cy + (isActive ? 26 : 21) : cy - (isActive ? 17 : 13)}
                textAnchor="middle"
                fill={isActive ? '#ffffff' : '#cbd5e1'}
                fontSize={isActive ? 12 : 10.5}
                fontWeight={isActive ? '700' : '600'}
              >
                {p.shortName}
              </text>
            </g>
          );
        })}

        <text x={pad.left + pw / 2} y={h - 6} textAnchor="middle" fill="#94a3b8" fontSize={11}>
          {lang === 'zh' ? '玻璃化转变温度 Tg (°C) — 越往右越耐热' : 'Glass Transition Temperature Tg (°C)'}
        </text>
        <text
          transform={`translate(14, ${pad.top + ph / 2}) rotate(-90)`}
          textAnchor="middle"
          fill="#94a3b8"
          fontSize={11}
        >
          {lang === 'zh' ? '室温模量 (MPa)' : 'Modulus (MPa)'}
        </text>
      </svg>
    </div>
  );
};
