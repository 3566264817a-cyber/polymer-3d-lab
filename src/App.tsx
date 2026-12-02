import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CameraPreset,
  ComparePreset,
  FdmParams,
  FdmTelemetry,
  LabChallenge,
  LabMode,
  Language,
  PolymerId,
  VerletTelemetry,
  ViewportExportHandle,
} from './types';
import { POLYMERS, POLYMER_LIST, TROUBLESHOOT_CASES } from './data/polymers';
import { COMPARE_PRESETS, LAB_CHALLENGES } from './data/challenges';
import {
  evaluateChallengeProgress,
  simulateComparePair,
  simulatePolymer,
} from './physics/polymerPhysics';
import { getDefaultFdmParams } from './physics/fdmThermalEngine';
import { TensileLab3D } from './components/three/TensileLab3D';
import { FdmPrinterLab3D } from './components/three/FdmPrinterLab3D';
import { CompareDualLab3D } from './components/three/CompareDualLab3D';
import { LiveCharts } from './components/charts/LiveCharts';
import { FdmTelemetryCharts } from './components/charts/FdmTelemetryCharts';
import { AshbyMap } from './components/charts/AshbyMap';
import { StudioHeader } from './components/ui/StudioHeader';
import { ChallengeDeck } from './components/ui/ChallengeDeck';
import { TensileControlPanel } from './components/ui/TensileControlPanel';
import { FdmControlPanel } from './components/ui/FdmControlPanel';
import { CompareControlPanel } from './components/ui/CompareControlPanel';
import {
  decodeStateFromHash,
  encodeStateToHash,
  ShareableLabState,
} from './components/ui/urlState';
import { describePolymerStateAtTemp } from './components/ui/polymerNarrative';

const DEFAULT_FDM_DEMO: FdmParams = {
  polymerId: 'abs',
  nozzleTempC: 248,
  bedTempC: 48,
  chamberTempC: 24,
  fanSpeedPct: 80,
  printSpeedMmS: 105,
  brimEnabled: false,
  paused: false,
};

const DEFAULT_STATE: ShareableLabState = {
  labMode: 'tensile',
  lang: 'zh',
  polymerId: 'pla',
  tempC: 25,
  strainPct: 4.0,
  fdmParams: DEFAULT_FDM_DEMO,
  compareLeftPolymer: COMPARE_PRESETS[0].left.polymerId,
  compareLeftTempC: COMPARE_PRESETS[0].left.tempC,
  compareRightPolymer: COMPARE_PRESETS[0].right.polymerId,
  compareRightTempC: COMPARE_PRESETS[0].right.tempC,
  compareStrainPct: 12,
};

function triggerBlobDownload(blobOrUrl: Blob | string, filename: string) {
  const isBlob = typeof blobOrUrl !== 'string';
  const url = isBlob ? URL.createObjectURL(blobOrUrl) : blobOrUrl;
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  if (isBlob) {
    window.setTimeout(() => URL.revokeObjectURL(url), 4000);
  }
}

