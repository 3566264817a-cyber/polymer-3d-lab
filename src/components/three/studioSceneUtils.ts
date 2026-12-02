import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import type { CameraPreset, ViewportExportHandle } from '../../types';

export type { CameraPreset, ViewportExportHandle };

export interface DisposableResource {
  dispose: () => void;
}

/**
 * Recursively disposes geometries, materials, and texture maps inside an Object3D subtree.
 */
export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.geometry) {
      mesh.geometry.dispose();
    }
    const mat = (mesh as { material?: THREE.Material | THREE.Material[] }).material;
    if (mat) {
      const list = Array.isArray(mat) ? mat : [mat];
      for (const m of list) {
        const record = m as unknown as Record<string, unknown>;
        for (const key of Object.keys(record)) {
          const val = record[key];
          if (val instanceof THREE.Texture) {
            val.dispose();
          }
        }
        m.dispose();
      }
    }
    if (obj instanceof THREE.InstancedMesh) {
      obj.dispose();
    }
  });
}

/**
 * Creates a physical studio IBL environment map via RoomEnvironment + PMREMGenerator
 * so brushed metals, brass nozzles, and clearcoat polymer chains show realistic highlights.
 */
export function createStudioEnvironment(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  intensity = 0.46
): DisposableResource {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const roomEnv = new RoomEnvironment();
  const envRT = pmrem.fromScene(roomEnv, 0.04);
  scene.environment = envRT.texture;
  scene.environmentIntensity = intensity;
  roomEnv.dispose();
  pmrem.dispose();

  return {
    dispose: () => {
      if (scene.environment === envRT.texture) {
        scene.environment = null;
      }
      envRT.dispose();
    },
  };
}

/**
 * Adds a sleek Apple-Studio / Nature-Materials dark gradient dome backdrop and 3-point lab lighting.
 */
