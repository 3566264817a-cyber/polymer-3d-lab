import React from 'react';
import { MoveHorizontal, Pause, Play, RotateCcw, Zap } from 'lucide-react';
import {
  ComparePreset,
  Language,
  PolymerId,
  PolymerSimulationSnapshot,
  PolymerSpec,
} from '../../types';
import { POLYMER_LIST } from '../../data/polymers';
import { CriticalMarker, CriticalSlider } from './CriticalSlider';

interface CompareControlPanelProps {
  presets: ComparePreset[];
  activePresetId: string | null;
  onSelectPreset: (preset: ComparePreset) => void;
  leftPolymer: PolymerSpec;
  leftTempC: number;
  onChangeLeft: (id: PolymerId, tempC: number) => void;
  rightPolymer: PolymerSpec;
  rightTempC: number;
  onChangeRight: (id: PolymerId, tempC: number) => void;
  strainPct: number;
  onChangeStrain: (s: number) => void;
  autoPulling: boolean;
  onToggleAutoPull: () => void;
  onResetStrain: () => void;
  leftSnapshot: PolymerSimulationSnapshot;
  rightSnapshot: PolymerSimulationSnapshot;
  lang: Language;
}

export const CompareControlPanel: React.FC<CompareControlPanelProps> = ({
  presets,
  activePresetId,
  onSelectPreset,
  leftPolymer,
  leftTempC,
  onChangeLeft,
  rightPolymer,
  rightTempC,
  onChangeRight,
  strainPct,
  onChangeStrain,
  autoPulling,
  onToggleAutoPull,
  onResetStrain,
  leftSnapshot,
  rightSnapshot,
  lang,
}) => {
  const strainMarkers: CriticalMarker[] = [
    ...(leftSnapshot.state !== 'molten'
      ? [
          {
            id: 'left-break',
            value: Math.min(150, Math.round(leftSnapshot.fractureStrainPct)),
            label: `${lang === 'zh' ? '左断' : 'L'} ${leftSnapshot.fractureStrainPct.toFixed(0)}%`,
            color: '#38bdf8',
          },
        ]
      : []),
    ...(rightSnapshot.state !== 'molten'
      ? [
          {
            id: 'right-break',
            value: Math.min(150, Math.round(rightSnapshot.fractureStrainPct)),
            label: `${lang === 'zh' ? '右断' : 'R'} ${rightSnapshot.fractureStrainPct.toFixed(0)}%`,
            color: '#34d399',
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-3">
      {/* Preset Showdowns */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-3.5 shadow-xl space-y-2">
        <div className="flex items-center gap-1.5 text-xs font-bold text-violet-300">
          <Zap className="w-3.5 h-3.5" />
          <span>
            {lang === 'zh'
              ? '经典同屏震撼对比（5 秒秒懂高分子）'
              : 'Classic Side-by-Side Showdowns'}
          </span>
        </div>

        <div className="space-y-1.5">
          {presets.map((pr) => {
            const active = activePresetId === pr.id;
            return (
              <button
                key={pr.id}
                type="button"
                onClick={() => onSelectPreset(pr)}
                className={`w-full text-left px-3 py-2 rounded-xl border transition-all cursor-pointer ${
                  active
                    ? 'bg-violet-500/20 border-violet-400/60 text-white'
                    : 'bg-slate-900/80 border-white/[0.06] text-slate-300 hover:border-white/20'
                }`}
              >
                <div className="text-xs font-bold">
                  {lang === 'zh' ? pr.titleZh : pr.titleEn}
                </div>
                <div className="text-[11px] text-slate-400 mt-0.5">
                  {lang === 'zh' ? pr.subtitleZh : pr.subtitleEn}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Synchronized Tensile Pull */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-4 shadow-xl space-y-3">
        <CriticalSlider
          label={
            lang === 'zh'
              ? '左右同步用力拉扯（观察谁先啪断！）'
              : 'Synchronized Tensile Pull (Watch Who Snaps First!)'
          }
          icon={<MoveHorizontal className="w-3.5 h-3.5 text-violet-300" />}
          value={strainPct}
          min={0}
          max={150}
          step={0.5}
          valueDisplay={`${strainPct.toFixed(1)} %`}
          accentColor="#a78bfa"
          markers={strainMarkers}
          onChange={onChangeStrain}
        />

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleAutoPull}
            className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-violet-600 hover:bg-violet-500 text-white text-xs font-bold shadow-md shadow-violet-500/20 cursor-pointer"
          >
            {autoPulling ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
            <span>
              {autoPulling
                ? lang === 'zh'
                  ? '暂停对比拉伸'
                  : 'Pause'
                : lang === 'zh'
                  ? '一键同步拉扯对比'
                  : 'Auto Sync Pull'}
            </span>
          </button>
          <button
            type="button"
            onClick={onResetStrain}
            className="inline-flex items-center gap-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{lang === 'zh' ? '复原' : 'Reset'}</span>
          </button>
        </div>
      </div>

      {/* Left vs Right Independent Tuners & Telemetry */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
        {/* Left Side */}
        <div className="rounded-2xl bg-[#0a0f1d]/95 border border-sky-500/25 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-sky-300">
              {lang === 'zh' ? '◀ 左侧对比样条' : '◀ Left Specimen'}
            </span>
            <span
              className={`text-[10.5px] font-bold px-2 py-0.5 rounded ${
                leftSnapshot.isFractured
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {leftSnapshot.isFractured
                ? lang === 'zh'
                  ? `已脆断 @ ${leftSnapshot.fractureStrainPct.toFixed(0)}%`
                  : `Snapped @ ${leftSnapshot.fractureStrainPct.toFixed(0)}%`
                : lang === 'zh'
                  ? `完好 (${leftSnapshot.currentStressMPa.toFixed(1)} MPa)`
                  : `Intact (${leftSnapshot.currentStressMPa.toFixed(1)} MPa)`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={leftPolymer.id}
              onChange={(e) => onChangeLeft(e.target.value as PolymerId, leftTempC)}
              aria-label="Left Polymer"
              className="flex-1 bg-slate-900 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white"
            >
              {POLYMER_LIST.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'zh' ? p.nameZh : p.shortName} (Tg {p.tgC}°C)
                </option>
              ))}
            </select>
          </div>

          <CriticalSlider
            label={lang === 'zh' ? '左侧温度' : 'Left Temp'}
            value={leftTempC}
            min={-130}
            max={280}
            step={1}
            valueDisplay={`${leftTempC} °C`}
            accentColor="#38bdf8"
            markers={[
              {
                id: 'ltg',
                value: leftPolymer.tgC,
                label: `Tg ${leftPolymer.tgC}°`,
                color: '#f59e0b',
              },
            ]}
            onChange={(t) => onChangeLeft(leftPolymer.id, t)}
          />
        </div>

        {/* Right Side */}
        <div className="rounded-2xl bg-[#0a0f1d]/95 border border-emerald-500/25 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-emerald-300">
              {lang === 'zh' ? '▶ 右侧对比样条' : '▶ Right Specimen'}
            </span>
            <span
              className={`text-[10.5px] font-bold px-2 py-0.5 rounded ${
                rightSnapshot.isFractured
                  ? 'bg-rose-500/20 text-rose-300'
                  : 'bg-emerald-500/15 text-emerald-300'
              }`}
            >
              {rightSnapshot.isFractured
                ? lang === 'zh'
                  ? `已脆断 @ ${rightSnapshot.fractureStrainPct.toFixed(0)}%`
                  : `Snapped @ ${rightSnapshot.fractureStrainPct.toFixed(0)}%`
                : lang === 'zh'
                  ? `完好 (${rightSnapshot.currentStressMPa.toFixed(1)} MPa)`
                  : `Intact (${rightSnapshot.currentStressMPa.toFixed(1)} MPa)`}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={rightPolymer.id}
              onChange={(e) => onChangeRight(e.target.value as PolymerId, rightTempC)}
              aria-label="Right Polymer"
              className="flex-1 bg-slate-900 border border-white/10 rounded-lg px-2 py-1.5 text-xs text-white"
            >
              {POLYMER_LIST.map((p) => (
                <option key={p.id} value={p.id}>
                  {lang === 'zh' ? p.nameZh : p.shortName} (Tg {p.tgC}°C)
                </option>
              ))}
            </select>
          </div>

          <CriticalSlider
            label={lang === 'zh' ? '右侧温度' : 'Right Temp'}
            value={rightTempC}
            min={-130}
            max={280}
            step={1}
            valueDisplay={`${rightTempC} °C`}
            accentColor="#34d399"
            markers={[
              {
                id: 'rtg',
                value: rightPolymer.tgC,
                label: `Tg ${rightPolymer.tgC}°`,
                color: '#f59e0b',
              },
            ]}
            onChange={(t) => onChangeRight(rightPolymer.id, t)}
          />
        </div>
      </div>
    </div>
  );
};
