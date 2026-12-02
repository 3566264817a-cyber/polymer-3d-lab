import React, {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import type {
  Language,
  PhysicalState,
  PolymerSpec,
  VerletTelemetry,
  ViewportExportHandle,
} from '../../types';
import { VerletPolymerEngine } from '../../physics/verletPolymerEngine';
import {
  createBloomComposer,
  createStudioEnvironment,
  createViewportExporter,
  setupStudioAtmosphere,
} from './studioSceneUtils';
import { PolymerSpecimenSceneRig } from './polymerSpecimenRenderer';

export interface CompareDualLab3DProps {
  leftPolymer: PolymerSpec;
  leftTempC: number;
  leftLabel: string;
  rightPolymer: PolymerSpec;
  rightTempC: number;
  rightLabel: string;
  strainPct: number;
  autoRotate?: boolean;
  resetSignal?: number;
  paused?: boolean;
  lang: Language;
  onTelemetry?: (pair: { left: VerletTelemetry; right: VerletTelemetry }) => void;
  className?: string;
}

const STATE_SHORT: Record<PhysicalState, { zh: string; en: string; cls: string }> = {
  glassy: {
    zh: '玻璃态 · 脆硬',
    en: 'Glassy · Brittle',
    cls: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  },
  transition: {
    zh: 'Tg 转变软化',
    en: 'Tg Softening',
    cls: 'bg-amber-500/25 text-amber-200 border-amber-400/45',
  },
  rubbery: {
    zh: '高弹韧性',
    en: 'Rubbery Ductile',
    cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  },
  molten: {
    zh: '粘流熔融',
    en: 'Molten Flow',
    cls: 'bg-rose-500/25 text-rose-200 border-rose-400/45',
  },
};

export const CompareDualLab3D = forwardRef<ViewportExportHandle, CompareDualLab3DProps>(
  function CompareDualLab3D(
    {
      leftPolymer,
      leftTempC,
      leftLabel,
      rightPolymer,
      rightTempC,
      rightLabel,
      strainPct,
      autoRotate = false,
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

    const livePropsRef = useRef({
      leftPolymer,
      leftTempC,
      rightPolymer,
      rightTempC,
      strainPct,
      autoRotate,
      paused,
      onTelemetry,
    });
    livePropsRef.current = {
      leftPolymer,
      leftTempC,
      rightPolymer,
      rightTempC,
      strainPct,
      autoRotate,
      paused,
      onTelemetry,
    };

    const leftEngineRef = useRef<VerletPolymerEngine | null>(null);
    const rightEngineRef = useRef<VerletPolymerEngine | null>(null);
    const leftRigRef = useRef<PolymerSpecimenSceneRig | null>(null);
    const rightRigRef = useRef<PolymerSpecimenSceneRig | null>(null);

    const [hudPair, setHudPair] = useState<{
      left: VerletTelemetry;
      right: VerletTelemetry;
    } | null>(null);

    const lastResetRef = useRef(resetSignal);
    useEffect(() => {
      if (resetSignal !== lastResetRef.current) {
        lastResetRef.current = resetSignal;
        leftEngineRef.current?.reset(livePropsRef.current.leftPolymer);
        rightEngineRef.current?.reset(livePropsRef.current.rightPolymer);
        leftRigRef.current?.clearSparks();
        rightRigRef.current?.clearSparks();
      }
    }, [resetSignal]);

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

      const initW = Math.max(2, container.clientWidth);
      const initH = Math.max(2, container.clientHeight);
      const halfW = Math.max(1, Math.floor(initW / 2));

      // Single shared WebGLRenderer (zero double-context overhead!)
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

      // Two independent 3D scenes sharing a synchronized broadside hero camera & IBL environment
      const leftScene = new THREE.Scene();
      const rightScene = new THREE.Scene();

      // Broadside hero distance sized for portrait (~0.80) split halves so both grips + full chain bundle frame cleanly!
      const sharedCamera = new THREE.PerspectiveCamera(44, halfW / initH, 0.1, 100);
      sharedCamera.position.set(0.0, 1.75, 10.6);

      const controls = new OrbitControls(sharedCamera, renderer.domElement);
      controls.enableDamping = true;
      controls.dampingFactor = 0.065;
      controls.minDistance = 3.2;
      controls.maxDistance = 17.5;
      controls.maxPolarAngle = Math.PI * 0.62;
      controls.target.set(0, -0.15, 0);
      controls.update();

      let userHasInteracted = false;
      const onControlStart = () => {
        userHasInteracted = true;
      };
      controls.addEventListener('start', onControlStart);

      // Bake RoomEnvironment ONCE and share across both scenes (controlled intensity = zero blowout!)
      const sharedEnv = createStudioEnvironment(renderer, leftScene, 0.46);
      rightScene.environment = leftScene.environment;
      rightScene.environmentIntensity = 0.46;

      const leftAtm = setupStudioAtmosphere(leftScene);
      const rightAtm = setupStudioAtmosphere(rightScene, { warmAccent: true });

      // Independent half-width restrained selective Bloom composers (renderToScreen = false)
      const leftBloom = createBloomComposer(renderer, leftScene, sharedCamera, halfW, initH, {
        strength: 0.2,
        radius: 0.3,
        threshold: 1.48,
      });
      leftBloom.composer.renderToScreen = false;

      const rightBloom = createBloomComposer(renderer, rightScene, sharedCamera, halfW, initH, {
        strength: 0.2,
        radius: 0.3,
        threshold: 1.48,
      });
      rightBloom.composer.renderToScreen = false;

      // Single-pass split-screen blit quad with crisp 1.5px glowing divider
      const blitScene = new THREE.Scene();
      const blitCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      const blitGeo = new THREE.PlaneGeometry(2, 2);
      const blitMat = new THREE.ShaderMaterial({
        depthTest: false,
        depthWrite: false,
        uniforms: {
          uLeftTex: { value: leftBloom.composer.readBuffer.texture },
          uRightTex: { value: rightBloom.composer.readBuffer.texture },
          uDividerWidth: { value: 2.0 / initW },
        },
        vertexShader: /* glsl */ `
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = vec4(position.xy, 0.0, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          uniform sampler2D uLeftTex;
          uniform sampler2D uRightTex;
          uniform float uDividerWidth;
          varying vec2 vUv;
          void main() {
            float d = abs(vUv.x - 0.5);
            if (d < uDividerWidth) {
              gl_FragColor = vec4(0.22, 0.42, 0.62, 1.0);
              return;
            }
            if (vUv.x < 0.5) {
              gl_FragColor = texture2D(uLeftTex, vec2(vUv.x * 2.0, vUv.y));
            } else {
              gl_FragColor = texture2D(uRightTex, vec2((vUv.x - 0.5) * 2.0, vUv.y));
            }
          }
        `,
      });
      const blitQuad = new THREE.Mesh(blitGeo, blitMat);
      blitScene.add(blitQuad);

      const renderComposite = () => {
        leftBloom.render();
        rightBloom.render();
        blitMat.uniforms.uLeftTex.value = leftBloom.composer.readBuffer.texture;
        blitMat.uniforms.uRightTex.value = rightBloom.composer.readBuffer.texture;
        renderer.setRenderTarget(null);
        renderer.render(blitScene, blitCamera);
      };
      renderNowRef.current = renderComposite;

      // Instantiate two independent Verlet engines & specimen rigs
      const leftEngine = new VerletPolymerEngine(livePropsRef.current.leftPolymer);
      const rightEngine = new VerletPolymerEngine(livePropsRef.current.rightPolymer);
      leftEngineRef.current = leftEngine;
      rightEngineRef.current = rightEngine;

      let lastLeftId = livePropsRef.current.leftPolymer.id;
      let lastRightId = livePropsRef.current.rightPolymer.id;

      const leftRig = new PolymerSpecimenSceneRig({
        maxBeads: leftEngine.totalBeads,
        maxBonds: leftEngine.totalBonds,
        stageY: -1.78,
        maxSparks: 160,
      });
      const rightRig = new PolymerSpecimenSceneRig({
        maxBeads: rightEngine.totalBeads,
        maxBonds: rightEngine.totalBonds,
        stageY: -1.78,
        maxSparks: 160,
      });
      leftRigRef.current = leftRig;
      rightRigRef.current = rightRig;
      leftScene.add(leftRig.group);
      rightScene.add(rightRig.group);

      // Initial step so frame 0 is populated cleanly
      const initL = leftEngine.step(1 / 60, {
        tempC: livePropsRef.current.leftTempC,
        targetStrainPct: livePropsRef.current.strainPct,
      });
      const initR = rightEngine.step(1 / 60, {
        tempC: livePropsRef.current.rightTempC,
        targetStrainPct: livePropsRef.current.strainPct,
      });
      leftRig.syncFromEngine(leftEngine, initL, livePropsRef.current.leftPolymer, true, 1 / 60, 0);
      rightRig.syncFromEngine(rightEngine, initR, livePropsRef.current.rightPolymer, true, 1 / 60, 0);
      setHudPair({ left: initL, right: initR });
      livePropsRef.current.onTelemetry?.({ left: initL, right: initR });

      let lastFrameTime = performance.now();
      let lastPushTime = lastFrameTime;
      let elapsedSec = 0;
      let animId = 0;

      const animate = (now: number) => {
        animId = requestAnimationFrame(animate);
        const rawDt = (now - lastFrameTime) * 0.001;
        lastFrameTime = now;
        const dt = Math.min(0.033, Math.max(0.001, rawDt));
        elapsedSec += dt;

        const {
          leftPolymer: lPol,
          leftTempC: lTemp,
          rightPolymer: rPol,
          rightTempC: rTemp,
          strainPct: curStrain,
          autoRotate: spin,
          paused: isPaused,
          onTelemetry: emitTelemetry,
        } = livePropsRef.current;

        if (lPol.id !== lastLeftId) {
          lastLeftId = lPol.id;
          leftEngine.setPolymer(lPol);
          leftRig.clearSparks();
        }
        if (rPol.id !== lastRightId) {
          lastRightId = rPol.id;
          rightEngine.setPolymer(rPol);
          rightRig.clearSparks();
        }

        const telL = leftEngine.step(dt, {
          tempC: lTemp,
          targetStrainPct: curStrain,
          paused: isPaused,
        });
        const telR = rightEngine.step(dt, {
          tempC: rTemp,
          targetStrainPct: curStrain,
          paused: isPaused,
        });

        leftRig.syncFromEngine(leftEngine, telL, lPol, true, dt, elapsedSec);
        rightRig.syncFromEngine(rightEngine, telR, rPol, true, dt, elapsedSec);

        // Bounded ±16° front-facing hero sway (NEVER turns behind grips!)
        controls.autoRotate = false;
        if (spin && !userHasInteracted) {
          const swayAngle = Math.sin(elapsedSec * 0.34) * 0.27;
          const radius = Math.hypot(
            sharedCamera.position.x - controls.target.x,
            sharedCamera.position.z - controls.target.z
          );
          sharedCamera.position.x = controls.target.x + Math.sin(swayAngle) * radius;
          sharedCamera.position.z = controls.target.z + Math.cos(swayAngle) * radius;
        }
        controls.update();

        renderComposite();

        if (now - lastPushTime >= 95) {
          lastPushTime = now;
          setHudPair({ left: telL, right: telR });
          emitTelemetry?.({ left: telL, right: telR });
        }
      };

      animId = requestAnimationFrame(animate);

      const handleResize = () => {
        if (!container) return;
        const w = Math.max(2, container.clientWidth);
        const h = Math.max(2, container.clientHeight);
        const hw = Math.max(1, Math.floor(w / 2));
        sharedCamera.aspect = hw / h;
        sharedCamera.updateProjectionMatrix();
        renderer.setSize(w, h);
        leftBloom.resize(hw, h);
        rightBloom.resize(hw, h);
        blitMat.uniforms.uDividerWidth.value = 2.0 / w;
      };
      const ro = new ResizeObserver(handleResize);
      ro.observe(container);

      return () => {
        cancelAnimationFrame(animId);
        ro.disconnect();
        controls.removeEventListener('start', onControlStart);
        controls.dispose();
        leftRig.dispose();
        rightRig.dispose();
        leftRigRef.current = null;
        rightRigRef.current = null;
        leftEngineRef.current = null;
        rightEngineRef.current = null;
        leftAtm.dispose();
        rightAtm.dispose();
        rightScene.environment = null;
        sharedEnv.dispose();
        leftBloom.dispose();
        rightBloom.dispose();
        blitGeo.dispose();
        blitMat.dispose();
        renderer.dispose();
        canvasRef.current = null;
        renderNowRef.current = () => {};
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
    }, []);

    const lState = hudPair?.left.state ?? 'glassy';
    const rState = hudPair?.right.state ?? 'rubbery';
    const lBadge = STATE_SHORT[lState];
    const rBadge = STATE_SHORT[rState];

    return (
      <div
        className={`relative w-full min-h-[520px] overflow-hidden bg-[#070d19] select-none ${className}`}
      >
        <div
          ref={containerRef}
          className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
        />

        {/* Center VS Floating Badge */}
        <div className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 z-10 px-2.5 py-1 rounded-full bg-slate-950/90 border border-sky-400/50 text-[11px] font-black tracking-wider text-sky-300 shadow-lg backdrop-blur-md">
          VS
        </div>

        {/* Left Side Header Overlay */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 max-w-[44%] flex flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2 bg-slate-950/78 backdrop-blur-md border border-slate-700/75 rounded-xl px-3 py-1.5 shadow-lg">
            <span className="text-xs font-bold text-slate-100">{leftLabel}</span>
            <span className="font-mono text-[11px] font-bold text-sky-300 bg-sky-500/15 px-1.5 py-0.5 rounded">
              {leftTempC}°C
            </span>
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${lBadge.cls}`}>
              {lang === 'zh' ? lBadge.zh : lBadge.en}
            </span>
          </div>
          {hudPair?.left.isFractured && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-600/90 text-white w-fit shadow">
              💥 {lang === 'zh' ? '左侧已脆断！' : 'Left Fractured!'}
            </span>
          )}
        </div>

        {/* Right Side Header Overlay */}
        <div className="pointer-events-none absolute top-3.5 right-3.5 max-w-[44%] flex flex-col items-end gap-1.5">
          <div className="flex flex-wrap items-center justify-end gap-2 bg-slate-950/78 backdrop-blur-md border border-slate-700/75 rounded-xl px-3 py-1.5 shadow-lg">
            <span className="text-xs font-bold text-slate-100">{rightLabel}</span>
            <span className="font-mono text-[11px] font-bold text-amber-300 bg-amber-500/15 px-1.5 py-0.5 rounded">
              {rightTempC}°C
            </span>
            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${rBadge.cls}`}>
              {lang === 'zh' ? rBadge.zh : rBadge.en}
            </span>
          </div>
          {hudPair?.right.isFractured && (
            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-600/90 text-white w-fit shadow">
              💥 {lang === 'zh' ? '右侧已拉断！' : 'Right Fractured!'}
            </span>
          )}
        </div>

        {/* Bottom Dual Telemetry Comparison Strip */}
        <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 grid grid-cols-2 gap-3 text-[11px] font-mono">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/78 backdrop-blur-md border border-slate-800/90 rounded-xl px-3 py-1.5 text-slate-300">
            <span>
              {lang === 'zh' ? '应力' : 'Stress'}{' '}
              <strong className="text-sky-300">
                {(hudPair?.left.liveStressMPa ?? 0).toFixed(1)} MPa
              </strong>
            </span>
            <span>
              {lang === 'zh' ? '断键' : 'Broken'}{' '}
              <strong
                className={
                  (hudPair?.left.brokenBondCount ?? 0) > 0
                    ? 'text-rose-400'
                    : 'text-emerald-300'
                }
              >
                {hudPair?.left.brokenBondCount ?? 0}
              </strong>
            </span>
            <span className="hidden sm:inline">
              P₂ <strong className="text-cyan-300">{(hudPair?.left.orientationP2 ?? 0).toFixed(2)}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-950/78 backdrop-blur-md border border-slate-800/90 rounded-xl px-3 py-1.5 text-slate-300">
            <span>
              {lang === 'zh' ? '应力' : 'Stress'}{' '}
              <strong className="text-amber-300">
                {(hudPair?.right.liveStressMPa ?? 0).toFixed(1)} MPa
              </strong>
            </span>
            <span>
              {lang === 'zh' ? '断键' : 'Broken'}{' '}
              <strong
                className={
                  (hudPair?.right.brokenBondCount ?? 0) > 0
                    ? 'text-rose-400'
                    : 'text-emerald-300'
                }
              >
                {hudPair?.right.brokenBondCount ?? 0}
              </strong>
            </span>
            <span className="hidden sm:inline">
              P₂ <strong className="text-cyan-300">{(hudPair?.right.orientationP2 ?? 0).toFixed(2)}</strong>
            </span>
          </div>
        </div>
      </div>
    );
  }
);