export function setupStudioAtmosphere(
  scene: THREE.Scene,
  options?: { warmAccent?: boolean }
): DisposableResource {
  const group = new THREE.Group();
  group.name = 'StudioAtmosphere';

  // Radial studio gradient sky-dome (deep obsidian sapphire with subtle overhead studio bounce)
  const domeGeo = new THREE.SphereGeometry(48, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTopColor: { value: new THREE.Color('#132038') },
      uMidColor: { value: new THREE.Color('#0a1120') },
      uBottomColor: { value: new THREE.Color('#050912') },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTopColor;
      uniform vec3 uMidColor;
      uniform vec3 uBottomColor;
      varying vec3 vWorldDir;
      void main() {
        float h = clamp(vWorldDir.y, -1.0, 1.0);
        vec3 col = h >= 0.0
          ? mix(uMidColor, uTopColor, pow(h, 0.7))
          : mix(uMidColor, uBottomColor, pow(-h, 0.65));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  dome.renderOrder = -10;
  group.add(dome);

  // Balanced 3-point scientific studio lighting (controlled highlights, zero white blowout)
  const hemi = new THREE.HemisphereLight('#b8d4f4', '#0b1220', 0.46);
  group.add(hemi);

  const keyLight = new THREE.DirectionalLight('#f1f5f9', 1.42);
  keyLight.position.set(5.5, 8.5, 6.5);
  group.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#38bdf8', 0.92);
  rimLight.position.set(-7.0, 4.0, -5.5);
  group.add(rimLight);

  const warmFill = new THREE.DirectionalLight(
    options?.warmAccent ? '#fb923c' : '#fed7aa',
    options?.warmAccent ? 0.65 : 0.48
  );
  warmFill.position.set(4.5, -1.0, -5.0);
  group.add(warmFill);

  scene.add(group);
  scene.fog = new THREE.FogExp2('#070d19', 0.018);

  return {
    dispose: () => {
      scene.remove(group);
      disposeObject3D(group);
    },
  };
}

export interface BloomComposerBundle {
  composer: EffectComposer;
  bloomPass: UnrealBloomPass;
  resize: (width: number, height: number) => void;
  render: () => void;
  dispose: () => void;
}

/**
 * Selective HDR post-processing pipeline: RenderPass + refined UnrealBloomPass + OutputPass.
 * High threshold ensures crisp non-blurry scenes where only high-stress bonds, sparks,
 * laser lines, and 250°C molten filaments emit a refined scientific halo.
 */
export function createBloomComposer(
  renderer: THREE.WebGLRenderer,
  scene: THREE.Scene,
  camera: THREE.Camera,
  width: number,
  height: number,
  opts?: { strength?: number; radius?: number; threshold?: number }
): BloomComposerBundle {
  const safeW = Math.max(1, Math.floor(width));
  const safeH = Math.max(1, Math.floor(height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  const renderTarget = new THREE.WebGLRenderTarget(
    Math.max(1, Math.floor(safeW * dpr)),
    Math.max(1, Math.floor(safeH * dpr)),
    {
      type: THREE.HalfFloatType,
    }
  );

  const composer = new EffectComposer(renderer, renderTarget);
  composer.setPixelRatio(dpr);
  composer.setSize(safeW, safeH);

  const renderPass = new RenderPass(scene, camera);
  const bloomPass = new UnrealBloomPass(
    new THREE.Vector2(safeW, safeH),
    opts?.strength ?? 0.2,
    opts?.radius ?? 0.3,
    opts?.threshold ?? 1.48
  );
  const outputPass = new OutputPass();

  composer.addPass(renderPass);
  composer.addPass(bloomPass);
  composer.addPass(outputPass);

  return {
    composer,
    bloomPass,
    resize: (w: number, h: number) => {
      const rw = Math.max(1, Math.floor(w));
      const rh = Math.max(1, Math.floor(h));
      composer.setSize(rw, rh);
      bloomPass.resolution.set(rw, rh);
    },
    render: () => {
      composer.render();
    },
    dispose: () => {
      renderPass.dispose();
      bloomPass.dispose();
      outputPass.dispose();
      composer.dispose();
      renderTarget.dispose();
    },
  };
}

/**
 * Generates a high-DPI procedural optical lab bench texture with metric vernier ruler
 * markings, subtle brushed metal grain, and Thorlabs-style M6 mounting grid.
 */
function createOpticalBenchTexture(): { map: THREE.CanvasTexture; alphaMap: THREE.CanvasTexture } {
  const w = 1536;
  const h = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // Dark matte-anodized graphite optical table base (zero glare)
  const bgGrad = ctx.createRadialGradient(w * 0.5, h * 0.5, 40, w * 0.5, h * 0.5, w * 0.55);
  bgGrad.addColorStop(0, '#0f1829');
  bgGrad.addColorStop(0.55, '#0a111f');
  bgGrad.addColorStop(1, '#060a14');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal brushed micro-streaks
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.035)';
  ctx.lineWidth = 1;
  for (let y = 0; y < h; y += 3) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Fine engineering millimeter grid (subtle, refined, never neon)
  const cx = w * 0.5;
  const cy = h * 0.5;
  const step = 48;
  ctx.strokeStyle = 'rgba(100, 140, 190, 0.11)';
  ctx.lineWidth = 1;
  for (let x = cx % step; x < w; x += step) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
    ctx.stroke();
  }
  for (let y = cy % step; y < h; y += step) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  // Optical breadboard precision mounting holes near outer rails
  ctx.fillStyle = 'rgba(6, 10, 18, 0.72)';
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.16)';
  ctx.lineWidth = 1.2;
  for (let gx = -12; gx <= 12; gx++) {
    for (const gy of [-7, -5, 5, 7]) {
      const px = cx + gx * step;
      const py = cy + gy * step;
      ctx.beginPath();
      ctx.arc(px, py, 4.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
  }

  // Centerline tensile axis reticle & precision millimeter vernier ruler
  const rulerY = cy + 120;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.36)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(w * 0.1, rulerY);
  ctx.lineTo(w * 0.9, rulerY);
  ctx.stroke();

  // Mirror ruler on back edge
  const backRulerY = cy - 120;
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.beginPath();
  ctx.moveTo(w * 0.1, backRulerY);
  ctx.lineTo(w * 0.9, backRulerY);
  ctx.stroke();

  ctx.font = '600 18px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const pxPerMm = 14.5;
  for (let mm = -40; mm <= 40; mm++) {
    const x = cx + mm * pxPerMm;
    if (x < w * 0.1 || x > w * 0.9) continue;
    const isMajor = mm % 10 === 0;
    const isMid = mm % 5 === 0;
    const tickLen = isMajor ? 22 : isMid ? 14 : 7;

    ctx.strokeStyle = isMajor
      ? 'rgba(125, 211, 252, 0.72)'
      : isMid
        ? 'rgba(148, 163, 184, 0.45)'
        : 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = isMajor ? 2 : 1.1;
    ctx.beginPath();
    ctx.moveTo(x, rulerY);
    ctx.lineTo(x, rulerY + tickLen);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x, backRulerY);
    ctx.lineTo(x, backRulerY - tickLen * 0.7);
    ctx.stroke();

    if (isMajor) {
      ctx.fillStyle = mm === 0 ? 'rgba(56, 189, 248, 0.92)' : 'rgba(186, 210, 236, 0.72)';
      const label = mm === 0 ? '0 mm' : `${mm > 0 ? '+' : ''}${mm}`;
      ctx.fillText(label, x, rulerY + 26);
    }
  }

  // Subtle gauge centerline crosshair
  ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
  ctx.setLineDash([6, 6]);
  ctx.beginPath();
  ctx.moveTo(cx, cy - 170);
  ctx.lineTo(cx, cy + 170);
  ctx.stroke();
  ctx.setLineDash([]);

  // Soft radial fade-out alpha mask so the lab stage dissolves organically into studio dark
  const alphaCanvas = document.createElement('canvas');
  alphaCanvas.width = 512;
  alphaCanvas.height = 512;
  const actx = alphaCanvas.getContext('2d')!;
  const aGrad = actx.createRadialGradient(256, 256, 95, 256, 256, 252);
  aGrad.addColorStop(0, '#ffffff');
  aGrad.addColorStop(0.68, '#e8e8e8');
  aGrad.addColorStop(0.88, '#555555');
  aGrad.addColorStop(1, '#000000');
  actx.fillStyle = aGrad;
  actx.fillRect(0, 0, 512, 512);

  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const alphaMap = new THREE.CanvasTexture(alphaCanvas);
  return { map, alphaMap };
}

export interface TensileOpticalStage {
  group: THREE.Group;
  updateGaugeMarkers: (halfSpan: number, stressRatio: number, isFractured: boolean) => void;
  dispose: () => void;
}

/**
 * Precision optical laboratory bench with engraved millimeter vernier scale,
 * dual brushed chrome linear guide rails, and laser extensometer beam markers.
 */
export function createTensileOpticalStage(stageY = -1.78): TensileOpticalStage {
  const group = new THREE.Group();
  group.name = 'TensileOpticalStage';

  const { map, alphaMap } = createOpticalBenchTexture();

  // Main matte-satin dark optical table plane (high roughness prevents bright specular washout)
  const benchGeo = new THREE.PlaneGeometry(18, 12);
  const benchMat = new THREE.MeshStandardMaterial({
    map,
    alphaMap,
    transparent: true,
    metalness: 0.18,
    roughness: 0.82,
  });
  const bench = new THREE.Mesh(benchGeo, benchMat);
  bench.rotation.x = -Math.PI / 2;
  bench.position.y = stageY;
  group.add(bench);

  // Dual precision machined gunmetal linear guide rails for grip carriages
  const railGeo = new THREE.CylinderGeometry(0.048, 0.048, 11.4, 20);
  railGeo.rotateZ(Math.PI / 2);
  const railMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    metalness: 0.78,
    roughness: 0.34,
  });

  const railBlockGeo = new THREE.BoxGeometry(0.32, 0.24, 0.28);
  const railBlockMat = new THREE.MeshStandardMaterial({
    color: '#1e293b',
    metalness: 0.65,
    roughness: 0.42,
  });

  for (const rz of [-1.05, 1.05]) {
    const rail = new THREE.Mesh(railGeo, railMat);
    rail.position.set(0, stageY + 0.18, rz);
    group.add(rail);

    for (const bx of [-5.6, 5.6]) {
      const endBlock = new THREE.Mesh(railBlockGeo, railBlockMat);
      endBlock.position.set(bx, stageY + 0.12, rz);
      group.add(endBlock);
    }
  }

  // Laser extensometer measurement lines (crisp, restrained scientific reticle)
  const laserMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#38bdf8').multiplyScalar(1.2),
    transparent: true,
    opacity: 0.42,
    toneMapped: false,
  });
  const laserLineGeo = new THREE.CylinderGeometry(0.0085, 0.0085, 2.25, 8);
  const leftLaser = new THREE.Mesh(laserLineGeo, laserMat);
  const rightLaser = new THREE.Mesh(laserLineGeo, laserMat);
  leftLaser.position.set(-2.5, stageY + 1.12, 0.92);
  rightLaser.position.set(2.5, stageY + 1.12, 0.92);
  group.add(leftLaser, rightLaser);

  // Horizontal span laser bridge along the bench front
  const spanGeo = new THREE.CylinderGeometry(0.0095, 0.0095, 1.0, 8);
  spanGeo.rotateZ(Math.PI / 2);
  const spanBeam = new THREE.Mesh(spanGeo, laserMat);
  spanBeam.position.set(0, stageY + 0.03, 0.92);
  group.add(spanBeam);

  // Glowing laser emitters sitting on the optical table
  const emitterGeo = new THREE.CylinderGeometry(0.055, 0.075, 0.08, 16);
  const emitterMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.72,
    roughness: 0.36,
  });
  const leftEmitter = new THREE.Mesh(emitterGeo, emitterMat);
  const rightEmitter = new THREE.Mesh(emitterGeo, emitterMat);
  leftEmitter.position.set(-2.5, stageY + 0.04, 0.92);
  rightEmitter.position.set(2.5, stageY + 0.04, 0.92);
  group.add(leftEmitter, rightEmitter);

  const cyanLaser = new THREE.Color('#38bdf8').multiplyScalar(1.25);
  const amberLaser = new THREE.Color('#fbbf24').multiplyScalar(1.38);
  const redLaser = new THREE.Color('#ff4d5a').multiplyScalar(1.6);

  return {
    group,
    updateGaugeMarkers: (halfSpan: number, stressRatio: number, isFractured: boolean) => {
      const clamped = Math.max(1.2, Math.min(5.2, halfSpan));
      leftLaser.position.x = -clamped;
      rightLaser.position.x = clamped;
      leftEmitter.position.x = -clamped;
      rightEmitter.position.x = clamped;
      spanBeam.scale.x = clamped * 2;

      if (isFractured) {
        laserMat.color.copy(redLaser);
        laserMat.opacity = 0.82;
      } else if (stressRatio > 0.65) {
        laserMat.color.copy(amberLaser).lerp(redLaser, (stressRatio - 0.65) / 0.35);
        laserMat.opacity = 0.75;
      } else {
        laserMat.color.copy(cyanLaser);
        laserMat.opacity = 0.55;
      }
    },
    dispose: () => {
      disposeObject3D(group);
    },
  };
}

