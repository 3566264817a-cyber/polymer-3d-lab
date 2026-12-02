import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  CameraPreset,
  Language,
  PhysicalState,
  PolymerSimulationSnapshot,
  PolymerSpec,
  VerletTelemetry,
  ViewportExportHandle,
} from '../../types';
import { VerletPolymerEngine } from '../../physics/verletPolymerEngine';
import {
  CameraRigAnimator,
  createBloomComposer,
  createStudioEnvironment,
  createViewportExporter,
  setupStudioAtmosphere,
} from './studioSceneUtils';
import { PolymerSpecimenSceneRig } from './polymerSpecimenRenderer';

export interface TensileLab3DProps {
  polymer: PolymerSpec;
  tempC: number;
  strainPct: number;
  snapshot: PolymerSimulationSnapshot;
  showSpecimenShell: boolean;
  autoRotate: boolean;
  cameraPreset: CameraPreset;
  onCameraPresetChange?: (preset: CameraPreset) => void;
  resetSignal?: number;
  paused?: boolean;
  lang: Language;
  onTelemetry?: (telemetry: VerletTelemetry) => void;
  className?: string;
}

const CAMERA_PRESETS: Record<
  CameraPreset,
  {
    pos: [number, number, number];
    target: [number, number, number];
    labelZh: string;
    labelEn: string;
  }
> = {
  overview: {
    pos: [0.0, 1.42, 7.25],
    target: [0, -0.15, 0],
    labelZh: '全局机位',
    labelEn: 'Overview',
  },
  macro: {
    pos: [0.18, 0.32, 2.75],
    target: [0, 0.0, 0],
    labelZh: '微距钻链',
    labelEn: 'Macro Chain',
  },
  fracture: {
    pos: [0.0, 0.72, 3.65],
    target: [0, -0.04, 0],
    labelZh: '断口特写',
    labelEn: 'Fracture',
  },
};

const STATE_BADGES: Record<
  PhysicalState,
  { zh: string; en: string; cls: string; dotCls: string }
> = {
  glassy: {
    zh: '玻璃态 · 链段被冻住（刚硬易脆）',
    en: 'Glassy · Chains Frozen Rigid',
    cls: 'bg-sky-950/75 text-sky-200 border-sky-400/40',
    dotCls: 'bg-sky-400',
  },
  transition: {
    zh: '玻璃化转变 Tg · 分子链苏醒变软',
    en: 'Glass Transition Tg · Chains Waking Up',
    cls: 'bg-amber-950/75 text-amber-200 border-amber-400/45',
    dotCls: 'bg-amber-400',
  },
  rubbery: {
    zh: '高弹韧性态 · 分子链自由拉伸回弹',
    en: 'Rubbery / Ductile · Entropic Elasticity',
    cls: 'bg-emerald-950/75 text-emerald-200 border-emerald-400/40',
    dotCls: 'bg-emerald-400',
  },
  molten: {
    zh: '粘流熔融态 · 晶片熔化、整链流动',
    en: 'Molten Flow · Crystals Melted',
    cls: 'bg-rose-950/75 text-rose-200 border-rose-400/45',
    dotCls: 'bg-rose-400',
  },
};

