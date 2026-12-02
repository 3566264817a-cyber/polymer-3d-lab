import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Language, PolymerSimulationSnapshot, PolymerSpec } from '../types';

interface PolymerViewport3DProps {
  polymer: PolymerSpec;
  tempC: number;
  strainPct: number;
  snapshot: PolymerSimulationSnapshot;
  showSpecimenShell: boolean;
  autoRotate: boolean;
  lang: Language;
}

interface ChainSeed {
  isCrystalline: boolean;
  basePoints: THREE.Vector3[]; // rest coordinates in x in [-2.6, 2.6], y,z in [-1.05, 1.05]
  phase: number;
  freq: number;
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate deterministic 3D semi-crystalline + entangled amorphous polymer chain geometry. */
function buildChainSeeds(crystallinity: number, seedNum: number): ChainSeed[] {
  const rand = mulberry32(seedNum);
  const totalChains = 26;
  const numCrystal = Math.round(totalChains * Math.min(0.85, Math.max(0, crystallinity)));
  const beadsPerChain = 26;
  const chains: ChainSeed[] = [];

  // 1. Folded crystalline lamellae stacks (neat hairpin zig-zag ribbons)
  for (let c = 0; c < numCrystal; c++) {
    const pts: THREE.Vector3[] = [];
    const clusterX = ((c % 3) - 1) * 1.45 + (rand() - 0.5) * 0.35;
    const baseY = (rand() - 0.5) * 1.35;
    const baseZ = (rand() - 0.5) * 1.25;
    const foldAmp = 0.24 + rand() * 0.16;

    for (let i = 0; i < beadsPerChain; i++) {
      const u = i / (beadsPerChain - 1);
      // Hairpin folded ribbon along X with crisp parallel stems
      const folds = 4;
      const stemPhase = u * folds * Math.PI;
      const x = clusterX + (u - 0.5) * 1.55 + Math.sin(stemPhase) * 0.08;
      const y = baseY + Math.cos(stemPhase) * foldAmp;
      const z = baseZ + Math.sin(u * Math.PI * 2) * 0.14;
      pts.push(new THREE.Vector3(x, y, z));
    }
    chains.push({
      isCrystalline: true,
      basePoints: pts,
      phase: rand() * Math.PI * 2,
      freq: 0.9 + rand() * 0.6,
    });
  }

  // 2. Amorphous entangled tie-chains spanning across the specimen
  for (let c = numCrystal; c < totalChains; c++) {
    const pts: THREE.Vector3[] = [];
    const startY = (rand() - 0.5) * 1.35;
    const startZ = (rand() - 0.5) * 1.35;
    const w1 = 2.0 + rand() * 2.5;
    const w2 = 2.5 + rand() * 3.0;
    const p1 = rand() * Math.PI * 2;
    const p2 = rand() * Math.PI * 2;
    const ampY = 0.28 + rand() * 0.36;
    const ampZ = 0.28 + rand() * 0.36;

    for (let i = 0; i < beadsPerChain; i++) {
      const u = i / (beadsPerChain - 1);
      const x = (u - 0.5) * 5.0 + Math.sin(u * Math.PI * w1 + p1) * 0.22;
      const y = startY * (1 - 0.25 * u) + Math.sin(u * Math.PI * w1 + p1) * ampY;
      const z = startZ * (1 - 0.25 * u) + Math.cos(u * Math.PI * w2 + p2) * ampZ;
      // Keep cleanly inside cylinder radius ~1.05
      const r = Math.hypot(y, z);
      const scale = r > 0.96 ? 0.96 / r : 1;
      pts.push(new THREE.Vector3(x, y * scale, z * scale));
    }
    chains.push({
      isCrystalline: false,
      basePoints: pts,
      phase: rand() * Math.PI * 2,
      freq: 1.0 + rand() * 0.9,
    });
  }

  return chains;
}

const STATE_BADGES = {
  glassy: {
    zh: '玻璃态 · 分子链被冻住（刚硬易脆）',
    en: 'Glassy State · Chains Frozen Rigid',
    cls: 'bg-sky-500/20 text-sky-200 border-sky-400/40',
  },
  transition: {
    zh: '玻璃化转变区 Tg · 链段开始苏醒变软！',
    en: 'Glass Transition Tg · Segments Waking Up!',
    cls: 'bg-amber-500/25 text-amber-200 border-amber-400/50',
  },
  rubbery: {
    zh: '高弹态 / 韧性态 · 分子链自由卷曲与伸展',
    en: 'Rubbery / Ductile · Entropic Chain Elasticity',
    cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40',
  },
  molten: {
    zh: '粘流熔融态 · 晶片熔化、整链滑移流动',
    en: 'Molten Flow · Crystals Melted, Chains Flowing',
    cls: 'bg-rose-500/25 text-rose-200 border-rose-400/50',
  },
};

export const PolymerViewport3D: React.FC<PolymerViewport3DProps> = ({
  polymer,
  tempC,
  strainPct,
  snapshot,
  showSpecimenShell,
  autoRotate,
  lang,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const liveRef = useRef({ polymer, tempC, strainPct, snapshot, showSpecimenShell, autoRotate });
  liveRef.current = { polymer, tempC, strainPct, snapshot, showSpecimenShell, autoRotate };

  const seedsRef = useRef<ChainSeed[]>(buildChainSeeds(polymer.crystallinity, 202612));
  const lastPolymerIdRef = useRef(polymer.id);
  if (lastPolymerIdRef.current !== polymer.id) {
    lastPolymerIdRef.current = polymer.id;
    const seedCode = polymer.id.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7);
    seedsRef.current = buildChainSeeds(polymer.crystallinity, seedCode);
  }

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#070d19');
    scene.fog = new THREE.FogExp2('#070d19', 0.042);

    const camera = new THREE.PerspectiveCamera(
      42,
      Math.max(1, container.clientWidth) / Math.max(1, container.clientHeight),
      0.1,
      80
    );
    camera.position.set(0.4, 2.35, 7.6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    container.appendChild(renderer.domElement);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.minDistance = 3.2;
    controls.maxDistance = 16;

    // Studio Lighting
    scene.add(new THREE.AmbientLight('#94a3b8', 0.95));
    const keyLight = new THREE.DirectionalLight('#e0f2fe', 2.2);
    keyLight.position.set(5, 8, 6);
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight('#fb923c', 1.5);
    rimLight.position.set(-6, -3, -5);
    scene.add(rimLight);

    const coolAccent = new THREE.PointLight('#38bdf8', 2.0, 18);
    coolAccent.position.set(0, 3.2, 2.5);
    scene.add(coolAccent);

    // Subtle scientific reference horizon grid
    const grid = new THREE.GridHelper(22, 28, '#1e3a5f', '#0f2137');
    grid.position.y = -2.2;
    scene.add(grid);

    // Metallic Tensile Testing Grips (Left & Right)
    const gripMat = new THREE.MeshStandardMaterial({
      color: '#334155',
      metalness: 0.78,
      roughness: 0.28,
    });
    const gripRingMat = new THREE.MeshStandardMaterial({
      color: '#38bdf8',
      emissive: '#0284c7',
      emissiveIntensity: 0.45,
      metalness: 0.5,
      roughness: 0.3,
    });

    const createGrip = () => {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(1.18, 1.24, 0.72, 28), gripMat);
      body.rotation.z = Math.PI / 2;
      g.add(body);
      const accentRing = new THREE.Mesh(new THREE.TorusGeometry(1.18, 0.04, 12, 36), gripRingMat);
      accentRing.rotation.y = Math.PI / 2;
      accentRing.position.x = 0.32;
      g.add(accentRing);
      return g;
    };

    const leftGrip = createGrip();
    const rightGrip = createGrip();
    rightGrip.rotation.y = Math.PI;
    scene.add(leftGrip, rightGrip);

    // Translucent Deformable Specimen Glass Shell (custom cylinder with dynamic radial necking)
    const shellSegX = 28;
    const shellSegRad = 28;
    const shellGeo = new THREE.CylinderGeometry(1.08, 1.08, 5.2, shellSegRad, shellSegX, true);
    shellGeo.rotateZ(Math.PI / 2);
    const shellOrigPos = (shellGeo.attributes.position as THREE.BufferAttribute).array.slice();
    const shellMat = new THREE.MeshPhysicalMaterial({
      color: '#7dd3fc',
      transparent: true,
      opacity: 0.14,
      roughness: 0.15,
      metalness: 0.05,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const shellMesh = new THREE.Mesh(shellGeo, shellMat);
    scene.add(shellMesh);

    // Instanced Polymer Beads & Covalent Bond Cylinders (super fast 60fps!)
    const maxChains = 26;
    const beadsPerChain = 26;
    const totalBeads = maxChains * beadsPerChain;
    const totalBonds = maxChains * (beadsPerChain - 1);

    const beadGeo = new THREE.SphereGeometry(0.088, 12, 10);
    const beadMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.22,
      metalness: 0.15,
    });
    const beadMesh = new THREE.InstancedMesh(beadGeo, beadMat, totalBeads);
    beadMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(beadMesh);

    const bondGeo = new THREE.CylinderGeometry(0.036, 0.036, 1.0, 8, 1);
    const bondMat = new THREE.MeshStandardMaterial({
      color: '#ffffff',
      roughness: 0.3,
      metalness: 0.1,
    });
    const bondMesh = new THREE.InstancedMesh(bondGeo, bondMat, totalBonds);
    bondMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    scene.add(bondMesh);

    // Reusable scratch vectors (zero per-frame GC churn!)
    const dummy = new THREE.Object3D();
    const posA = new THREE.Vector3();
    const posB = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const dir = new THREE.Vector3();
    const upVec = new THREE.Vector3(0, 1, 0);
    const quat = new THREE.Quaternion();
    const colorScratch = new THREE.Color();
    const chainBaseColor = new THREE.Color();
    const crystalBaseColor = new THREE.Color();
    const stressHotColor = new THREE.Color('#ff4d4f');
    const meltHotColor = new THREE.Color('#fb923c');

    const chainPositions: THREE.Vector3[][] = Array.from({ length: maxChains }, () =>
      Array.from({ length: beadsPerChain }, () => new THREE.Vector3())
    );

    const clock = new THREE.Clock();
    let animId = 0;

    const animate = () => {
      animId = requestAnimationFrame(animate);
      const tNow = clock.getElapsedTime();
      const { polymer: pol, tempC: curT, strainPct: curStrain, snapshot: snap, showSpecimenShell: showShell, autoRotate: spin } =
        liveRef.current;

      controls.autoRotate = spin;
      controls.autoRotateSpeed = 0.85;
      controls.update();

      const effStrain = snap.isFractured ? Math.min(snap.fractureStrainPct, curStrain) / 100 : curStrain / 100;
      const visualStretch = 1 + Math.min(1.15, effStrain * 0.72);
      const fractureGap = snap.isFractured ? 0.65 + Math.min(0.9, (curStrain - snap.fractureStrainPct) * 0.015) : 0;
      const neck = snap.neckingFactor;
      const thermal = snap.thermalMotion;
      const meltFactor = snap.state === 'molten' ? 1 : pol.tmC !== null && curT > pol.tmC - 18 ? 0.45 : 0;
      const align = snap.orientationOrder;

      // Update grips
      const halfSpan = 2.6 * visualStretch + fractureGap * 0.5;
      leftGrip.position.x = -halfSpan - 0.36;
      rightGrip.position.x = halfSpan + 0.36;

      // Update translucent glass specimen shell (necking + split on fracture)
      shellMesh.visible = showShell && !snap.isFractured;
      if (shellMesh.visible) {
        const posAttr = shellGeo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < posAttr.count; i++) {
          const ox = shellOrigPos[i * 3];
          const oy = shellOrigPos[i * 3 + 1];
          const oz = shellOrigPos[i * 3 + 2];
          const nx = ox / 2.6; // -1..1
          const neckProfile = 1 - neck * Math.exp(-nx * nx * 3.8);
          posAttr.setXYZ(i, ox * visualStretch, oy * neckProfile, oz * neckProfile);
        }
        posAttr.needsUpdate = true;
        shellGeo.computeVertexNormals();
      }

      chainBaseColor.set(pol.chainColorHex);
      crystalBaseColor.set(pol.crystalColorHex);

      const seeds = seedsRef.current;
      let beadIdx = 0;
      let bondIdx = 0;

      for (let c = 0; c < seeds.length; c++) {
        const chain = seeds[c];
        const pts = chainPositions[c];

        for (let i = 0; i < beadsPerChain; i++) {
          const b = chain.basePoints[i];
          const uNorm = b.x / 2.6; // -1..1
          const neckProfile = 1 - neck * Math.exp(-uNorm * uNorm * 3.8);

          // Uncoil chains toward the tensile axis as orientationOrder rises
          const radialFlatten = chain.isCrystalline
            ? 1 - 0.25 * align + 0.42 * meltFactor
            : 1 - 0.52 * align;

          // Thermal micro-Brownian wave (accelerates strongly above Tg & Tm)
          const tSpeed = 2.2 + thermal * 14;
          const waveX = Math.sin(tNow * tSpeed * chain.freq + i * 0.7 + chain.phase) * thermal * 0.55;
          const waveY = Math.cos(tNow * tSpeed * 1.15 + i * 0.9 + chain.phase) * thermal;
          const waveZ = Math.sin(tNow * tSpeed * 0.92 + i * 1.1 + chain.phase * 1.3) * thermal;

          let x = b.x * visualStretch + waveX;
          let y = b.y * neckProfile * radialFlatten + waveY;
          let z = b.z * neckProfile * radialFlatten + waveZ;

          // If fractured, cleanly snap specimen down the center & let ends recoil
          if (snap.isFractured) {
            if (b.x >= 0) x += fractureGap * 0.52;
            else x -= fractureGap * 0.52;
          }

          pts[i].set(x, y, z);

          // Set bead transform
          dummy.position.set(x, y, z);
          const sScale = chain.isCrystalline && meltFactor < 0.5 ? 1.06 : 0.94;
          dummy.scale.setScalar(sScale);
          dummy.rotation.set(0, 0, 0);
          dummy.updateMatrix();
          beadMesh.setMatrixAt(beadIdx, dummy.matrix);

          // Local bond stress color: peaks at necking center when strained
          const localCenterWeight = Math.exp(-uNorm * uNorm * 3.0);
          const localHeat = snap.stressHeat * (0.35 + 0.65 * localCenterWeight);
          colorScratch.copy(chain.isCrystalline ? crystalBaseColor : chainBaseColor);
          if (meltFactor > 0.5) {
            colorScratch.lerp(meltHotColor, 0.55);
          } else {
            colorScratch.lerp(stressHotColor, Math.min(0.95, localHeat * 0.95));
          }
          beadMesh.setColorAt(beadIdx, colorScratch);
          beadIdx++;
        }

        // Connect consecutive beads with bond cylinders (skip broken bonds across fracture plane!)
        for (let i = 0; i < beadsPerChain - 1; i++) {
          posA.copy(pts[i]);
          posB.copy(pts[i + 1]);
          const crossesCrack =
            snap.isFractured &&
            Math.sign(chain.basePoints[i].x) !== Math.sign(chain.basePoints[i + 1].x);

          const dist = posA.distanceTo(posB);
          if (crossesCrack || dist < 1e-4) {
            dummy.position.set(0, -999, 0);
            dummy.scale.setScalar(0.0001);
            dummy.updateMatrix();
          } else {
            mid.addVectors(posA, posB).multiplyScalar(0.5);
            dir.subVectors(posB, posA).normalize();
            quat.setFromUnitVectors(upVec, dir);
            dummy.position.copy(mid);
            dummy.quaternion.copy(quat);
            dummy.scale.set(1, dist, 1);
            dummy.updateMatrix();
          }
          bondMesh.setMatrixAt(bondIdx, dummy.matrix);

          const uNorm = (chain.basePoints[i].x + chain.basePoints[i + 1].x) / 5.2;
          const localHeat = snap.stressHeat * (0.35 + 0.65 * Math.exp(-uNorm * uNorm * 3.0));
          colorScratch.copy(chain.isCrystalline ? crystalBaseColor : chainBaseColor);
          if (meltFactor > 0.5) colorScratch.lerp(meltHotColor, 0.55);
          else colorScratch.lerp(stressHotColor, Math.min(0.95, localHeat * 0.95));
          bondMesh.setColorAt(bondIdx, colorScratch);
          bondIdx++;
        }
      }

      beadMesh.instanceMatrix.needsUpdate = true;
      if (beadMesh.instanceColor) beadMesh.instanceColor.needsUpdate = true;
      bondMesh.instanceMatrix.needsUpdate = true;
      if (bondMesh.instanceColor) bondMesh.instanceColor.needsUpdate = true;

      renderer.render(scene, camera);
    };