export function App() {
  const initial = useMemo(
    () =>
      typeof window !== 'undefined'
        ? decodeStateFromHash(window.location.hash, DEFAULT_STATE)
        : DEFAULT_STATE,
    []
  );

  const [lang, setLang] = useState<Language>(initial.lang);
  const [labMode, setLabMode] = useState<LabMode>(initial.labMode);

  // Lab 1: Tensile state
  const [polymerId, setPolymerId] = useState<PolymerId>(initial.polymerId);
  const [tempC, setTempC] = useState<number>(initial.tempC);
  const [strainPct, setStrainPct] = useState<number>(initial.strainPct);
  const [autoPulling, setAutoPulling] = useState<boolean>(false);
  const [showShell, setShowShell] = useState<boolean>(true);
  const [autoRotate, setAutoRotate] = useState<boolean>(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('overview');
  const [tensileResetSignal, setTensileResetSignal] = useState<number>(0);
  const [verletTelemetry, setVerletTelemetry] = useState<VerletTelemetry | null>(null);

  // Lab 2: FDM 3D Printer state
  const [fdmParams, setFdmParams] = useState<FdmParams>(initial.fdmParams);
  const [fdmPaused, setFdmPaused] = useState<boolean>(false);
  const [fdmResetSignal, setFdmResetSignal] = useState<number>(0);
  const [fdmTelemetry, setFdmTelemetry] = useState<FdmTelemetry | null>(null);

  // Lab 3: Dual Compare state
  const [compareLeftPolymerId, setCompareLeftPolymerId] = useState<PolymerId>(
    initial.compareLeftPolymer
  );
  const [compareLeftTempC, setCompareLeftTempC] = useState<number>(initial.compareLeftTempC);
  const [compareRightPolymerId, setCompareRightPolymerId] = useState<PolymerId>(
    initial.compareRightPolymer
  );
  const [compareRightTempC, setCompareRightTempC] = useState<number>(initial.compareRightTempC);
  const [compareStrainPct, setCompareStrainPct] = useState<number>(initial.compareStrainPct);
  const [compareAutoPulling, setCompareAutoPulling] = useState<boolean>(false);
  const [compareResetSignal, setCompareResetSignal] = useState<number>(0);
  const [activeComparePresetId, setActiveComparePresetId] = useState<string | null>(() => {
    const match = COMPARE_PRESETS.find(
      (p) =>
        p.left.polymerId === initial.compareLeftPolymer &&
        p.left.tempC === initial.compareLeftTempC &&
        p.right.polymerId === initial.compareRightPolymer &&
        p.right.tempC === initial.compareRightTempC
    );
    return match?.id ?? null;
  });
  const [compareTelemetry, setCompareTelemetry] = useState<{
    left: VerletTelemetry;
    right: VerletTelemetry;
  } | null>(null);

  // Challenges & Toolbar state
  const [challengeOpen, setChallengeOpen] = useState<boolean>(false);
  const [activeChallengeId, setActiveChallengeId] = useState<string>(LAB_CHALLENGES[0].id);
  const [completedChallengeIds, setCompletedChallengeIds] = useState<string[]>([]);
  const [justUnlockedId, setJustUnlockedId] = useState<string | null>(null);

  const [shareCopied, setShareCopied] = useState<boolean>(false);
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [recordCountdownSec, setRecordCountdownSec] = useState<number>(5.0);

  const viewportRef = useRef<ViewportExportHandle | null>(null);

  useEffect(() => {
    document.title =
      lang === 'zh'
        ? '高分子 3D 互动实验室 · Polymer3DLab'
        : 'Polymer3DLab · Interactive 3D Polymer & FDM Studio';
  }, [lang]);

  // Listen for manual URL hash edits / back-forward navigation
  useEffect(() => {
    const onHashChange = () => {
      const next = decodeStateFromHash(window.location.hash, DEFAULT_STATE);
      setLang(next.lang);
      setLabMode(next.labMode);
      setPolymerId(next.polymerId);
      setTempC(next.tempC);
      setStrainPct(next.strainPct);
      setFdmParams(next.fdmParams);
      setCompareLeftPolymerId(next.compareLeftPolymer);
      setCompareLeftTempC(next.compareLeftTempC);
      setCompareRightPolymerId(next.compareRightPolymer);
      setCompareRightTempC(next.compareRightTempC);
      setCompareStrainPct(next.compareStrainPct);
      const match = COMPARE_PRESETS.find(
        (p) =>
          p.left.polymerId === next.compareLeftPolymer &&
          p.left.tempC === next.compareLeftTempC &&
          p.right.polymerId === next.compareRightPolymer &&
          p.right.tempC === next.compareRightTempC
      );
      setActiveComparePresetId(match?.id ?? null);
      setTensileResetSignal((n) => n + 1);
      setFdmResetSignal((n) => n + 1);
      setCompareResetSignal((n) => n + 1);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const polymer = POLYMERS[polymerId];
  const fdmPolymer = POLYMERS[fdmParams.polymerId];
  const compareLeftPolymer = POLYMERS[compareLeftPolymerId];
  const compareRightPolymer = POLYMERS[compareRightPolymerId];

  const snapshot = useMemo(
    () => simulatePolymer(polymer, tempC, strainPct),
    [polymer, tempC, strainPct]
  );

  const compareSnapshots = useMemo(
    () =>
      simulateComparePair(
        compareLeftPolymer,
        compareLeftTempC,
        compareRightPolymer,
        compareRightTempC,
        compareStrainPct
      ),
    [
      compareLeftPolymer,
      compareLeftTempC,
      compareRightPolymer,
      compareRightTempC,
      compareStrainPct,
    ]
  );

  // Smooth auto-pull animation for Lab 1
  useEffect(() => {
    if (!autoPulling || labMode !== 'tensile') return;
    let raf = 0;
    let last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setStrainPct((prev) => {
        const speed = snapshot.fractureStrainPct < 20 ? 12 : 26;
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
  }, [autoPulling, labMode, snapshot.fractureStrainPct]);

  // Smooth auto-pull animation for Lab 3 (Compare Dual)
  useEffect(() => {
    if (!compareAutoPulling || labMode !== 'compare') return;
    let raf = 0;
    let last = performance.now();
    const maxTarget = Math.min(
      145,
      Math.max(
        compareSnapshots.left.fractureStrainPct,
        compareSnapshots.right.fractureStrainPct
      ) + 12
    );
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      setCompareStrainPct((prev) => {
        const next = prev + 22 * dt;
        if (next >= maxTarget) {
          setCompareAutoPulling(false);
          return maxTarget;
        }
        return next;
      });
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [
    compareAutoPulling,
    labMode,
    compareSnapshots.left.fractureStrainPct,
    compareSnapshots.right.fractureStrainPct,
  ]);

  // Real-time challenge progress evaluation
  const activeChallengeProgress = useMemo(() => {
    return evaluateChallengeProgress(activeChallengeId, {
      labMode,
      polymerId: labMode === 'fdm' ? fdmParams.polymerId : polymerId,
      tempC,
      strainPct,
      tensileSnapshot: snapshot,
      verletTelemetry,
      fdmParams,
      fdmTelemetry,
    });
  }, [
    activeChallengeId,
    labMode,
    polymerId,
    tempC,
    strainPct,
    snapshot,
    verletTelemetry,
    fdmParams,
    fdmTelemetry,
  ]);

  useEffect(() => {
    if (!activeChallengeProgress.completed) return;
    if (completedChallengeIds.includes(activeChallengeId)) return;
    setCompletedChallengeIds((prev) =>
      prev.includes(activeChallengeId) ? prev : [...prev, activeChallengeId]
    );
    setJustUnlockedId(activeChallengeId);
    const timer = window.setTimeout(() => setJustUnlockedId(null), 3200);
    return () => window.clearTimeout(timer);
  }, [activeChallengeProgress.completed, activeChallengeId, completedChallengeIds]);

  // Handlers
  const handleSelectPolymer = useCallback(
    (id: PolymerId) => {
      if (labMode === 'fdm') {
        const defaults = getDefaultFdmParams(id);
        setFdmParams(defaults);
        setFdmPaused(false);
        setFdmResetSignal((n) => n + 1);
      } else {
        setPolymerId(id);
        setAutoPulling(false);
        setTempC(25);
        setStrainPct(id === 'tpu' || id === 'hdpe' ? 35 : 4);
        setTensileResetSignal((n) => n + 1);
      }
    },
    [labMode]
  );

  const handleLoadChallenge = useCallback((ch: LabChallenge) => {
    setActiveChallengeId(ch.id);
    setChallengeOpen(true);
    setLabMode(ch.labMode);
    setAutoPulling(false);
    setPolymerId(ch.initialState.polymerId);
    setTempC(ch.initialState.tempC);
    setStrainPct(ch.initialState.strainPct);
    setTensileResetSignal((n) => n + 1);

    if (ch.labMode === 'fdm') {
      const base = getDefaultFdmParams(ch.initialState.polymerId);
      setFdmParams({
        ...base,
        ...ch.initialState.fdmParams,
        polymerId: ch.initialState.polymerId,
      });
      setFdmPaused(false);
      setFdmResetSignal((n) => n + 1);
    }
  }, []);

  const handleSelectComparePreset = useCallback((preset: ComparePreset) => {
    setActiveComparePresetId(preset.id);
    setCompareAutoPulling(false);
    setCompareLeftPolymerId(preset.left.polymerId);
    setCompareLeftTempC(preset.left.tempC);
    setCompareRightPolymerId(preset.right.polymerId);
    setCompareRightTempC(preset.right.tempC);
    setCompareStrainPct(12);
    setCompareResetSignal((n) => n + 1);
  }, []);

  const handleExportPng = useCallback(() => {
    const dataUrl = viewportRef.current?.capturePng();
    if (!dataUrl) return;
    triggerBlobDownload(dataUrl, `polymer3dlab-${labMode}-${polymerId}.png`);
  }, [labMode, polymerId]);

  const handleRecordWebm = useCallback(async () => {
    if (isRecording || !viewportRef.current) return;
    setIsRecording(true);
    setRecordCountdownSec(5.0);
    const start = performance.now();
    const interval = window.setInterval(() => {
      const left = Math.max(0, 5.0 - (performance.now() - start) / 1000);
      setRecordCountdownSec(left);
    }, 100);
    try {
      const blob = await viewportRef.current.recordWebm(5000);
      if (blob) {
        triggerBlobDownload(blob, `polymer3dlab-${labMode}-demo.webm`);
      }
    } finally {
      window.clearInterval(interval);
      setIsRecording(false);
      setRecordCountdownSec(5.0);
    }
  }, [isRecording, labMode]);

  const handleCopyShareLink = useCallback(() => {
    const hash = encodeStateToHash({
      labMode,
      lang,
      polymerId,
      tempC,
      strainPct,
      fdmParams,
      compareLeftPolymer: compareLeftPolymerId,
      compareLeftTempC,
      compareRightPolymer: compareRightPolymerId,
      compareRightTempC,
      compareStrainPct,
    });
    window.history.replaceState(null, '', hash);
    const url = window.location.href;
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(url).catch(() => {});
    }
    setShareCopied(true);
    window.setTimeout(() => setShareCopied(false), 2200);
  }, [
    labMode,
    lang,
    polymerId,
    tempC,
    strainPct,
    fdmParams,
    compareLeftPolymerId,
    compareLeftTempC,
    compareRightPolymerId,
    compareRightTempC,
    compareStrainPct,
  ]);

  const activeComparePreset =
    COMPARE_PRESETS.find((p) => p.id === activeComparePresetId) ?? null;

  const leftCompareLabel =
    activeComparePreset &&
    activeComparePreset.left.polymerId === compareLeftPolymerId &&
    activeComparePreset.left.tempC === compareLeftTempC
      ? lang === 'zh'
        ? activeComparePreset.left.labelZh
        : activeComparePreset.left.labelEn
      : lang === 'zh'
        ? `左：${compareLeftPolymer.shortName}`
        : `Left: ${compareLeftPolymer.shortName}`;

  const rightCompareLabel =
    activeComparePreset &&
    activeComparePreset.right.polymerId === compareRightPolymerId &&
    activeComparePreset.right.tempC === compareRightTempC
      ? lang === 'zh'
        ? activeComparePreset.right.labelZh
        : activeComparePreset.right.labelEn
      : lang === 'zh'
        ? `右：${compareRightPolymer.shortName}`
        : `Right: ${compareRightPolymer.shortName}`;

  const activeSwitcherPolymerId =
    labMode === 'fdm' ? fdmParams.polymerId : polymerId;

  return (
    <div className="min-h-screen bg-[#050811] text-slate-100 flex flex-col">
      <StudioHeader
        labMode={labMode}
        onSelectLab={(mode) => {
          setAutoPulling(false);
          setCompareAutoPulling(false);
          setLabMode(mode);
          if (mode === 'fdm') {
            setActiveChallengeId('tame-abs-warp');
          } else if (mode === 'tensile' && activeChallengeId === 'tame-abs-warp') {
            setActiveChallengeId('rescue-pla');
          }
        }}
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'zh' ? 'en' : 'zh'))}
        challengeOpen={challengeOpen}
        onToggleChallenge={() => setChallengeOpen((v) => !v)}
        completedChallengeCount={completedChallengeIds.length}
        totalChallengeCount={LAB_CHALLENGES.length}
        onExportPng={handleExportPng}
        onRecordWebm={handleRecordWebm}
        isRecording={isRecording}
        recordCountdownSec={recordCountdownSec}
        exportDisabled={labMode === 'ashby'}
        onCopyShareLink={handleCopyShareLink}
        shareCopied={shareCopied}
      />

      <main className="flex-1 max-w-[1640px] w-full mx-auto px-3 sm:px-5 py-2.5 space-y-2.5">
        {/* 8-Polymer Quick Switcher Strip (Tensile & FDM modes) */}
        {(labMode === 'tensile' || labMode === 'fdm') && (
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 custom-scrollbar">
            <span className="text-[11px] font-semibold text-slate-400 shrink-0 mr-1">
              {lang === 'zh' ? '切换塑料品种：' : 'Polymer:'}
            </span>
            {POLYMER_LIST.map((p) => {
              const active = p.id === activeSwitcherPolymerId;
              const notForPrint = labMode === 'fdm' && p.fdmPrint === null;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => handleSelectPolymer(p.id)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11.5px] font-semibold border transition-all cursor-pointer shrink-0 whitespace-nowrap ${
                    active
                      ? 'bg-cyan-500/25 text-white border-cyan-400 shadow-[0_0_16px_rgba(34,211,238,0.28)]'
                      : 'bg-slate-900/90 text-slate-300 border-white/[0.08] hover:border-white/25 hover:text-white'
                  }`}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{ backgroundColor: p.chainColorHex }}
                  />
                  <span>{lang === 'zh' ? p.nameZh : p.shortName}</span>
                  <span
                    className={`font-mono text-[10px] ${
                      active ? 'text-cyan-200 font-semibold' : 'text-slate-500'
                    }`}
                  >
                    Tg {p.tgC}°
                  </span>
                  {notForPrint && (
                    <span
                      className={`text-[9.5px] px-1 rounded ${
                        active
                          ? 'bg-amber-500/30 text-amber-200 border border-amber-400/40'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {lang === 'zh' ? '极易翘' : 'Non-FDM'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}

        {/* Lab 4: Interactive Ashby Picker */}
        {labMode === 'ashby' ? (
          <div className="space-y-4">
            {challengeOpen && (
              <ChallengeDeck
                challenges={LAB_CHALLENGES}
                activeChallengeId={activeChallengeId}
                onSelectChallenge={handleLoadChallenge}
                onRestartChallenge={handleLoadChallenge}
                progress={activeChallengeProgress}
                completedIds={completedChallengeIds}
                justUnlockedId={justUnlockedId}
                onClose={() => setChallengeOpen(false)}
                lang={lang}
              />
            )}
            <AshbyMap
              activeId={polymerId}
              onSelectForLab={(id, targetLab) => {
                setLabMode(targetLab);
                if (targetLab === 'fdm') {
                  setFdmParams(getDefaultFdmParams(id));
                  setFdmResetSignal((n) => n + 1);
                } else {
                  setPolymerId(id);
                  setTempC(25);
                  setStrainPct(id === 'tpu' || id === 'hdpe' ? 35 : 4);
                  setTensileResetSignal((n) => n + 1);
                }
              }}
              lang={lang}
            />
          </div>
        ) : (
          /* Labs 1, 2, 3: Hero 3D Studio Layout */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
            {/* Left 8 cols: Dominant 3D Viewport + Live Telemetry Charts */}
            <div className="lg:col-span-8 space-y-2.5 min-w-0">
              <div className="h-[520px] rounded-2xl overflow-hidden border border-white/[0.08] bg-[#04070f] shadow-2xl">
                {labMode === 'tensile' && (
                  <TensileLab3D
                    ref={viewportRef}
                    polymer={polymer}
                    tempC={tempC}
                    strainPct={strainPct}
                    snapshot={snapshot}
                    showSpecimenShell={showShell}
                    autoRotate={autoRotate}
                    cameraPreset={cameraPreset}
                    onCameraPresetChange={setCameraPreset}
                    resetSignal={tensileResetSignal}
                    lang={lang}
                    onTelemetry={setVerletTelemetry}
                    className="h-[520px]"
                  />
                )}

                {labMode === 'fdm' && (
                  <FdmPrinterLab3D
                    ref={viewportRef}
                    polymer={fdmPolymer}
                    params={{ ...fdmParams, paused: fdmPaused }}
                    resetSignal={fdmResetSignal}
                    autoRotate={false}
                    lang={lang}
                    onTelemetry={setFdmTelemetry}
                    className="h-[520px]"
                  />
                )}

                {labMode === 'compare' && (
                  <CompareDualLab3D
                    ref={viewportRef}
                    leftPolymer={compareLeftPolymer}
                    leftTempC={compareLeftTempC}
                    leftLabel={leftCompareLabel}
                    rightPolymer={compareRightPolymer}
                    rightTempC={compareRightTempC}
                    rightLabel={rightCompareLabel}
                    strainPct={compareStrainPct}
                    autoRotate={autoRotate}
                    resetSignal={compareResetSignal}
                    lang={lang}
                    onTelemetry={setCompareTelemetry}
                    className="h-[520px]"
                  />
                )}
              </div>

              {/* Lab-Specific Live Scientific Charts */}
              {labMode === 'tensile' && (
                <LiveCharts
                  polymer={polymer}
                  tempC={tempC}
                  strainPct={strainPct}
                  snapshot={snapshot}
                  verletTelemetry={verletTelemetry}
                  lang={lang}
                />
              )}

              {labMode === 'fdm' &&
                (fdmTelemetry ? (
                  <FdmTelemetryCharts
                    polymer={fdmPolymer}
                    params={fdmParams}
                    telemetry={fdmTelemetry}
                    lang={lang}
                  />
                ) : (
                  <div className="h-[224px] rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] animate-pulse" />
                ))}

              {labMode === 'compare' && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-2xl bg-[#0a0f1d]/95 border border-sky-500/25 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-sky-300">{leftCompareLabel}</span>
                      <span className="font-mono text-slate-300">
                        E ={' '}
                        {compareSnapshots.left.modulusMPa >= 1000
                          ? `${(compareSnapshots.left.modulusMPa / 1000).toFixed(2)} GPa`
                          : `${compareSnapshots.left.modulusMPa.toFixed(1)} MPa`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        {lang === 'zh'
                          ? `断裂极限：${compareSnapshots.left.fractureStrainPct.toFixed(0)}%`
                          : `Fracture Limit: ${compareSnapshots.left.fractureStrainPct.toFixed(0)}%`}
                      </span>
                      <span className="font-mono text-rose-300">
                        {lang === 'zh' ? '断键' : 'Broken'}:{' '}
                        {compareTelemetry?.left.brokenBondCount ?? 0}/
                        {compareTelemetry?.left.totalBondCount ?? 700}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-slate-300 leading-relaxed pt-1">
                      {describePolymerStateAtTemp(
                        compareLeftPolymer,
                        compareSnapshots.left,
                        compareLeftTempC,
                        lang
                      )}
                    </p>
                  </div>

                  <div className="rounded-2xl bg-[#0a0f1d]/95 border border-emerald-500/25 p-3.5 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-emerald-300">{rightCompareLabel}</span>
                      <span className="font-mono text-slate-300">
                        E ={' '}
                        {compareSnapshots.right.modulusMPa >= 1000
                          ? `${(compareSnapshots.right.modulusMPa / 1000).toFixed(2)} GPa`
                          : `${compareSnapshots.right.modulusMPa.toFixed(1)} MPa`}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-400">
                      <span>
                        {lang === 'zh'
                          ? `断裂极限：${compareSnapshots.right.fractureStrainPct.toFixed(0)}%`
                          : `Fracture Limit: ${compareSnapshots.right.fractureStrainPct.toFixed(0)}%`}
                      </span>
                      <span className="font-mono text-rose-300">
                        {lang === 'zh' ? '断键' : 'Broken'}:{' '}
                        {compareTelemetry?.right.brokenBondCount ?? 0}/
                        {compareTelemetry?.right.totalBondCount ?? 700}
                      </span>
                    </div>
                    <p className="text-[11.5px] text-slate-300 leading-relaxed pt-1">
                      {describePolymerStateAtTemp(
                        compareRightPolymer,
                        compareSnapshots.right,
                        compareRightTempC,
                        lang
                      )}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Right 4 cols: Optional Challenge Card + Studio Control Deck */}
            <aside className="lg:col-span-4 space-y-3 min-w-0">
              {challengeOpen && (
                <ChallengeDeck
                  challenges={LAB_CHALLENGES}
                  activeChallengeId={activeChallengeId}
                  onSelectChallenge={handleLoadChallenge}
                  onRestartChallenge={handleLoadChallenge}
                  progress={activeChallengeProgress}
                  completedIds={completedChallengeIds}
                  justUnlockedId={justUnlockedId}
                  onClose={() => setChallengeOpen(false)}
                  lang={lang}
                />
              )}

              {labMode === 'tensile' && (
                <TensileControlPanel
                  polymer={polymer}
                  tempC={tempC}
                  onChangeTemp={setTempC}
                  strainPct={strainPct}
                  onChangeStrain={(s) => {
                    setAutoPulling(false);
                    setStrainPct(s);
                  }}
                  autoPulling={autoPulling}
                  onToggleAutoPull={() => {
                    if (!autoPulling && strainPct >= snapshot.fractureStrainPct) {
                      setStrainPct(0);
                      setTensileResetSignal((n) => n + 1);
                    }
                    setAutoPulling((v) => !v);
                  }}
                  onResetTensile={() => {
                    setAutoPulling(false);
                    setStrainPct(0);
                    setTensileResetSignal((n) => n + 1);
                  }}
                  showShell={showShell}
                  onToggleShell={setShowShell}
                  autoRotate={autoRotate}
                  onToggleAutoRotate={setAutoRotate}
                  snapshot={snapshot}
                  verletTelemetry={verletTelemetry}
                  lang={lang}
                />
              )}

              {labMode === 'fdm' && (
                <FdmControlPanel
                  polymer={fdmPolymer}
                  params={fdmParams}
                  onChangeParams={(next) => setFdmParams(next)}
                  onSelectPolymer={(id) => {
                    setFdmParams(getDefaultFdmParams(id));
                    setFdmPaused(false);
                    setFdmResetSignal((n) => n + 1);
                  }}
                  onRestartPrint={() => {
                    setFdmPaused(false);
                    setFdmResetSignal((n) => n + 1);
                  }}
                  paused={fdmPaused}
                  onTogglePause={() => setFdmPaused((p) => !p)}
                  telemetry={fdmTelemetry}
                  troubleshootCases={TROUBLESHOOT_CASES}
                  onLoadTroubleshoot={(tc) => {
                    if (tc.recommendedLab === 'fdm' && tc.fdmPreset) {
                      const base = getDefaultFdmParams(tc.presetPolymer);
                      setFdmParams({
                        ...base,
                        ...tc.fdmPreset,
                        polymerId: tc.presetPolymer,
                      });
                      setFdmPaused(false);
                      setFdmResetSignal((n) => n + 1);
                    } else {
                      setLabMode('tensile');
                      setPolymerId(tc.presetPolymer);
                      setTempC(tc.presetTempC);
                      setStrainPct(tc.presetStrainPct);
                      setAutoPulling(false);
                      setTensileResetSignal((n) => n + 1);
                    }
                  }}
                  lang={lang}
                />
              )}

              {labMode === 'compare' && (
                <CompareControlPanel
                  presets={COMPARE_PRESETS}
                  activePresetId={activeComparePresetId}
                  onSelectPreset={handleSelectComparePreset}
                  leftPolymer={compareLeftPolymer}
                  leftTempC={compareLeftTempC}
                  onChangeLeft={(id, t) => {
                    setActiveComparePresetId(null);
                    setCompareLeftPolymerId(id);
                    setCompareLeftTempC(t);
                    if (id !== compareLeftPolymerId) {
                      setCompareResetSignal((n) => n + 1);
                    }
                  }}
                  rightPolymer={compareRightPolymer}
                  rightTempC={compareRightTempC}
                  onChangeRight={(id, t) => {
                    setActiveComparePresetId(null);
                    setCompareRightPolymerId(id);
                    setCompareRightTempC(t);
                    if (id !== compareRightPolymerId) {
                      setCompareResetSignal((n) => n + 1);
                    }
                  }}
                  strainPct={compareStrainPct}
                  onChangeStrain={(s) => {
                    setCompareAutoPulling(false);
                    setCompareStrainPct(s);
                  }}
                  autoPulling={compareAutoPulling}
                  onToggleAutoPull={() => {
                    const maxTarget = Math.max(
                      compareSnapshots.left.fractureStrainPct,
                      compareSnapshots.right.fractureStrainPct
                    );
                    if (!compareAutoPulling && compareStrainPct >= maxTarget) {
                      setCompareStrainPct(0);
                      setCompareResetSignal((n) => n + 1);
                    }
                    setCompareAutoPulling((v) => !v);
                  }}
                  onResetStrain={() => {
                    setCompareAutoPulling(false);
                    setCompareStrainPct(0);
                    setCompareResetSignal((n) => n + 1);
                  }}
                  leftSnapshot={compareSnapshots.left}
                  rightSnapshot={compareSnapshots.right}
                  lang={lang}
                />
              )}
            </aside>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
