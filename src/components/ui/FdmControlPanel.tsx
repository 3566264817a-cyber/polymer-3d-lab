import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Fan,
  Flame,
  Gauge,
  Layers,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  Thermometer,
  Wrench,
} from 'lucide-react';
import {
  FdmParams,
  FdmTelemetry,
  Language,
  PolymerId,
  PolymerSpec,
  TroubleshootCase,
} from '../../types';
import { CriticalMarker, CriticalSlider } from './CriticalSlider';

interface FdmControlPanelProps {
  polymer: PolymerSpec;
  params: FdmParams;
  onChangeParams: (next: FdmParams) => void;
  onSelectPolymer: (id: PolymerId) => void;
  onRestartPrint: () => void;
  paused: boolean;
  onTogglePause: () => void;
  telemetry: FdmTelemetry | null;
  troubleshootCases: TroubleshootCase[];
  onLoadTroubleshoot: (tc: TroubleshootCase) => void;
  lang: Language;
}

export const FdmControlPanel: React.FC<FdmControlPanelProps> = ({
  polymer,
  params,
  onChangeParams,
  onSelectPolymer,
  onRestartPrint,
  paused,
  onTogglePause,
  telemetry,
  troubleshootCases,
  onLoadTroubleshoot,
  lang,
}) => {
  const meltOrFlow = polymer.tmC ?? polymer.tfC;
  const nozzleMarkers: CriticalMarker[] = [
    {
      id: 'flow',
      value: Math.min(310, Math.max(170, meltOrFlow)),
      label: polymer.tmC !== null ? `Tm ${polymer.tmC}°` : `Tf ${polymer.tfC}°`,
      color: '#f43f5e',
    },
  ];
  const bedMarkers: CriticalMarker[] =
    polymer.tgC >= 20 && polymer.tgC <= 130
      ? [
          {
            id: 'tg',
            value: polymer.tgC,
            label: `Tg ${polymer.tgC}°`,
            color: '#f59e0b',
            title:
              lang === 'zh'
                ? '热床接近 Tg 可让底层分子微松弛贴紧平台防翘边'
                : 'Bed near Tg relaxes bottom thermal stress',
          },
        ]
      : [];

  const applyPreset = (patch: Partial<FdmParams> & { polymerId: PolymerId }) => {
    if (patch.polymerId !== params.polymerId) {
      onSelectPolymer(patch.polymerId);
    }
    onChangeParams({
      ...params,
      ...patch,
    });
  };

  const warpMm = telemetry?.warpMm ?? 0;
  const weldPct = telemetry?.interlayerWeldPct ?? 100;

  return (
    <div className="space-y-3">
      {/* Quick Disaster vs Fixed Presets */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-3.5 shadow-xl space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-bold text-slate-200">
            {lang === 'zh' ? '⚡ 一键体验“翻车 vs 完美参数”' : '⚡ One-Click Failure vs Ideal Presets'}
          </span>
          <span className="text-[10.5px] text-slate-400">
            {lang === 'zh' ? '先看翘边，再调好它！' : 'Watch warp, then fix it!'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <button
            type="button"
            onClick={() =>
              applyPreset({
                polymerId: 'abs',
                nozzleTempC: 245,
                bedTempC: 45,
                chamberTempC: 22,
                fanSpeedPct: 85,
                printSpeedMmS: 110,
                brimEnabled: false,
              })
            }
            className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-200 border border-rose-500/40 font-semibold cursor-pointer transition-colors"
          >
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {lang === 'zh' ? 'ABS 凉床无封箱（狂翘）' : 'ABS Cold Bed (Severe Warp)'}
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              applyPreset({
                polymerId: 'abs',
                nozzleTempC: 260,
                bedTempC: 105,
                chamberTempC: 60,
                fanSpeedPct: 10,
                printSpeedMmS: 80,
                brimEnabled: true,
              })
            }
            className="flex items-center justify-center gap-1.5 py-2 px-2.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 text-emerald-200 border border-emerald-500/40 font-semibold cursor-pointer transition-colors"
          >
            <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">
              {lang === 'zh' ? 'ABS 热床+封箱（压平）' : 'ABS Enclosed + Bed (Flat)'}
            </span>
          </button>
        </div>
      </div>

      {/* Main FDM Process Sliders */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-4 shadow-xl space-y-3.5">
        <CriticalSlider
          label={lang === 'zh' ? '喷头熔融温度' : 'Nozzle Temp'}
          icon={<Flame className="w-3.5 h-3.5 text-rose-400" />}
          value={params.nozzleTempC}
          min={170}
          max={310}
          step={1}
          valueDisplay={`${params.nozzleTempC} °C`}
          accentColor="#f43f5e"
          markers={nozzleMarkers}
          onChange={(v) => onChangeParams({ ...params, nozzleTempC: v })}
        />

        <CriticalSlider
          label={
            lang === 'zh'
              ? '热床平台温度（贴近 Tg 防翘边）'
              : 'Heated Bed Temp (Near Tg)'
          }
          icon={<Thermometer className="w-3.5 h-3.5 text-amber-300" />}
          value={params.bedTempC}
          min={20}
          max={130}
          step={1}
          valueDisplay={`${params.bedTempC} °C`}
          accentColor="#f59e0b"
          markers={bedMarkers}
          onChange={(v) => onChangeParams({ ...params, bedTempC: v })}
        />

        <CriticalSlider
          label={
            lang === 'zh'
              ? '封箱保温温度（缩小上下温差）'
              : 'Chamber Enclosure Temp'
          }
          icon={<ShieldCheck className="w-3.5 h-3.5 text-orange-300" />}
          value={params.chamberTempC}
          min={15}
          max={90}
          step={1}
          valueDisplay={`${params.chamberTempC} °C`}
          accentColor="#fb923c"
          onChange={(v) => onChangeParams({ ...params, chamberTempC: v })}
        />

        <CriticalSlider
          label={
            lang === 'zh'
              ? '散热风扇转速（过高会冻死层间焊接）'
              : 'Part Cooling Fan (High Hurts Weld)'
          }
          icon={<Fan className="w-3.5 h-3.5 text-sky-300" />}
          value={params.fanSpeedPct}
          min={0}
          max={100}
          step={5}
          valueDisplay={`${params.fanSpeedPct} %`}
          accentColor="#38bdf8"
          onChange={(v) => onChangeParams({ ...params, fanSpeedPct: v })}
        />

        <CriticalSlider
          label={lang === 'zh' ? '喷头走线速度' : 'Print Speed'}
          icon={<Gauge className="w-3.5 h-3.5 text-indigo-300" />}
          value={params.printSpeedMmS}
          min={20}
          max={250}
          step={5}
          valueDisplay={`${params.printSpeedMmS} mm/s`}
          accentColor="#818cf8"
          onChange={(v) => onChangeParams({ ...params, printSpeedMmS: v })}
        />

        {/* Brim & Playback Controls */}
        <div className="pt-2 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-200 cursor-pointer">
            <input
              type="checkbox"
              checked={Boolean(params.brimEnabled)}
              onChange={(e) => onChangeParams({ ...params, brimEnabled: e.target.checked })}
              className="accent-emerald-400"
            />
            <Layers className="w-3.5 h-3.5 text-emerald-400" />
            <span>{lang === 'zh' ? '加防翘裙边 (Brim)' : 'Add Anti-Warp Brim'}</span>
          </label>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onTogglePause}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 text-xs font-semibold cursor-pointer"
            >
              {paused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{paused ? (lang === 'zh' ? '继续' : 'Resume') : lang === 'zh' ? '暂停' : 'Pause'}</span>
            </button>
            <button
              type="button"
              onClick={onRestartPrint}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{lang === 'zh' ? '重头打印' : 'Reprint'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Plain-Language Diagnosis + Printable Guide */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-3.5 shadow-xl space-y-2.5">
        <div className="text-xs font-bold text-amber-300 flex items-center justify-between">
          <span>
            {lang === 'zh'
              ? `🖨️ ${polymer.shortName} 打印物理诊断`
              : `🖨️ ${polymer.shortName} Print Diagnosis`}
          </span>
          {polymer.fdmPrint && (
            <span className="font-mono text-[10.5px] text-slate-400">
              {polymer.fdmPrint.nozzleC} / {polymer.fdmPrint.bedC}
            </span>
          )}
        </div>

        <p className="text-[11.5px] text-slate-300 leading-relaxed">
          {warpMm > 0.6
            ? lang === 'zh'
              ? `新料丝跌破 Tg (${polymer.tgC}°C) 迅速收缩，而底层被热床拽住，导致四角翘起 ${warpMm.toFixed(2)} mm！请升高热床接近 ${polymer.tgC}°C 并开启封箱保温、调低风扇。`
              : `Cooling fast below Tg (${polymer.tgC}°C) causes severe contraction (${warpMm.toFixed(2)} mm corner lift). Raise bed toward ${polymer.tgC}°C, enclose chamber, and cut fan.`
            : weldPct < 75
              ? lang === 'zh'
                ? `层间大分子链还没来得及跨层蠕动缠结就被吹冷冻结（焊接强度仅 ${weldPct.toFixed(0)}%），极易沿层纹掰裂！请调低风扇或略升喷头温度。`
                : `Chains freeze before reptation inter-diffusion finishes (weld ${weldPct.toFixed(0)}%). Lower cooling fan or raise nozzle temp.`
              : polymer.fdmPrint
                ? lang === 'zh'
                  ? polymer.fdmPrint.tipZh
                  : polymer.fdmPrint.tipEn
                : lang === 'zh'
                  ? '该材料（如 HDPE / PS）因为收缩率极大或过脆，极少用于桌面 FDM 3D 打印；可借它观察极端收缩翘边机理。'
                  : 'Rarely FDM printed due to extreme shrinkage or brittleness—great for observing thermal stress.'}
        </p>

        {/* Quick Troubleshoot Deep-Dive Buttons */}
        <div className="pt-1 border-t border-white/[0.06] space-y-1.5">
          <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-400">
            <Wrench className="w-3 h-3" />
            <span>{lang === 'zh' ? '常见 3D 打印翻车场景一键看：' : 'Jump to Common Print Failures:'}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {troubleshootCases.map((tc) => (
              <button
                key={tc.id}
                type="button"
                onClick={() => onLoadTroubleshoot(tc)}
                className="text-left px-2 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/[0.06] text-[10.5px] text-slate-200 leading-tight cursor-pointer transition-colors truncate"
                title={lang === 'zh' ? tc.titleZh : tc.titleEn}
              >
                {lang === 'zh' ? tc.titleZh : tc.titleEn}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
