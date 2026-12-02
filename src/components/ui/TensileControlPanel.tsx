import React from 'react';
import {
  Box,
  Info,
  MoveHorizontal,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  Thermometer,
} from 'lucide-react';
import {
  Language,
  PhysicalState,
  PolymerSimulationSnapshot,
  PolymerSpec,
  VerletTelemetry,
} from '../../types';
import { CriticalMarker, CriticalSlider } from './CriticalSlider';
import { describePolymerStateAtTemp } from './polymerNarrative';

interface TensileControlPanelProps {
  polymer: PolymerSpec;
  tempC: number;
  onChangeTemp: (t: number) => void;
  strainPct: number;
  onChangeStrain: (s: number) => void;
  autoPulling: boolean;
  onToggleAutoPull: () => void;
  onResetTensile: () => void;
  showShell: boolean;
  onToggleShell: (v: boolean) => void;
  autoRotate: boolean;
  onToggleAutoRotate: (v: boolean) => void;
  snapshot: PolymerSimulationSnapshot;
  verletTelemetry: VerletTelemetry | null;
  lang: Language;
}

function getStateBadge(state: PhysicalState, lang: Language) {
  switch (state) {
    case 'glassy':
      return {
        label: lang === 'zh' ? '🧊 冻住脆硬态（玻璃态）' : '🧊 Frozen Glassy',
        cls: 'bg-sky-500/15 text-sky-300 border-sky-500/35',
      };
    case 'transition':
      return {
        label: lang === 'zh' ? '🌊 正在变软转折区 (Tg)' : '🌊 Softening Zone (Tg)',
        cls: 'bg-amber-500/15 text-amber-300 border-amber-500/35',
      };
    case 'rubbery':
      return {
        label: lang === 'zh' ? '🧬 柔软高弹可拉长' : '🧬 Rubbery & Ductile',
        cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/35',
      };
    case 'molten':
      return {
        label: lang === 'zh' ? '🔥 高温融化流动态' : '🔥 Molten Melt Flow',
        cls: 'bg-rose-500/15 text-rose-300 border-rose-500/35',
      };
  }
}

function formatWlfSpeed(wlfLogAT: number | null, lang: Language): string {
  if (wlfLogAT === null) {
    return lang === 'zh' ? '不在软化区' : 'Outside WLF';
  }
  const power = -wlfLogAT;
  if (Math.abs(power) < 0.15) return lang === 'zh' ? '≈ 1× (刚越过 Tg)' : '≈ 1× (At Tg)';
  if (power > 0) {
    return lang === 'zh' ? `快 10^${power.toFixed(1)} 倍` : `10^${power.toFixed(1)}× faster`;
  }
  return lang === 'zh' ? `慢 10^${Math.abs(power).toFixed(1)} 倍` : `10^${Math.abs(power).toFixed(1)}× slower`;
}

