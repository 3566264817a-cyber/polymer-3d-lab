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
  FdmParams,
  FdmTelemetry,
  Language,
  PolymerSpec,
  ViewportExportHandle,
} from '../../types';
import { FdmThermalEngine } from '../../physics/fdmThermalEngine';
import {
  CameraRigAnimator,
  computeThermalFilamentColor,
  createBloomComposer,
  createStudioEnvironment,
  createViewportExporter,
  disposeObject3D,
  setupStudioAtmosphere,
} from './studioSceneUtils';
import { createFdmPrinterRig } from './fdmPrinterRig';

export interface FdmPrinterLab3DProps {
  polymer: PolymerSpec;
  params: FdmParams;
  resetSignal?: number;
  seekProgressPct?: number | null;
  autoRotate?: boolean;
  lang: Language;
  onTelemetry?: (telemetry: FdmTelemetry) => void;
  className?: string;
}

type FdmCamPreset = 'overview' | 'nozzle' | 'warp';

const FDM_CAMERA_PRESETS: Record<
  FdmCamPreset,
  {
    pos: [number, number, number];
    target: [number, number, number];
    labelZh: string;
    labelEn: string;
  }
> = {
  overview: {
    pos: [4.35, 3.05, 5.45],
    target: [0, 0.48, 0],
    labelZh: '全局机位',
    labelEn: 'Overview',
  },
  nozzle: {
    pos: [1.95, 1.55, 2.75],
    target: [0, 0.58, 0],
    labelZh: '喷嘴微距',
    labelEn: 'Nozzle Macro',
  },
  warp: {
    pos: [3.25, 0.52, 2.55],
    target: [1.35, 0.22, 0.35],
    labelZh: '低角看翘边',
    labelEn: 'Warp Angle',
  },
};

// Coordinate mapping from FdmThermalEngine printer mm -> Three.js world units
// Part is 68 x 22 x 9.6 mm -> ~4.35 x 1.41 x 1.10 world units sitting cleanly on 5.6 x 4.0 PEI plate
const MM_TO_WORLD_XY = 0.064;
const MM_TO_WORLD_Z = 0.115;