/**
 * Procedural knurled CNC metal bump texture for precision tensile grips.
 */
function createKnurlTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, 256, 128);
  ctx.strokeStyle = '#d8d8d8';
  ctx.lineWidth = 2;
  for (let i = -128; i < 384; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 128, 128);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + 128, 0);
    ctx.lineTo(i, 128);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

export interface TensileGripRig {
  group: THREE.Group;
  setStatusColor: (stressRatio: number, isFractured: boolean) => void;
  dispose: () => void;
}

/**
 * Instron-class CNC-machined hydraulic tensile testing grip with knurled collar,
 * stainless hex bolts, recessed collet chuck, optical telemetry LED ring,
 * and linear guide-rail carriage saddle.
 */
export function createTensileGripAssembly(
  side: 'left' | 'right',
  stageY = -1.78
): TensileGripRig {
  const group = new THREE.Group();
  group.name = `TensileGrip_${side}`;

  const knurlMap = createKnurlTexture();

  const titaniumMat = new THREE.MeshStandardMaterial({
    color: '#475569',
    metalness: 0.78,
    roughness: 0.34,
  });
  const darkAnodizedMat = new THREE.MeshStandardMaterial({
    color: '#182234',
    metalness: 0.68,
    roughness: 0.4,
  });
  const knurlMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.74,
    roughness: 0.44,
    bumpMap: knurlMap,
    bumpScale: 0.04,
  });
  const chromeMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    metalness: 0.86,
    roughness: 0.24,
  });
  const ledRingMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: new THREE.Color('#38bdf8'),
    emissiveIntensity: 1.35,
    metalness: 0.2,
    roughness: 0.25,
    toneMapped: false,
  });

  // All local geometry built facing +X (specimen side is +X), then flipped for right grip
  const fixture = new THREE.Group();

  // Rear heavy hydraulic cylinder housing
  const rearHousing = new THREE.Mesh(
    new THREE.CylinderGeometry(1.18, 1.24, 0.56, 36),
    darkAnodizedMat
  );
  rearHousing.rotation.z = Math.PI / 2;
  rearHousing.position.x = -0.34;
  fixture.add(rearHousing);

  // Knurled grip adjustment collar
  const knurlCollar = new THREE.Mesh(
    new THREE.CylinderGeometry(1.26, 1.26, 0.24, 36),
    knurlMat
  );
  knurlCollar.rotation.z = Math.PI / 2;
  knurlCollar.position.x = -0.02;
  fixture.add(knurlCollar);

  // Chamfered brushed titanium front chuck face
  const frontBevel = new THREE.Mesh(
    new THREE.CylinderGeometry(1.06, 1.22, 0.22, 36),
    titaniumMat
  );
  frontBevel.rotation.z = Math.PI / 2;
  frontBevel.position.x = 0.21;
  fixture.add(frontBevel);

  // Recessed collet sleeve holding the polymer specimen cleanly
  const colletInner = new THREE.Mesh(
    new THREE.CylinderGeometry(0.96, 1.0, 0.14, 32, 1, true),
    chromeMat
  );
  colletInner.rotation.z = Math.PI / 2;
  colletInner.position.x = 0.34;
  fixture.add(colletInner);

  // 3 segmented precision hydraulic jaw clamps
  const jawGeo = new THREE.BoxGeometry(0.24, 0.16, 0.38);
  for (let j = 0; j < 3; j++) {
    const angle = (j * Math.PI * 2) / 3 + Math.PI / 6;
    const jaw = new THREE.Mesh(jawGeo, chromeMat);
    jaw.position.set(0.32, Math.cos(angle) * 0.98, Math.sin(angle) * 0.98);
    jaw.rotation.x = angle;
    fixture.add(jaw);
  }

  // 6 stainless hex bolts arrayed radially around the front face
  const boltGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.08, 6);
  boltGeo.rotateZ(Math.PI / 2);
  for (let b = 0; b < 6; b++) {
    const a = (b * Math.PI * 2) / 6;
    const bolt = new THREE.Mesh(boltGeo, chromeMat);
    bolt.position.set(0.30, Math.cos(a) * 1.11, Math.sin(a) * 1.11);
    fixture.add(bolt);
  }

  // Luminous status telemetry LED ring
  const ledRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.23, 0.028, 12, 48),
    ledRingMat
  );
  ledRing.rotation.y = Math.PI / 2;
  ledRing.position.x = 0.105;
  fixture.add(ledRing);

  // Rear chrome hydraulic piston rod extending outward
  const pistonRod = new THREE.Mesh(
    new THREE.CylinderGeometry(0.26, 0.26, 1.15, 24),
    chromeMat
  );
  pistonRod.rotation.z = Math.PI / 2;
  pistonRod.position.x = -1.16;
  fixture.add(pistonRod);

  // Structural stanchion & linear carriage saddle anchored down to the optical bench rails
  const saddleHeight = Math.abs(stageY) - 0.18;
  const stanchion = new THREE.Mesh(
    new THREE.BoxGeometry(0.46, saddleHeight, 0.74),
    darkAnodizedMat
  );
  stanchion.position.set(-0.28, -saddleHeight * 0.5 - 0.15, 0);
  fixture.add(stanchion);

  // Crossbar carriage bridging both linear rails (z = ±1.05)
  const crossBeam = new THREE.Mesh(
    new THREE.BoxGeometry(0.62, 0.22, 2.42),
    titaniumMat
  );
  crossBeam.position.set(-0.28, stageY + 0.22, 0);
  fixture.add(crossBeam);

  // Precision rail bearings wrapping the chrome rails
  const bearingGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.68, 16);
  bearingGeo.rotateZ(Math.PI / 2);
  for (const rz of [-1.05, 1.05]) {
    const bearing = new THREE.Mesh(bearingGeo, chromeMat);
    bearing.position.set(-0.28, stageY + 0.18, rz);
    fixture.add(bearing);
  }

  if (side === 'right') {
    fixture.rotation.y = Math.PI;
  }
  group.add(fixture);

  const cyanCol = new THREE.Color('#38bdf8');
  const amberCol = new THREE.Color('#f59e0b');
  const crimsonCol = new THREE.Color('#ff3b5c');

  return {
    group,
    setStatusColor: (stressRatio: number, isFractured: boolean) => {
      if (isFractured) {
        ledRingMat.color.copy(crimsonCol);
        ledRingMat.emissive.copy(crimsonCol);
        ledRingMat.emissiveIntensity = 1.85;
      } else if (stressRatio > 0.55) {
        const t = Math.min(1, (stressRatio - 0.55) / 0.45);
        ledRingMat.color.copy(amberCol).lerp(crimsonCol, t);
        ledRingMat.emissive.copy(ledRingMat.color);
        ledRingMat.emissiveIntensity = 1.4 + t * 0.4;
      } else {
        ledRingMat.color.copy(cyanCol);
        ledRingMat.emissive.copy(cyanCol);
        ledRingMat.emissiveIntensity = 1.3;
      }
    },
    dispose: () => {
      disposeObject3D(group);
    },
  };
}

