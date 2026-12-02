import React, { useEffect, useMemo, useState } from 'react';
import { Language, PolymerId } from './types';
import { POLYMER_LIST, POLYMERS, TROUBLESHOOT_CASES } from './data/polymers';
import { simulatePolymer } from './physics/polymerPhysics';
import { PolymerViewport3D } from './components/PolymerViewport3D';
import { LiveCharts } from './components/LiveCharts';
import { AshbyMap } from './components/AshbyMap';
import {
  Thermometer,
  MoveHorizontal,
  Play,
  Pause,
  RotateCcw,
  Wrench,
  BookOpen,
  Languages,
  Atom,
  Box,
  Sparkles,
  Info,
  Flame,
} from 'lucide-react';

export function App() {
  const [lang, setLang] = useState<Language>('zh');
  const [polymerId, setPolymerId] = useState<PolymerId>('pla');
  const [tempC, setTempC] = useState<number>(25);
  const [strainPct, setStrainPct] = useState<number>(3.0);
  const [autoPulling, setAutoPulling] = useState<boolean>(false);
  const [showShell, setShowShell] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(true);
  const [activeTab, setActiveTab] = useState<'lab' | 'troubleshoot' | 'ashby'>('lab');

  const polymer = POLYMERS[polymerId];
  const snapshot = useMemo(() => simulatePolymer(polymer, tempC, strainPct), [polymer, tempC, strainPct]);

  // Smooth auto-pull tensile test animation
  useEffect(() => {
    if (!autoPulling) return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setStrainPct((prev) => {
        const speed = snapshot.fractureStrainPct < 20 ? 12 : 28;
        const next = prev + speed * dt;
        const stopAt = Math.min(148, snapshot.fractureStrainPct + 14);
        if (next >= stopAt) {
          setAutoPulling(false);
          return stopAt;
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [autoPulling, snapshot.fractureStrainPct]);

  const handleSelectPolymer = (id: PolymerId) => {
    setPolymerId(id);
    setAutoPulling(false);
    setTempC(25);
    setStrainPct(id === 'tpu' || id === 'hdpe' ? 45 : 3);
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-slate-950/90 backdrop-blur border-b border-slate-800 px-4 sm:px-6 py-3">
        <div className="max-w-[1520px] mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-cyan-500/20">
              <Atom className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base sm:text-lg font-bold tracking-tight text-white">
                  {lang === 'zh' ? '高分子 3D 互动实验室' : 'Polymer3DLab'}
                </h1>
                <span className="hidden md:inline-flex items-center gap-1 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  <Sparkles className="w-3 h-3" />
                  {lang === 'zh' ? '60fps 浏览器本地 3D 物理' : '60fps In-Browser 3D Physics'}
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {lang === 'zh'
                  ? '拉扯分子链、跨过 Tg 变软、微观看懂材料力学与 3D 打印翘边'
                  : 'Pull polymer chains, cross Tg, and visualize FDM 3D-printing physics live'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-xl bg-slate-900 border border-slate-800 p-1 text-xs">
              <button
                onClick={() => setActiveTab('lab')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'lab' ? 'bg-cyan-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                {lang === 'zh' ? '材料科普与打印参数' : 'Polymer Guide'}
              </button>
              <button
                onClick={() => setActiveTab('troubleshoot')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'troubleshoot' ? 'bg-amber-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Wrench className="w-3.5 h-3.5" />
                {lang === 'zh' ? '3D 打印翻车排障' : '3D Print Debug'}
              </button>
              <button
                onClick={() => setActiveTab('ashby')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-colors cursor-pointer ${
                  activeTab === 'ashby' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Flame className="w-3.5 h-3.5" />
                {lang === 'zh' ? '选材对比图' : 'Ashby Map'}
              </button>
            </div>

            <button
              onClick={() => setLang((l) => (l === 'zh' ? 'en' : 'zh'))}
              className="inline-flex items-center gap-1 px-2.5 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
            >
              <Languages className="w-4 h-4" />
              {lang === 'zh' ? 'EN' : '中文'}
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 max-w-[1520px] w-full mx-auto px-4 sm:px-6 py-4 space-y-4">
        {/* 8-Polymer Quick Switcher Bar */}
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-400 mr-1">
            {lang === 'zh' ? '换一种塑料/耗材试试：' : 'Switch Polymer:'}
          </span>
          {POLYMER_LIST.map((p) => {
            const active = p.id === polymerId;
            return (
              <button
                key={p.id}
                onClick={() => handleSelectPolymer(p.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all cursor-pointer ${
                  active
                    ? 'bg-white text-slate-950 border-white shadow-md'
                    : 'bg-slate-900 text-slate-300 border-slate-800 hover:border-slate-600'
                }`}
              >
                <span className="w-2 h-2 rounded-full" style={{ backgroundColor: p.chainColorHex }} />
                {lang === 'zh' ? p.nameZh : p.shortName}
              </button>
            );
          })}
        </div>

        {/* Top Row: 3D Lab + Interactive Controls */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Left 8 cols: 3D Viewport + Live Synced Charts */}
          <div className="lg:col-span-8 space-y-3">
            <PolymerViewport3D
              polymer={polymer}
              tempC={tempC}
              strainPct={strainPct}
              snapshot={snapshot}
              showSpecimenShell={showShell}
              autoRotate={autoRotate}
              lang={lang}
            />
            <LiveCharts
              polymer={polymer}
              tempC={tempC}
              strainPct={strainPct}
              snapshot={snapshot}
              lang={lang}
            />
          </div>

          {/* Right 4 cols: Hands-on Controls + Material Info Card */}
          <div className="lg:col-span-4 space-y-3">
            {/* Control Deck */}
            <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-4">
              {/* Temperature Slider */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-300">
                    <Thermometer className="w-4 h-4" />
                    {lang === 'zh' ? '调温度（试试拖过 Tg！）' : 'Temperature (Cross Tg!)'}
                  </label>
                  <span className="font-mono text-base font-bold text-white bg-slate-800 px-2.5 py-0.5 rounded-lg">
                    {tempC} °C
                  </span>
                </div>
                <input
                  type="range"
                  min={-130}
                  max={280}
                  step={1}
                  value={tempC}
                  onChange={(e) => setTempC(Number(e.target.value))}
                  className="w-full accent-amber-400 cursor-pointer"
                />
                {/* Quick temperature jump buttons */}
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <button
                    onClick={() => setTempC(25)}
                    className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300 cursor-pointer"
                  >
                    {lang === 'zh' ? '室温 25°C' : 'Room 25°C'}
                  </button>
                  <button
                    onClick={() => setTempC(polymer.tgC)}
                    className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/30 cursor-pointer"
                  >
                    {lang === 'zh' ? `刚好 Tg (${polymer.tgC}°C)` : `At Tg (${polymer.tgC}°C)`}
                  </button>
                  <button
                    onClick={() => setTempC(polymer.tgC + 25)}
                    className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-200 border border-emerald-500/30 cursor-pointer"
                  >
                    {lang === 'zh' ? `变软高弹 (${polymer.tgC + 25}°C)` : `Rubbery (${polymer.tgC + 25}°C)`}
                  </button>
                  <button
                    onClick={() => setTempC((polymer.tmC ?? polymer.tfC) + 15)}
                    className="px-2 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-500/30 cursor-pointer"
                  >
                    {lang === 'zh' ? `熔融打印 (${(polymer.tmC ?? polymer.tfC) + 15}°C)` : `Molten (${(polymer.tmC ?? polymer.tfC) + 15}°C)`}
                  </button>
                </div>
              </div>

              {/* Tensile Strain Slider */}
              <div className="space-y-2 pt-3 border-t border-slate-800">
                <div className="flex items-center justify-between">
                  <label className="inline-flex items-center gap-1.5 text-sm font-bold text-cyan-300">
                    <MoveHorizontal className="w-4 h-4" />
                    {lang === 'zh' ? '用力拉它！（拉伸应变）' : 'Pull Specimen (Strain)'}
                  </label>
                  <span className="font-mono text-base font-bold text-white bg-slate-800 px-2.5 py-0.5 rounded-lg">
                    {strainPct.toFixed(1)} %
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={150}
                  step={0.5}
                  value={strainPct}
                  onChange={(e) => {
                    setAutoPulling(false);
                    setStrainPct(Number(e.target.value));
                  }}
                  className="w-full accent-cyan-400 cursor-pointer"
                />

                {/* Auto Pull & Reset Buttons */}
                <div className="flex items-center gap-2 pt-1">
                  <button
                    onClick={() => {
                      if (!autoPulling && strainPct >= snapshot.fractureStrainPct) setStrainPct(0);
                      setAutoPulling((v) => !v);
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                  >
                    {autoPulling ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                    {autoPulling
                      ? lang === 'zh'
                        ? '暂停拉伸'
                        : 'Pause Pull'
                      : lang === 'zh'
                        ? '一键自动拉断实验'
                        : 'Auto Tensile Test'}
                  </button>
                  <button
                    onClick={() => {
                      setAutoPulling(false);
                      setStrainPct(0);
                    }}
                    className="inline-flex items-center gap-1 py-2 px-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {lang === 'zh' ? '松手复原' : 'Reset'}
                  </button>
                </div>
              </div>

              {/* 3D View Toggles */}
              <div className="flex items-center justify-between pt-3 border-t border-slate-800 text-xs text-slate-300">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={showShell}
                    onChange={(e) => setShowShell(e.target.checked)}
                    className="accent-cyan-500"
                  />
                  <Box className="w-3.5 h-3.5 text-cyan-400" />
                  {lang === 'zh' ? '显示透明样条外壳' : 'Translucent Shell'}
                </label>
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={autoRotate}
                    onChange={(e) => setAutoRotate(e.target.checked)}
                    className="accent-cyan-500"
                  />
                  {lang === 'zh' ? '自动缓慢旋转视角' : 'Auto Orbit'}
                </label>
              </div>
            </div>

            {/* Live Key Telemetry & Material Micro-Card */}
            <div className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-white">
                    {lang === 'zh' ? polymer.nameZh : polymer.nameEn}
                  </h2>
                  <p className="text-xs text-slate-400">
                    {lang === 'zh' ? polymer.everydayZh : polymer.everydayEn}
                  </p>
                </div>
                <span className="text-xs font-mono font-bold px-2.5 py-1 rounded-lg bg-slate-800 text-cyan-300 border border-slate-700">
                  Tg {polymer.tgC}°C
                </span>
              </div>

              {/* 4 Compact Metric Pills */}
              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                  <div className="text-[11px] text-slate-400">{lang === 'zh' ? '当前刚度模量 E' : 'Current Modulus E'}</div>
                  <div className="text-sm font-bold text-emerald-300 font-mono mt-0.5">
                    {snapshot.modulusMPa >= 1000
                      ? `${(snapshot.modulusMPa / 1000).toFixed(2)} GPa`
                      : `${snapshot.modulusMPa.toFixed(1)} MPa`}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                  <div className="text-[11px] text-slate-400">{lang === 'zh' ? '当前温度断裂应变' : 'Fracture Strain @ T'}</div>
                  <div className="text-sm font-bold text-cyan-300 font-mono mt-0.5">
                    {snapshot.state === 'molten' ? (lang === 'zh' ? '熔融拉丝' : 'Viscous Melt') : `${snapshot.fractureStrainPct.toFixed(1)} %`}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                  <div className="text-[11px] text-slate-400">{lang === 'zh' ? '熔点 Tm / 流动温度' : 'Tm / Flow Temp'}</div>
                  <div className="text-sm font-bold text-rose-300 font-mono mt-0.5">
                    {polymer.tmC !== null ? `${polymer.tmC} °C` : `无定形 (~${polymer.tfC}°C)`}
                  </div>
                </div>
                <div className="rounded-xl bg-slate-950/80 border border-slate-800 p-2.5">
                  <div className="text-[11px] text-slate-400">{lang === 'zh' ? '参考结晶度' : 'Crystallinity'}</div>
                  <div className="text-sm font-bold text-indigo-300 font-mono mt-0.5">
                    {Math.round(polymer.crystallinity * 100)} %
                  </div>
                </div>
              </div>

              <div className="rounded-xl bg-cyan-950/30 border border-cyan-800/40 p-3 text-xs leading-relaxed text-cyan-100">
                <strong className="text-cyan-300">{lang === 'zh' ? '大白话微观原理：' : 'Molecular Mechanism: '}</strong>
                {lang === 'zh' ? polymer.microExplainZh : polymer.microExplainEn}
              </div>

              {polymer.fdmPrint && (
                <div className="rounded-xl bg-amber-950/25 border border-amber-700/40 p-3 text-xs space-y-1.5">
                  <div className="flex items-center justify-between font-bold text-amber-300">
                    <span>🖨️ {lang === 'zh' ? '3D 打印实战速查' : 'FDM 3D Printing Guide'}</span>
                    <span className="font-mono text-[11px]">
                      {polymer.fdmPrint.nozzleC} / {lang === 'zh' ? '热床' : 'Bed'} {polymer.fdmPrint.bedC}
                    </span>
                  </div>
                  <p className="text-amber-100/90 leading-relaxed">
                    {lang === 'zh' ? polymer.fdmPrint.tipZh : polymer.fdmPrint.tipEn}
                  </p>
                </div>
              )}

              <div className="text-[10.5px] text-slate-500 flex items-start gap-1.5 pt-1">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
                <span>
                  {lang === 'zh'
                    ? `物性出处：${polymer.sourceRef}。3D 分子链为教学级粗粒化唯象物理模型，帮助建立直觉，非全原子分子动力学（MD）。`
                    : `Reference: ${polymer.sourceRef}. Educational coarse-grained phenomenological visualization (not full-atomistic MD).`}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Interactive Tabs: 3D Print Troubleshooting OR Ashby Property Map */}
        {activeTab === 'troubleshoot' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
            {TROUBLESHOOT_CASES.map((tc) => (
              <div
                key={tc.id}
                className="rounded-2xl bg-slate-900/90 border border-slate-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm font-bold text-amber-300">
                      {lang === 'zh' ? tc.titleZh : tc.titleEn}
                    </h3>
                    <button
                      onClick={() => {
                        setPolymerId(tc.presetPolymer);
                        setTempC(tc.presetTempC);
                        setStrainPct(tc.presetStrainPct);
                        setAutoPulling(false);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="shrink-0 px-2.5 py-1 rounded-lg bg-cyan-600 hover:bg-cyan-500 text-white text-[11px] font-bold cursor-pointer"
                    >
                      {lang === 'zh' ? '切到 3D 看微观' : 'Load in 3D'}
                    </button>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    <strong className="text-slate-100">{lang === 'zh' ? '微观真相：' : 'Why: '}</strong>
                    {lang === 'zh' ? tc.microCauseZh : tc.microCauseEn}
                  </p>
                  <ul className="space-y-1 text-xs text-emerald-200/90 list-disc pl-4">
                    {(lang === 'zh' ? tc.fixStepsZh : tc.fixStepsEn).map((st, idx) => (
                      <li key={idx}>{st}</li>
                    ))}
                  </ul>
                </div>
              </div>
            ))}
          </div>
        )}

        {activeTab === 'ashby' && (
          <AshbyMap activeId={polymerId} onSelect={handleSelectPolymer} lang={lang} />
        )}
      </div>
    </div>
  );
}

export default App;