export const FdmPrinterLab3D = forwardRef<ViewportExportHandle, FdmPrinterLab3DProps>(
  function FdmPrinterLab3D(
    {
      polymer,
      params,
      resetSignal = 0,
      seekProgressPct = null,
      autoRotate = false,
      lang,
      onTelemetry,
      className = '',
    },
    ref
  ) {
    const containerRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const renderNowRef = useRef<() => void>(() => {});
    const camAnimatorRef = useRef<CameraRigAnimator | null>(null);
    const engineRef = useRef<FdmThermalEngine | null>(null);

    const livePropsRef = useRef({
      polymer,
      params,
      autoRotate,
      onTelemetry,
    });
    livePropsRef.current = {
      polymer,
      params,
      autoRotate,
      onTelemetry,
    };

    const [camPreset, setCamPreset] = useState<FdmCamPreset>('overview');
    const [hudTel, setHudTel] = useState<FdmTelemetry | null>(null);

    const flyTo = useCallback((preset: FdmCamPreset) => {
      setCamPreset(preset);
      const cfg = FDM_CAMERA_PRESETS[preset];
      camAnimatorRef.current?.flyTo(
        new THREE.Vector3(...cfg.pos),
        new THREE.Vector3(...cfg.target),
        0.72
      );
    }, []);

    // External reset trigger (restarts layer-by-layer extrusion from Layer 1)
    const lastResetRef = useRef(resetSignal);
    useEffect(() => {
      if (resetSignal !== lastResetRef.current) {
        lastResetRef.current = resetSignal;
        if (engineRef.current) {
          engineRef.current.reset(livePropsRef.current.params);
          const fresh = engineRef.current.getTelemetry();
          setHudTel(fresh);
          livePropsRef.current.onTelemetry?.(fresh);
        }
      }
    }, [resetSignal]);

    // Optional external seek trigger
    const lastSeekRef = useRef<number | null>(seekProgressPct);
    useEffect(() => {
      if (
        typeof seekProgressPct === 'number' &&
        Number.isFinite(seekProgressPct) &&
        seekProgressPct !== lastSeekRef.current
      ) {
        lastSeekRef.current = seekProgressPct;
        engineRef.current?.seekProgress(seekProgressPct, livePropsRef.current.params);
      }
    }, [seekProgressPct]);

    const handleLocalReplay = useCallback(() => {
      engineRef.current?.reset(livePropsRef.current.params);
    }, []);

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
      const camera = new THREE.PerspectiveCamera(39, initW / initH, 0.1, 100);
      camera.position.set(...FDM_CAMERA_PRESETS.overview.pos);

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
      controls.maxDistance = 13.5;
      controls.maxPolarAngle = Math.PI * 0.495;
      controls.target.set(...FDM_CAMERA_PRESETS.overview.target);
      controls.update();

      const camAnimator = new CameraRigAnimator(camera, controls);
      camAnimatorRef.current = camAnimator;

      // Studio IBL Environment + Warm-Accented Atmosphere + Restrained Selective Bloom
      const env = createStudioEnvironment(renderer, scene, 0.46);
      const atmosphere = setupStudioAtmosphere(scene, { warmAccent: true });
      const bloom = createBloomComposer(renderer, scene, camera, initW, initH, {
        strength: 0.2,
        radius: 0.3,
        threshold: 1.48,
      });
      renderNowRef.current = () => {
        bloom.render();
      };

      // Procedural CoreXY Printer Rig (Textured PEI bed, gantry, brass nozzle, cooling fan, enclosure)
      const printerRig = createFdmPrinterRig({ bedWidth: 5.6, bedDepth: 4.0 });
      scene.add(printerRig.group);

      // Physics Engine — pre-seed to 48% mid-print so the viewer immediately sees glowing top layer + cooling gradient + real corner warping!
      const engine = new FdmThermalEngine(livePropsRef.current.params);
      engineRef.current = engine;
      let lastPolymerId = livePropsRef.current.params.polymerId;
      let latestTel = engine.seekProgress(
        typeof seekProgressPct === 'number' ? seekProgressPct : 48,
        livePropsRef.current.params
      );

      // --- Extruded Filament Instanced Geometry (Sculpted Satin Plastic — Crisp Layer Relief!) ---
      const maxSegs = engine.totalSegments;
      const beadGeo = new THREE.CylinderGeometry(0.052, 0.052, 1.0, 10, 1);
      const beadMat = new THREE.MeshStandardMaterial({
        color: '#ffffff',
        roughness: 0.42,
        metalness: 0.06,
      });
      const beadMesh = new THREE.InstancedMesh(beadGeo, beadMat, maxSegs);
      beadMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      beadMesh.frustumCulled = false;
      scene.add(beadMesh);

      // Selective Restrained Glow Overlay (NormalBlending + low opacity prevents any whiteout!)
      const glowGeo = new THREE.CylinderGeometry(0.056, 0.056, 1.0, 8, 1);
      const glowMat = new THREE.MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
        toneMapped: false,
      });
      const glowMesh = new THREE.InstancedMesh(glowGeo, glowMat, maxSegs);
      glowMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      glowMesh.frustumCulled = false;
      scene.add(glowMesh);

      // Active live-extruding molten filament bridge connecting segment start -> real-time brass nozzle tip
      const liveExtrudeGeo = new THREE.CylinderGeometry(0.048, 0.048, 1.0, 10, 1);
      const liveExtrudeMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ff8c1a').multiplyScalar(1.75),
        toneMapped: false,
      });
      const liveExtrudeMesh = new THREE.Mesh(liveExtrudeGeo, liveExtrudeMat);
      liveExtrudeMesh.visible = false;
      scene.add(liveExtrudeMesh);

      // Optional First-Layer Adhesion Brim Skirt (visible when params.brimEnabled === true)
      const partW = engine.partBoundsMm.widthMm * MM_TO_WORLD_XY;
      const partD = engine.partBoundsMm.depthMm * MM_TO_WORLD_XY;
      const brimOuter = new THREE.Shape();
      const bw = partW * 0.5 + 0.34;
      const bd = partD * 0.5 + 0.34;
      brimOuter.moveTo(-bw, -bd);
      brimOuter.lineTo(bw, -bd);
      brimOuter.lineTo(bw, bd);
      brimOuter.lineTo(-bw, bd);
      brimOuter.closePath();
      const brimHole = new THREE.Path();
      const hw = partW * 0.5 - 0.02;
      const hd = partD * 0.5 - 0.02;
      brimHole.moveTo(-hw, -hd);
      brimHole.lineTo(hw, -hd);
      brimHole.lineTo(hw, hd);
      brimHole.lineTo(-hw, hd);
      brimHole.closePath();
      brimOuter.holes.push(brimHole);

      const brimGeo = new THREE.ShapeGeometry(brimOuter);
      brimGeo.rotateX(-Math.PI / 2);
      const brimMat = new THREE.MeshStandardMaterial({
        color: '#38bdf8',
        transparent: true,
        opacity: 0.45,
        roughness: 0.4,
        metalness: 0.15,
        side: THREE.DoubleSide,
      });
      const brimMesh = new THREE.Mesh(brimGeo, brimMat);
      brimMesh.position.y = 0.008;
      brimMesh.visible = Boolean(livePropsRef.current.params.brimEnabled);
      scene.add(brimMesh);

      // --- 4 Corner Warp Uplift Visual Caliper & Thermal Stress Gap Indicators ---
      const warpOverlayGroup = new THREE.Group();
      warpOverlayGroup.name = 'WarpGapIndicators';

      const warpRingGeo = new THREE.RingGeometry(0.11, 0.21, 24);
      warpRingGeo.rotateX(-Math.PI / 2);
      const warpRingMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ff2e4c').multiplyScalar(1.65),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        side: THREE.DoubleSide,
        toneMapped: false,
      });

      const warpBarGeo = new THREE.CylinderGeometry(0.015, 0.015, 1.0, 8);
      const warpBarMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color('#ff4455').multiplyScalar(1.75),
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        toneMapped: false,
      });

      const cornerCoords: [number, number][] = [
        [-partW * 0.5, -partD * 0.5],
        [partW * 0.5, -partD * 0.5],
        [partW * 0.5, partD * 0.5],
        [-partW * 0.5, partD * 0.5],
      ];
      const warpBars: THREE.Mesh[] = [];
      for (const [cx, cz] of cornerCoords) {
        const ring = new THREE.Mesh(warpRingGeo, warpRingMat);
        ring.position.set(cx, 0.009, cz);
        warpOverlayGroup.add(ring);

        const bar = new THREE.Mesh(warpBarGeo, warpBarMat);
        bar.position.set(cx, 0.05, cz);
        warpOverlayGroup.add(bar);
        warpBars.push(bar);
      }
      scene.add(warpOverlayGroup);

      // Reusable scratch objects (zero per-frame GC churn)
      const dummy = new THREE.Object3D();
      const posA = new THREE.Vector3();
      const posB = new THREE.Vector3();
      const mid = new THREE.Vector3();
      const dir = new THREE.Vector3();
      const upVec = new THREE.Vector3(0, 1, 0);
      const quat = new THREE.Quaternion();
      const colorScratch = new THREE.Color();
      const glowScratch = new THREE.Color();
      const moltenTrailCol = new THREE.Color('#ff7a14').multiplyScalar(1.38);
      const delamWarnCol = new THREE.Color('#ff143c').multiplyScalar(1.9);

      // Initialize all instanced slots hidden
      dummy.position.set(0, -999, 0);
      dummy.scale.setScalar(0.0001);
      dummy.updateMatrix();
      for (let i = 0; i < maxSegs; i++) {
        beadMesh.setMatrixAt(i, dummy.matrix);
        beadMesh.setColorAt(i, colorScratch.set('#38bdf8'));
        glowMesh.setMatrixAt(i, dummy.matrix);
        glowMesh.setColorAt(i, glowScratch.set('#ff8800'));
      }
      beadMesh.instanceMatrix.needsUpdate = true;
      glowMesh.instanceMatrix.needsUpdate = true;

      const syncPrintVisuals = (
        tel: FdmTelemetry,
        pol: PolymerSpec,
        curParams: FdmParams,
        dt: number,
        elapsed: number
      ) => {
        const segPrinted = engine.segPrinted;
        const segStart = engine.segStartMm;
        const segEnd = engine.segEndMm;
        const segTemp = engine.segTempC;
        const segWeld = engine.segWeldQuality;
        const segLayer = engine.segLayer;

        const pulse = 0.78 + 0.22 * Math.sin(elapsed * 6.5);

        for (let i = 0; i < maxSegs; i++) {
          if (segPrinted[i] === 0) {
            dummy.position.set(0, -999, 0);
            dummy.scale.setScalar(0.0001);
            dummy.updateMatrix();
            beadMesh.setMatrixAt(i, dummy.matrix);
            glowMesh.setMatrixAt(i, dummy.matrix);
            continue;
          }

          const o = i * 3;
          posA.set(
            segStart[o] * MM_TO_WORLD_XY,
            segStart[o + 2] * MM_TO_WORLD_Z,
            segStart[o + 1] * MM_TO_WORLD_XY
          );
          posB.set(
            segEnd[o] * MM_TO_WORLD_XY,
            segEnd[o + 2] * MM_TO_WORLD_Z,
            segEnd[o + 1] * MM_TO_WORLD_XY
          );

          const dist = posA.distanceTo(posB);
          if (dist < 1e-4) {
            dummy.position.set(0, -999, 0);
            dummy.scale.setScalar(0.0001);
            dummy.updateMatrix();
            beadMesh.setMatrixAt(i, dummy.matrix);
            glowMesh.setMatrixAt(i, dummy.matrix);
            continue;
          }

          mid.addVectors(posA, posB).multiplyScalar(0.5);
          dir.subVectors(posB, posA).divideScalar(dist);
          quat.setFromUnitVectors(upVec, dir);

          // Flattened oval FDM extruded line profile (slight overlap closes miter joints!)
          const isOuterWall = i % engine.segmentsPerLayer < 16;
          const widthScale = isOuterWall ? 1.18 : 0.96;
          const heightScale = 0.76;

          dummy.position.copy(mid);
          dummy.quaternion.copy(quat);
          dummy.scale.set(widthScale, dist + 0.055, heightScale);
          dummy.updateMatrix();
          beadMesh.setMatrixAt(i, dummy.matrix);

          const tempC = segTemp[i];
          const weld = segWeld[i];
          const layer = segLayer[i];
          computeThermalFilamentColor(tempC, pol.tgC, colorScratch);
          beadMesh.setColorAt(i, colorScratch);

          // Restrained Selective HDR Glow:
          // (A) ONLY the newest 12 hot molten beads right behind the nozzle (>= 195°C)
          // (B) OR outer-perimeter severe delamination crack lines (weld < 0.54)
          // Never overlays the whole printed block!
          const isNewestMoltenTrail =
            i >= tel.printedSegmentCount - 12 && tempC >= 195;
          const isOuterWeakSeam =
            isOuterWall && layer >= 1 && weld < 0.54 && tempC < pol.tgC + 25;

          if (isNewestMoltenTrail) {
            const recency = Math.max(
              0.25,
              1 - (tel.printedSegmentCount - 1 - i) / 12
            );
            dummy.position.copy(mid);
            dummy.quaternion.copy(quat);
            dummy.scale.set(widthScale * 1.04, dist + 0.03, heightScale * 1.04);
            dummy.updateMatrix();
            glowMesh.setMatrixAt(i, dummy.matrix);

            glowScratch.copy(moltenTrailCol).multiplyScalar(0.55 + recency * 0.55);
            glowMesh.setColorAt(i, glowScratch);
          } else if (isOuterWeakSeam) {
            const severity = Math.min(1, (0.54 - weld) / 0.36);
            dummy.position.set(mid.x, mid.y - 0.032, mid.z);
            dummy.quaternion.copy(quat);
            dummy.scale.set(widthScale * 1.06, dist + 0.025, 0.24);
            dummy.updateMatrix();
            glowMesh.setMatrixAt(i, dummy.matrix);

            glowScratch.copy(delamWarnCol).multiplyScalar((0.55 + severity * 0.5) * pulse);
            glowMesh.setColorAt(i, glowScratch);
          } else {
            dummy.position.set(0, -999, 0);
            dummy.scale.setScalar(0.0001);
            dummy.updateMatrix();
            glowMesh.setMatrixAt(i, dummy.matrix);
          }
        }

        beadMesh.instanceMatrix.needsUpdate = true;
        if (beadMesh.instanceColor) beadMesh.instanceColor.needsUpdate = true;
        glowMesh.instanceMatrix.needsUpdate = true;
        if (glowMesh.instanceColor) glowMesh.instanceColor.needsUpdate = true;

        // Live continuous filament ribbon pouring right out of the brass nozzle tip
        const curIdx = tel.printedSegmentCount;
        const nozzleWX = tel.nozzlePos.x * MM_TO_WORLD_XY;
        const nozzleWY = tel.nozzlePos.z * MM_TO_WORLD_Z;
        const nozzleWZ = tel.nozzlePos.y * MM_TO_WORLD_XY;

        if (tel.extruding && curIdx < maxSegs) {
          const o = curIdx * 3;
          const prevSameLayer = curIdx > 0 && segLayer[curIdx] === segLayer[curIdx - 1];
          if (prevSameLayer) {
            const po = (curIdx - 1) * 3;
            posA.set(
              segEnd[po] * MM_TO_WORLD_XY,
              segEnd[po + 2] * MM_TO_WORLD_Z,
              segEnd[po + 1] * MM_TO_WORLD_XY
            );
          } else {
            posA.set(
              segStart[o] * MM_TO_WORLD_XY,
              nozzleWY,
              segStart[o + 1] * MM_TO_WORLD_XY
            );
          }
          posB.set(nozzleWX, nozzleWY, nozzleWZ);
          const segDist = posA.distanceTo(posB);
          if (segDist > 0.01 && segDist < 1.2) {
            mid.addVectors(posA, posB).multiplyScalar(0.5);
            dir.subVectors(posB, posA).divideScalar(segDist);
            quat.setFromUnitVectors(upVec, dir);
            liveExtrudeMesh.position.copy(mid);
            liveExtrudeMesh.quaternion.copy(quat);
            liveExtrudeMesh.scale.set(1.12, segDist, 0.82);
            liveExtrudeMesh.visible = true;
          } else {
            liveExtrudeMesh.visible = false;
          }
        } else {
          liveExtrudeMesh.visible = false;
        }

        // Update Brim visibility
        brimMesh.visible = Boolean(curParams.brimEnabled);

        // Update 4 corner warp lift gap indicators
        const warpMm = tel.warpMm;
        const showWarpWarn = warpMm > 0.22;
        warpOverlayGroup.visible = showWarpWarn;
        if (showWarpWarn) {
          const severity = Math.min(1, (warpMm - 0.22) / 2.2);
          warpRingMat.opacity = (0.28 + severity * 0.55) * pulse;
          warpBarMat.opacity = (0.35 + severity * 0.65) * pulse;
          const liftH = Math.max(0.04, warpMm * MM_TO_WORLD_Z);
          for (let c = 0; c < warpBars.length; c++) {
            warpBars[c].scale.set(1, liftH, 1);
            warpBars[c].position.y = liftH * 0.5 + 0.01;
          }
        }

        // Update CoreXY printer gantry, heated bed glow, spinning fan, and enclosure walls
        printerRig.update({
          nozzleX: nozzleWX,
          nozzleY: nozzleWY + 0.042,
          nozzleZ: nozzleWZ,
          extruding: tel.extruding,
          nozzleTempC: curParams.nozzleTempC,
          bedTempC: curParams.bedTempC,
          chamberTempC: curParams.chamberTempC,
          fanSpeedPct: curParams.fanSpeedPct,
          dt,
        });
      };

      // Initial render sync
      syncPrintVisuals(
        latestTel,
        livePropsRef.current.polymer,
        livePropsRef.current.params,
        1 / 60,
        0
      );
      setHudTel(latestTel);
      livePropsRef.current.onTelemetry?.(latestTel);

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
          polymer: pol,
          params: curParams,
          autoRotate: spin,
          onTelemetry: emitTelemetry,
        } = livePropsRef.current;

        if (curParams.polymerId !== lastPolymerId) {
          lastPolymerId = curParams.polymerId;
          latestTel = engine.seekProgress(46, curParams);
        } else {
          latestTel = engine.step(dt, curParams);
        }

        syncPrintVisuals(latestTel, pol, curParams, dt, elapsedSec);

        camAnimator.update(dt);
        controls.autoRotate = spin;
        controls.autoRotateSpeed = 0.58;
        controls.update();

        bloom.render();

        if (now - lastPushTime >= 95) {
          lastPushTime = now;
          setHudTel(latestTel);
          emitTelemetry?.(latestTel);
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
        camAnimator.dispose();
        camAnimatorRef.current = null;
        controls.dispose();
        printerRig.dispose();
        beadGeo.dispose();
        beadMat.dispose();
        beadMesh.dispose();
        glowGeo.dispose();
        glowMat.dispose();
        glowMesh.dispose();
        liveExtrudeGeo.dispose();
        liveExtrudeMat.dispose();
        brimGeo.dispose();
        brimMat.dispose();
        disposeObject3D(warpOverlayGroup);
        atmosphere.dispose();
        env.dispose();
        bloom.dispose();
        renderer.dispose();
        engineRef.current = null;
        canvasRef.current = null;
        renderNowRef.current = () => {};
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const warpMm = hudTel?.warpMm ?? 0;
    const weldPct = hudTel?.interlayerWeldPct ?? 100;
    const layer = hudTel?.currentLayer ?? 1;
    const totalLayers = hudTel?.totalLayers ?? 12;
    const progressPct = Math.round(hudTel?.progressPct ?? 0);
    const delamRisk = hudTel?.delaminationRisk ?? 'low';

    const warpStatusCls =
      warpMm >= 0.85
        ? 'bg-rose-950/85 text-rose-200 border-rose-500/50'
        : warpMm >= 0.32
          ? 'bg-amber-950/85 text-amber-200 border-amber-500/45'
          : 'bg-emerald-950/85 text-emerald-200 border-emerald-500/45';

    return (
      <div
        className={`relative w-full min-h-[520px] overflow-hidden bg-[#070d19] select-none ${className}`}
      >
        <div
          ref={containerRef}
          className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
        />

        {/* Top-Left Live Layer Progress & Warping Alert */}
        <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-col gap-2 max-w-[56%]">
          <div className="inline-flex items-center gap-2.5 px-3.5 py-1.5 rounded-full text-xs font-semibold bg-slate-950/80 text-slate-100 border border-slate-700/80 backdrop-blur-md shadow-lg w-fit">
            <span
              className={`w-2 h-2 rounded-full ${
                hudTel?.extruding ? 'bg-orange-400 animate-pulse' : 'bg-emerald-400'
              }`}
            />
            <span>
              {lang === 'zh'
                ? `正在打印第 ${layer}/${totalLayers} 层 · ${progressPct}%`
                : `Layer ${layer}/${totalLayers} · ${progressPct}%`}
            </span>
            <span className="font-mono text-amber-300">
              {params.nozzleTempC}°C
            </span>
          </div>

          <div
            className={`inline-flex items-center gap-2 px-3 py-1 rounded-full text-xs font-bold border backdrop-blur-md shadow-lg w-fit ${warpStatusCls}`}
          >
            <span>{warpMm >= 0.35 ? '⚠️' : '✅'}</span>
            <span>
              {lang === 'zh'
                ? warpMm >= 0.35
                  ? `边角翘起 ${warpMm.toFixed(2)} mm · 层间结合 ${Math.round(weldPct)}%`
                  : `贴合平整 (${warpMm.toFixed(2)} mm) · 层间融合 ${Math.round(weldPct)}%`
                : warpMm >= 0.35
                  ? `Corner Warp ${warpMm.toFixed(2)} mm · Weld ${Math.round(weldPct)}%`
                  : `Flat Adhesion (${warpMm.toFixed(2)} mm) · Weld ${Math.round(weldPct)}%`}
            </span>
          </div>

          {delamRisk === 'high' && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-rose-600/90 text-white w-fit shadow">
              🔥 {lang === 'zh' ? '红色闪烁缝隙 = 冷却过快导致层间开裂！' : 'Red pulsing seams = Weak interlayer delamination!'}
            </div>
          )}
        </div>

        {/* Top-Right Camera Angle Switcher + Replay + Thermal Colormap Legend */}
        <div className="absolute top-3.5 right-3.5 flex flex-col items-end gap-2">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950/78 backdrop-blur-md border border-slate-700/75 shadow-lg">
            {(['overview', 'nozzle', 'warp'] as FdmCamPreset[]).map((preset) => {
              const active = camPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => flyTo(preset)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                    active
                      ? 'bg-orange-500/25 text-orange-200 border border-orange-400/50 shadow-sm'
                      : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 border border-transparent'
                  }`}
                >
                  {lang === 'zh'
                    ? FDM_CAMERA_PRESETS[preset].labelZh
                    : FDM_CAMERA_PRESETS[preset].labelEn}
                </button>
              );
            })}
            <button
              type="button"
              onClick={handleLocalReplay}
              title={lang === 'zh' ? '从第 1 层重新打印' : 'Replay from Layer 1'}
              className="px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-300 hover:text-white hover:bg-slate-800/80 border border-transparent transition-all cursor-pointer"
            >
              ↺
            </button>
          </div>

          {/* Thermal Scale Bar */}
          <div className="pointer-events-none hidden sm:flex items-center gap-2 bg-slate-950/72 backdrop-blur-md border border-slate-800/80 rounded-xl px-3 py-1.5 text-[10px] text-slate-300">
            <span className="font-mono text-sky-300">&lt;Tg ({polymer.tgC}°C)</span>
            <div
              className="w-24 h-2 rounded-full"
              style={{
                background:
                  'linear-gradient(90deg, #1d4ed8 0%, #6366f1 32%, #ec4899 58%, #f97316 82%, #fde047 100%)',
              }}
            />
            <span className="font-mono text-amber-300">{params.nozzleTempC}°C</span>
          </div>
        </div>

        {/* Bottom Thermal Telemetry Strip */}
        <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 bg-slate-950/78 backdrop-blur-md border border-slate-800/90 rounded-xl px-3.5 py-2">
          <span className="text-slate-400">
            {lang === 'zh'
              ? '点右上角「低角看翘边」可贴近 PEI 热床观察翘曲间隙 · 调高热床/封箱实时压平'
              : 'Click "Warp Angle" to inspect bed lift · Raise bed/chamber temp to flatten warp live'}
          </span>
          <div className="flex items-center gap-3.5 font-mono">
            <span>
              {lang === 'zh' ? '热床' : 'Bed'}{' '}
              <strong className="text-orange-300">{params.bedTempC}°C</strong>
            </span>
            <span>
              {lang === 'zh' ? '封箱' : 'Chamber'}{' '}
              <strong className={params.chamberTempC > 35 ? 'text-amber-300' : 'text-sky-300'}>
                {params.chamberTempC > 35
                  ? `${params.chamberTempC}°C`
                  : lang === 'zh'
                    ? `${params.chamberTempC}°C(敞开)`
                    : `${params.chamberTempC}°C(Open)`}
              </strong>
            </span>
            <span>
              {lang === 'zh' ? '风扇' : 'Fan'}{' '}
              <strong className="text-cyan-300">{params.fanSpeedPct}%</strong>
            </span>
          </div>
        </div>
      </div>
    );
  }
);