/**
 * Smooth non-fighting camera preset interpolator for OrbitControls.
 */
export class CameraRigAnimator {
  private active = false;
  private elapsed = 0;
  private duration = 0.75;
  private startPos = new THREE.Vector3();
  private endPos = new THREE.Vector3();
  private startTarget = new THREE.Vector3();
  private endTarget = new THREE.Vector3();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private onUserStart: () => void;

  constructor(camera: THREE.PerspectiveCamera, controls: OrbitControls) {
    this.camera = camera;
    this.controls = controls;
    this.onUserStart = () => {
      this.active = false;
    };
    this.controls.addEventListener('start', this.onUserStart);
  }

  flyTo(position: THREE.Vector3, target: THREE.Vector3, durationSec = 0.72): void {
    this.startPos.copy(this.camera.position);
    this.endPos.copy(position);
    this.startTarget.copy(this.controls.target);
    this.endTarget.copy(target);
    this.elapsed = 0;
    this.duration = Math.max(0.1, durationSec);
    this.active = true;
  }

  update(dt: number): void {
    if (!this.active) return;
    this.elapsed += dt;
    const raw = Math.min(1, this.elapsed / this.duration);
    // Cubic ease-out
    const t = 1 - Math.pow(1 - raw, 3);
    this.camera.position.lerpVectors(this.startPos, this.endPos, t);
    this.controls.target.lerpVectors(this.startTarget, this.endTarget, t);
    if (raw >= 1) {
      this.active = false;
    }
  }