export const TensileLab3D = forwardRef<ViewportExportHandle, TensileLab3DProps>(
  function TensileLab3D(
    {
      polymer,
      tempC,
      strainPct,
      snapshot,
      showSpecimenShell,
      autoRotate,
      cameraPreset,
      onCameraPresetChange,
      resetSignal = 0,
      paused = false,
      lang,
      onTelemetry,
      className = '',
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const renderNowRef = useRef<() => void>(() => {});
    const cameraAnimatorRef = useRef<CameraRigAnimator | null>(null);

    const livePropsRef = useRef({
      polymer,
      tempC,
      strainPct,
      showSpecimenShell,
      autoRotate,
      paused,
      onTelemetry,
    });
    livePropsRef.current = {
      polymer,
      tempC,
      strainPct,
      showSpecimenShell,
      autoRotate,
      paused,
      onTelemetry,
    };

    const [activePreset, setActivePreset] = useState<CameraPreset>(cameraPreset);
    const [hudTelemetry, setHudTelemetry] = useState<VerletTelemetry | null>(null);

    const engineRef = useRef<VerletPolymerEngine | null>(null);
    const rigRef = useRef<PolymerSpecimenSceneRig | null>(null);

    // Sync external cameraPreset prop into smooth camera flight
    const flyToPreset = useCallback((preset: CameraPreset) => {
      setActivePreset(preset);
      const cfg = CAMERA_PRESETS[preset];
      cameraAnimatorRef.current?.flyTo(
        new THREE.Vector3(...cfg.pos),
        new THREE.Vector3(...cfg.target),
        0.72
      );
    }, []);

    useEffect(() => {
      flyToPreset(cameraPreset);
    }, [cameraPreset, flyToPreset]);

    // Sync resetSignal to hard-reset Verlet chains & clear sparks
    const lastResetRef = useRef(resetSignal);
    useEffect(() => {
      if (resetSignal !== lastResetRef.current) {
        lastResetRef.current = resetSignal;
        engineRef.current?.reset(livePropsRef.current.polymer);
        rigRef.current?.clearSparks();
      }
    }, [resetSignal]);

    // Expose PNG & 5-second WebM exporters via ref
    useImperativeHandle(
      ref,
      () =>
        createViewportExporter(
          () => canvasRef.current,
          () => renderNowRef.current()
        ),
      []
    );

    useEffect(() => {
      const container = containerRef.current;
      if (!container) return;

      const initW = Math.max(1, container.clientWidth);
      const initH = Math.max(1, container.clientHeight);

      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera(40, initW / initH, 0.1, 100);
      const initCam = CAMERA_PRESETS[cameraPreset] ?? CAMERA_PRESETS.overview;
      camera.position.set(...initCam.pos);

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.setSize(initW, initH);
      renderer.domElement.style.display = 'block';
      renderer.domElement.style.width = '100%';
      renderer.domElement.style.height = '100%';
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 0.94;
      container.appendChild(renderer.domElement);
      canvasRef.current = renderer.domElement;

      const controls = new OrbitControls(camera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.065;
      controls.minDistance = 2.0;
      controls.maxDistance = 15.5;
      controls.maxPolarAngle = Math.PI * 0.62;
      controls.target.set(...initCam.target);
      controls.update();

      let userHasInteracted = false;
      const onControlStart = () => {
        userHasInteracted = true;
      };
      controls.addEventListener('start', onControlStart);

      const camAnimator = new CameraRigAnimator(camera, controls);
      cameraAnimatorRef.current = camAnimator;

      // Physical Studio IBL Environment + Radial Backdrop + 3-Point Lights
      const env = createStudioEnvironment(renderer, scene, 0.46);
      const atmosphere = setupStudioAtmosphere(scene);

      // Restrained Selective HDR UnrealBloomPass Composer (zero white washout)
      const bloom = createBloomComposer(renderer, scene, camera, initW, initH, {
        strength: 0.2,
        radius: 0.3,
        threshold: 1.48,
      });
      renderNowRef.current = () => {
        bloom.render();
      };

      // Physics Engine + Nature-Materials Specimen Renderer
      const engine = new VerletPolymerEngine(livePropsRef.current.polymer);
      engineRef.current = engine;
      let lastPolymerId = livePropsRef.current.polymer.id;

      const rig = new PolymerSpecimenSceneRig({
        maxBeads: engine.totalBeads,
        maxBonds: engine.totalBonds,
        stageY: -1.78,
        maxSparks: 240,
      });
      rigRef.current = rig;
      scene.add(rig.group);

      // Warm-up a few steps so initial frame shows settled equilibrium chains
      const initTelemetry = engine.step(1 / 60, {
        tempC: livePropsRef.current.tempC,
        targetStrainPct: livePropsRef.current.strainPct,
        paused: false,
      });
      rig.syncFromEngine(
        engine,
        initTelemetry,
        livePropsRef.current.polymer,
        livePropsRef.current.showSpecimenShell,
        1 / 60,
        0
      );
      setHudTelemetry(initTelemetry);
      livePropsRef.current.onTelemetry?.(initTelemetry);

      let lastFrameTime = performance.now();
      let lastTelemetryPush = lastFrameTime;
      let elapsedSec = 0;
      let animId = 0;

      const animate = (now: number) => {
        animId = requestAnimationFrame(animate);
        const rawDt = (now - lastFrameTime) * 0.001;
        lastFrameTime = now;
        const dt = Math.min(0.033, Math.max(0.001, rawDt));
        elapsedSec += dt;

        const {
          polymer: pol,
          tempC: curT,
          strainPct: curStrain,
          showSpecimenShell: showShell,
          autoRotate: spin,
          paused: isPaused,
          onTelemetry: emitTelemetry,
        } = livePropsRef.current;

        if (pol.id !== lastPolymerId) {
          lastPolymerId = pol.id;
          engine.setPolymer(pol);
          rig.clearSparks();
        }

        const telemetry = engine.step(dt, {
          tempC: curT,
          targetStrainPct: curStrain,
          paused: isPaused,
        });

        rig.syncFromEngine(engine, telemetry, pol, showShell, dt, elapsedSec);

        camAnimator.update(dt);
        // Gentle bounded ±18° broadside hero sway (NEVER rotates 90° behind the grip cylinders!)
        controls.autoRotate = false;
        if (spin && !userHasInteracted) {
          const swayAngle = Math.sin(elapsedSec * 0.38) * 0.31;
          const radius = Math.hypot(
            camera.position.x - controls.target.x,
            camera.position.z - controls.target.z
          );
          camera.position.x = controls.target.x + Math.sin(swayAngle) * radius;
          camera.position.z = controls.target.z + Math.cos(swayAngle) * radius;
        }
        controls.update();

        bloom.render();

        // Throttle React HUD + parent telemetry updates to ~10 Hz
        if (now - lastTelemetryPush >= 95) {
          lastTelemetryPush = now;
          setHudTelemetry(telemetry);
          emitTelemetry?.(telemetry);
        }
      };

      animId = requestAnimationFrame(animate);

      const handleResize = () => {
        if (!container) return;
        const w = Math.max(1, container.clientWidth);
        const h = Math.max(1, container.clientHeight);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        bloom.resize(w, h);
      };
      const ro = new ResizeObserver(handleResize);
      ro.observe(container);

      return () => {
        cancelAnimationFrame(animId);
        ro.disconnect();
        controls.removeEventListener('start', onControlStart);
        camAnimator.dispose();
        cameraAnimatorRef.current = null;
        controls.dispose();
        rig.dispose();
        rigRef.current = null;
        engineRef.current = null;
        atmosphere.dispose();
        env.dispose();
        bloom.dispose();
        renderer.dispose();
        canvasRef.current = null;
        renderNowRef.current = () => {};
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const effectiveState = hudTelemetry?.state ?? snapshot.state;
    const badge = STATE_BADGES[effectiveState];
    const brokenCount = hudTelemetry?.brokenBondCount ?? 0;
    const totalBonds = hudTelemetry?.totalBondCount ?? 700;
    const isFractured = hudTelemetry?.isFractured ?? snapshot.isFractured;
    const liveStress = hudTelemetry?.liveStressMPa ?? snapshot.currentStressMPa;
    const liveP2 = hudTelemetry?.orientationP2 ?? snapshot.orientationOrder;
    const crystalIntactPct = Math.round((hudTelemetry?.crystalIntactRatio ?? 1) * 100);

    const handlePresetClick = (preset: CameraPreset) => {
      flyToPreset(preset);
      onCameraPresetChange?.(preset);
    };

    return (
      <div
        className={`relative w-full min-h-[520px] overflow-hidden bg-[#070d19] select-none ${className}`}
      >
        <div
          ref={containerRef}
          className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
        />

        {/* Top-Left Live Physical State & Scission Alert */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-col gap-2 max-w-[56%]">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-semibold border backdrop-blur-md shadow-lg w-fit ${badge.cls}`}
          >
            <span className={`w-2 h-2 rounded-full animate-pulse ${badge.dotCls}`} />
            <span className="truncate">{lang === 'zh' ? badge.zh : badge.en}</span>
          </div>

          {isFractured ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-600/90 text-white border border-rose-300/40 shadow-lg w-fit">
              <span>💥</span>
              <span>
                {lang === 'zh'
                  ? `试样已拉断 · 共断键 ${brokenCount} 根`
                  : `Specimen Fractured · ${brokenCount} Bonds Snapped`}
              </span>
            </div>
          ) : brokenCount > 0 ? (
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-200 border border-amber-400/40 backdrop-blur-md w-fit">
              <span>⚡</span>
              <span>
                {lang === 'zh'
                  ? `分子链正在断键：${brokenCount} / ${totalBonds}`
                  : `Bond Scission Active: ${brokenCount} / ${totalBonds}`}
              </span>
            </div>
          ) : null}
        </div>

        {/* Top-Right Camera Preset Switcher + Compact Legend */}
        <div className="absolute top-3.5 right-3.5 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/75 backdrop-blur-md border border-slate-700/70 shadow-lg">
            {(['overview', 'macro', 'fracture'] as CameraPreset[]).map((preset) => {
              const active = activePreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => handlePresetClick(preset)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/50 shadow-sm'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent'
                  }`}
                >
                  {lang === 'zh'
                    ? CAMERA_PRESETS[preset].labelZh
                    : CAMERA_PRESETS[preset].labelEn}
                </button>
              );
            })}
          </div>

          <div className="pointer-events-none hidden sm:flex items-center gap-3 bg-slate-950/70 backdrop-blur-md border border-slate-800/80 rounded-xl px-3 py-1.5 text-[11px] text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-sm rotate-45 inline-block"
                style={{ backgroundColor: polymer.crystalColorHex }}
              />
              {lang === 'zh' ? '结晶片晶' : 'Crystals'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span
                className="w-2.5 h-2.5 rounded-full inline-block"
                style={{ backgroundColor: polymer.chainColorHex }}
              />
              {lang === 'zh' ? '缠结长链' : 'Amorphous'}
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500 inline-block shadow-[0_0_6px_#f43f5e]" />
              {lang === 'zh' ? '高应力断键' : 'Bond Stress'}
            </span>
          </div>
        </div>

        {/* Bottom Verlet Real-Time Telemetry Bar */}
        <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 bg-slate-950/75 backdrop-blur-md border border-slate-800/90 rounded-xl px-3.5 py-2">
          <span className="text-slate-400">
            {lang === 'zh'
              ? '左键旋转 3D · 滚轮放大看分子键 · 点击右上角切换微距/断口机位'
              : 'Drag to orbit · Scroll to zoom · Switch camera presets top-right'}
          </span>
          <div className="flex items-center gap-3.5 font-mono">
            <span>
              {lang === 'zh' ? '实时应力' : 'Stress'}{' '}
              <strong className="text-sky-300">{liveStress.toFixed(1)} MPa</strong>
            </span>
            <span>
              {lang === 'zh' ? '断键' : 'Broken'}{' '}
              <strong className={brokenCount > 0 ? 'text-rose-400' : 'text-emerald-300'}>
                {brokenCount}/{totalBonds}
              </strong>
            </span>
            <span>
              {lang === 'zh' ? '取向' : 'P₂'}{' '}
              <strong className="text-cyan-300">{liveP2.toFixed(2)}</strong>
            </span>
            {polymer.crystallinity > 0.05 && (
              <span className="hidden md:inline">
                {lang === 'zh' ? '晶片留存' : 'Crystals'}{' '}
                <strong className="text-indigo-300">{crystalIntactPct}%</strong>
              </span>
            )}
          </div>
        </div>
      </div>
    );
  }
);