    animate();

    const handleResize = () => {
      if (!container) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    };
    const ro = new ResizeObserver(handleResize);
    ro.observe(container);

    return () => {
      cancelAnimationFrame(animId);
      ro.disconnect();
      controls.dispose();
      beadGeo.dispose();
      beadMat.dispose();
      bondGeo.dispose();
      bondMat.dispose();
      shellGeo.dispose();
      shellMat.dispose();
      gripMat.dispose();
      gripRingMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  const badge = STATE_BADGES[snapshot.state];

  return (
    <div className="relative w-full h-[390px] sm:h-[440px] rounded-2xl overflow-hidden border border-slate-800 bg-slate-950 shadow-xl">
      <div ref={containerRef} className="w-full h-full cursor-grab active:cursor-grabbing" />

      {/* Top-Left Live Physical State HUD */}
      <div className="pointer-events-none absolute top-3.5 left-3.5 flex flex-col gap-2 max-w-[85%]">
        <div className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-full text-xs font-bold border backdrop-blur ${badge.cls}`}>
          <span className="w-2 h-2 rounded-full bg-current animate-pulse" />
          {lang === 'zh' ? badge.zh : badge.en}
        </div>
        {snapshot.isFractured && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-rose-600/90 text-white shadow-lg w-fit">
            💥 {lang === 'zh' ? `样条已在 ${snapshot.fractureStrainPct.toFixed(1)}% 应变处拉断！` : `Specimen Fractured at ${snapshot.fractureStrainPct.toFixed(1)}% Strain!`}
          </div>
        )}
      </div>

      {/* Top-Right Molecular Legend HUD */}
      <div className="pointer-events-none absolute top-3.5 right-3.5 hidden sm:flex flex-col gap-1 bg-slate-900/80 backdrop-blur border border-slate-700/80 rounded-xl px-3 py-2 text-[11px] text-slate-300">
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: polymer.crystalColorHex }} />
          <span>{lang === 'zh' ? `规整结晶片晶（${Math.round(polymer.crystallinity * 100)}%）` : `Crystalline Lamellae (${Math.round(polymer.crystallinity * 100)}%)`}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: polymer.chainColorHex }} />
          <span>{lang === 'zh' ? '缠结无定形长链' : 'Amorphous Tie Chains'}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
          <span>{lang === 'zh' ? '高应力绷紧链段（变红）' : 'High Bond Tension (Red)'}</span>
        </div>
      </div>

      {/* Bottom Micro-Order Telemetry Bar */}
      <div className="pointer-events-none absolute bottom-3 left-3.5 right-3.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300 bg-slate-900/75 backdrop-blur border border-slate-800 rounded-xl px-3 py-1.5">
        <span>
          {lang === 'zh' ? '鼠标左键拖转 3D 视角 · 滚轮放大看分子链' : 'Drag to orbit 3D · Scroll to inspect chains'}
        </span>
        <div className="flex items-center gap-3 font-mono">
          <span>
            {lang === 'zh' ? '取向度' : 'Order'} P₂: <strong className="text-cyan-300">{snapshot.orientationOrder.toFixed(2)}</strong>
          </span>
          <span>
            {lang === 'zh' ? '热运动振幅' : 'Thermal'}: <strong className="text-amber-300">{(snapshot.thermalMotion * 100).toFixed(0)}</strong>
          </span>
          {snapshot.wlfLogAT !== null && (
            <span className="hidden md:inline">
              WLF log(aₜ): <strong className="text-emerald-300">{snapshot.wlfLogAT.toFixed(1)}</strong>
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