  dispose(): void {
    this.controls.removeEventListener('start', this.onUserStart);
  }
}

/**
 * Scientific high-contrast thermal colormap for FDM extruded filament segments.
 * Uses THREE.SRGBColorSpace so deep cobalt/violet/crimson/orange bands stay richly saturated
 * under physically-based linear lighting & ACESFilmic tone mapping (zero pastel blowout!).
 */
export function computeThermalFilamentColor(
  tempC: number,
  tgC: number,
  outColor: THREE.Color
): { glowBoost: number } {
  if (tempC >= 230) {
    const t = Math.min(1, (tempC - 230) / 45);
    outColor.setRGB(0.99, 0.52 + t * 0.28, 0.08 + t * 0.14, THREE.SRGBColorSpace);
    return { glowBoost: 1.55 + t * 0.4 };
  }
  if (tempC >= 180) {
    const t = (tempC - 180) / 50;
    outColor.setRGB(0.92 + t * 0.07, 0.18 + t * 0.34, 0.14 - t * 0.06, THREE.SRGBColorSpace);
    return { glowBoost: 0.95 + t * 0.55 };
  }
  const aboveTg = tempC - tgC;
  if (aboveTg >= 15) {
    const span = Math.max(25, 180 - (tgC + 15));
    const t = Math.min(1, (tempC - (tgC + 15)) / span);
    // Warm vivid magenta-plum -> hot coral crimson
    outColor.setRGB(0.68 + t * 0.24, 0.14 + t * 0.04, 0.62 - t * 0.48, THREE.SRGBColorSpace);
    return { glowBoost: 0.35 + t * 0.45 };
  }
  if (aboveTg >= -12) {
    const t = (aboveTg + 12) / 27;
    // Deep sapphire indigo -> violet transition right across Tg
    outColor.setRGB(0.18 + t * 0.5, 0.28 - t * 0.14, 0.85 - t * 0.23, THREE.SRGBColorSpace);
    return { glowBoost: 0.1 };
  }
  // Well below Tg: deep sculpted icy cobalt-sapphire blue (frozen rigid solid!)
  const coldT = Math.min(1, Math.max(0, (-12 - aboveTg) / 55));
  outColor.setRGB(0.08, 0.34 + (1 - coldT) * 0.12, 0.82 + coldT * 0.1, THREE.SRGBColorSpace);
  return { glowBoost: 0.0 };
}