export const TensileControlPanel: React.FC<TensileControlPanelProps> = ({
  polymer,
  tempC,
  onChangeTemp,
  strainPct,
  onChangeStrain,
  autoPulling,
  onToggleAutoPull,
  onResetTensile,
  showShell,
  onToggleShell,
  autoRotate,
  onToggleAutoRotate,
  snapshot,
  verletTelemetry,
  lang,
}) => {
  const tempMarkers: CriticalMarker[] = [
    {
      id: 'tg',
      value: polymer.tgC,
      label: `Tg ${polymer.tgC}°C`,
      color: '#f59e0b',
      title: lang === 'zh' ? '点击跳转到变软温度 Tg' : 'Jump to Tg',
    },
    {
      id: 'tm',
      value: polymer.tmC ?? polymer.tfC,
      label: polymer.tmC !== null ? `Tm ${polymer.tmC}°C` : `Tf ${polymer.tfC}°C`,
      color: '#f43f5e',
      title: lang === 'zh' ? '点击跳转到熔化/流动温度' : 'Jump to Melt/Flow Temp',
    },
  ];

  const strainMarkers: CriticalMarker[] =
    snapshot.state !== 'molten'
      ? [
          {
            id: 'fracture',
            value: Math.min(150, Math.round(snapshot.fractureStrainPct)),
            label:
              lang === 'zh'
                ? `断键极限 ~${snapshot.fractureStrainPct.toFixed(0)}%`
                : `Snap ~${snapshot.fractureStrainPct.toFixed(0)}%`,
            color: '#f43f5e',
          },
        ]
      : [];

  const activeState = verletTelemetry?.state ?? snapshot.state;
  const stateBadge = getStateBadge(activeState, lang);
  const brokenCount = verletTelemetry?.brokenBondCount ?? 0;
  const totalBonds = verletTelemetry?.totalBondCount ?? 700;
  const modulusMPa = verletTelemetry?.modulusMPa ?? snapshot.modulusMPa;
  const orientationP2 = verletTelemetry?.orientationP2 ?? snapshot.orientationOrder;
  const crystalIntactPct = verletTelemetry
    ? Math.round(verletTelemetry.crystalIntactRatio * 100)
    : Math.round(polymer.crystallinity * 100);

  return (
    <div className="space-y-3">
      {/* Control Deck */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-4 shadow-xl space-y-4">
        {/* Temperature Control */}
        <div className="space-y-2.5">
          <CriticalSlider
            label={
              lang === 'zh'
                ? '调温度（跨过黄线 Tg 链条就变软）'
                : 'Temperature (Cross Tg to Soften)'
            }
            icon={<Thermometer className="w-4 h-4 text-amber-300" />}
            value={tempC}
            min={-130}
            max={280}
            step={1}
            valueDisplay={`${tempC} °C`}
            accentColor="#f59e0b"
            markers={tempMarkers}
            onChange={onChangeTemp}
          />

          <div className="grid grid-cols-4 gap-1.5 text-[11px]">
            <button
              type="button"
              onClick={() => onChangeTemp(25)}
              className="py-1.5 px-1 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-medium cursor-pointer truncate"
            >
              {lang === 'zh' ? '室温 25°' : 'Room 25°'}
            </button>
            <button
              type="button"
              onClick={() => onChangeTemp(polymer.tgC)}
              className="py-1.5 px-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 text-amber-200 border border-amber-500/30 font-medium cursor-pointer truncate"
            >
              Tg {polymer.tgC}°
            </button>
            <button
              type="button"
              onClick={() => onChangeTemp(Math.min(280, polymer.tgC + 25))}
              className="py-1.5 px-1 rounded-lg bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/30 font-medium cursor-pointer truncate"
            >
              {lang === 'zh' ? '软弹态' : 'Rubbery'}
            </button>
            <button
              type="button"
              onClick={() => onChangeTemp(Math.min(280, (polymer.tmC ?? polymer.tfC) + 15))}
              className="py-1.5 px-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/30 font-medium cursor-pointer truncate"
            >
              {lang === 'zh' ? '熔化态' : 'Molten'}
            </button>
          </div>
        </div>

        {/* Tensile Strain Control */}
        <div className="space-y-2.5 pt-3 border-t border-white/[0.08]">
          <CriticalSlider
            label={
              lang === 'zh'
                ? '用力拉扯样条（看断键与变细颈）'
                : 'Pull Specimen (Watch Necking & Snap)'
            }
            icon={<MoveHorizontal className="w-4 h-4 text-cyan-300" />}
            value={strainPct}
            min={0}
            max={150}
            step={0.5}
            valueDisplay={`${strainPct.toFixed(1)} %`}
            accentColor="#22d3ee"
            markers={strainMarkers}
            onChange={onChangeStrain}
          />

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleAutoPull}
              className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-md shadow-cyan-500/20 cursor-pointer transition-colors"
            >
              {autoPulling ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>
                {autoPulling
                  ? lang === 'zh'
                    ? '暂停拉扯'
                    : 'Pause'
                  : lang === 'zh'
                    ? '一键自动拉断实验'
                    : 'Auto Tensile Pull'}
              </span>
            </button>
            <button
              type="button"
              onClick={onResetTensile}
              className="inline-flex items-center gap-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer transition-colors"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? '重置试样' : 'Reset'}</span>
            </button>
          </div>
        </div>

        {/* 3D Helpers (Camera presets are directly on top-right of 3D stage) */}
        <div className="pt-2.5 border-t border-white/[0.08] flex items-center justify-between text-[11.5px] text-slate-300">
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={showShell}
              onChange={(e) => onToggleShell(e.target.checked)}
              className="accent-cyan-400"
            />
            <Box className="w-3.5 h-3.5 text-cyan-400" />
            <span>{lang === 'zh' ? '透明样条外壳' : 'Specimen Shell'}</span>
          </label>
          <label className="inline-flex items-center gap-1.5 cursor-pointer">
            <input
              type="checkbox"
              checked={autoRotate}
              onChange={(e) => onToggleAutoRotate(e.target.checked)}
              className="accent-cyan-400"
            />
            <RotateCw className="w-3.5 h-3.5 text-slate-400" />
            <span>{lang === 'zh' ? '轻柔环绕摆动' : 'Gentle Orbit'}</span>
          </label>
        </div>
      </div>

      {/* Live Telemetry & Plain-Language Explanation */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-4 shadow-xl space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-white">
              {lang === 'zh' ? polymer.nameZh : polymer.nameEn}
            </h2>
            <p className="text-[11.5px] text-slate-400 mt-0.5">
              {lang === 'zh' ? polymer.everydayZh : polymer.everydayEn}
            </p>
          </div>
          <span className={`text-[11px] font-semibold px-2 py-1 rounded-lg border shrink-0 ${stateBadge.cls}`}>
            {stateBadge.label}
          </span>
        </div>

        {/* 4 Live Solver Metrics */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-xl bg-slate-900/90 border border-white/[0.06] p-2.5">
            <div className="text-[10.5px] text-slate-400">
              {lang === 'zh' ? '此刻有多硬（模量 E）' : 'Current Stiffness (E)'}
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-emerald-300 mt-0.5">
              {modulusMPa >= 1000
                ? `${(modulusMPa / 1000).toFixed(2)} GPa`
                : `${modulusMPa.toFixed(1)} MPa`}
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-white/[0.06] p-2.5">
            <div className="text-[10.5px] text-slate-400">
              {lang === 'zh' ? '真·拉断化学键' : 'Broken Chain Bonds'}
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-rose-300 mt-0.5">
              {brokenCount} / {totalBonds}
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-white/[0.06] p-2.5">
            <div className="text-[10.5px] text-slate-400">
              {lang === 'zh' ? '链条拉直整齐度 (P₂)' : 'Chain Alignment (P₂)'}
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-cyan-300 mt-0.5">
              {Math.round(orientationP2 * 100)}% ({orientationP2.toFixed(2)})
            </div>
          </div>

          <div className="rounded-xl bg-slate-900/90 border border-white/[0.06] p-2.5">
            <div className="text-[10.5px] text-slate-400">
              {verletTelemetry && polymer.crystallinity > 0.08
                ? lang === 'zh'
                  ? '完好结晶片晶'
                  : 'Intact Crystals'
                : lang === 'zh'
                  ? '链段松弛变快倍率'
                  : 'Segment Mobility'}
            </div>
            <div className="text-sm font-bold font-mono tabular-nums text-amber-300 mt-0.5 truncate">
              {verletTelemetry && polymer.crystallinity > 0.08
                ? `${crystalIntactPct}%`
                : formatWlfSpeed(snapshot.wlfLogAT, lang)}
            </div>
          </div>
        </div>

        {/* Plain Language Principle (Dynamically reflects current temperature/state) */}
        <div className="rounded-xl bg-cyan-950/30 border border-cyan-500/25 p-3 text-xs leading-relaxed text-cyan-100">
          <strong className="text-cyan-300">
            {lang === 'zh' ? '🔬 大白话看懂此刻发生了什么：' : '🔬 What is happening right now: '}
          </strong>
          {describePolymerStateAtTemp(polymer, snapshot, tempC, lang)}
        </div>

        <div className="text-[10.5px] text-slate-500 flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>
            {lang === 'zh'
              ? `参考物性：${polymer.sourceRef}。3D 求解器为教学级粗粒化 Verlet 动力学模型，非全原子分子动力学（MD）。`
              : `Data: ${polymer.sourceRef}. Educational coarse-grained Verlet model (not full-atomistic MD).`}
          </span>
        </div>
      </div>
    </div>
  );
};