/**
 * Creates canvas capture & 5-second WebM video export handlers backed by an active WebGL canvas.
 */
export function createViewportExporter(
  getCanvas: () => HTMLCanvasElement | null,
  renderFreshFrame: () => void
): ViewportExportHandle {
  return {
    capturePng: () => {
      const canvas = getCanvas();
      if (!canvas) return null;
      renderFreshFrame();
      try {
        return canvas.toDataURL('image/png');
      } catch {
        return null;
      }
    },
    recordWebm: async (durationMs = 5000) => {
      const canvas = getCanvas();
      if (!canvas || typeof canvas.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
        return null;
      }
      const stream = canvas.captureStream(30);
      const candidates = [
        'video/webm;codecs=vp9',
        'video/webm;codecs=vp8',
        'video/webm',
      ];
      const mimeType = candidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

      return new Promise<Blob | null>((resolve) => {
        const chunks: BlobPart[] = [];
        let recorder: MediaRecorder;
        try {
          recorder = mimeType
            ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 6_000_000 })
            : new MediaRecorder(stream);
        } catch {
          stream.getTracks().forEach((tr) => tr.stop());
          resolve(null);
          return;
        }

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };
        recorder.onerror = () => {
          stream.getTracks().forEach((tr) => tr.stop());
          resolve(null);
        };
        recorder.onstop = () => {
          stream.getTracks().forEach((tr) => tr.stop());
          resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
        };

        recorder.start(100);
        window.setTimeout(() => {
          if (recorder.state !== 'inactive') {
            recorder.stop();
          }
        }, Math.max(500, Math.min(15000, durationMs)));
      });
    },
  };
}
