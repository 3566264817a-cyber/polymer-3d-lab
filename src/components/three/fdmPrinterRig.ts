import * as THREE from 'three';
import { disposeObject3D } from './studioSceneUtils';

export interface FdmPrinterRigOptions {
  /** World X width of the printable PEI build plate (default 5.4) */
  bedWidth?: number;
  /** World Z depth of the printable PEI build plate (default 3.8) */
  bedDepth?: number;
}

export interface FdmRigUpdateParams {
  nozzleX: number;
  nozzleY: number;
  nozzleZ: number;
  extruding: boolean;
  nozzleTempC: number;
  bedTempC: number;
  chamberTempC: number;
  fanSpeedPct: number;
  dt: number;
}

export interface FdmPrinterRig {
  group: THREE.Group;
  update: (params: FdmRigUpdateParams) => void;
  dispose: () => void;
}

/**
 * Generates a Bambu-inspired textured gold-bronze PEI magnetic spring-steel plate texture
 * with micro-grain sparkle, 10mm laser grid, and crisp industrial coordinate ticks.
 */
function createPeiPlateTextures(): {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
} {
  const w = 1536;
  const h = 1080;

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const ctx = colorCanvas.getContext('2d')!;

  // Warm dark satin-gold PEI powder-coat base
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#3a2f1e');
  grad.addColorStop(0.5, '#473923');
  grad.addColorStop(1, '#312718');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Textured PEI granular powder speckle (deterministic pseudo-random)
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = 512;
  roughCanvas.height = 512;
  const rctx = roughCanvas.getContext('2d')!;
  rctx.fillStyle = '#7a7a7a';
  rctx.fillRect(0, 0, 512, 512);

  let seed = 13379;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 24000; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const bright = rand() > 0.5;
    ctx.fillStyle = bright ? 'rgba(234, 179, 8, 0.08)' : 'rgba(15, 10, 5, 0.12)';
    ctx.fillRect(x, y, 2.2, 2.2);
  }
  for (let i = 0; i < 16000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = Math.floor(85 + rand() * 115);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(x, y, 2, 2);
  }

  // Outer perimeter silkscreen border
  const padX = 74;
  const padY = 70;
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.42)';
  ctx.lineWidth = 3;
  ctx.strokeRect(padX, padY, w - padX * 2, h - padY * 2);

  // Fine 10mm engineering build grid
  const cols = 14;
  const rows = 10;
  const cellW = (w - padX * 2) / cols;
  const cellH = (h - padY * 2) / rows;

  for (let c = 1; c < cols; c++) {
    const x = padX + c * cellW;
    ctx.strokeStyle = c === cols / 2 ? 'rgba(251, 191, 36, 0.34)' : 'rgba(251, 191, 36, 0.14)';
    ctx.lineWidth = c === cols / 2 ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(x, padY);
    ctx.lineTo(x, h - padY);
    ctx.stroke();
  }
  for (let r = 1; r < rows; r++) {
    const y = padY + r * cellH;
    ctx.strokeStyle = r === rows / 2 ? 'rgba(251, 191, 36, 0.34)' : 'rgba(251, 191, 36, 0.14)';
    ctx.lineWidth = r === rows / 2 ? 2 : 1.2;
    ctx.beginPath();
    ctx.moveTo(padX, y);
    ctx.lineTo(w - padX, y);
    ctx.stroke();
  }

  // Center crosshair alignment marker
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.strokeStyle = 'rgba(253, 224, 71, 0.48)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(cx, cy, 24, 0, Math.PI * 2);
  ctx.stroke();

  // Industrial plate markings along the front edge
  ctx.fillStyle = 'rgba(253, 224, 71, 0.65)';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = 'left';
  ctx.fillText('TEXTURED PEI · MAGNETIC SPRING STEEL', padX + 6, h - 26);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(251, 146, 60, 0.72)';
  ctx.fillText('HEATBED 0–120°C  |  COREXY LAB', w - padX - 6, h - 26);

  // Coordinate ticks along top edge
  ctx.font = '600 17px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(253, 224, 71, 0.5)';
  for (let c = 0; c <= cols; c += 2) {
    const x = padX + c * cellW;
    ctx.fillText(`${c * 15}`, x, padY - 14);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 3);

  const bumpMap = new THREE.CanvasTexture(roughCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(5, 4);

  return { map, roughnessMap, bumpMap };
}

/**
 * Radial thermal glow texture overlaid smoothly on the heated PEI build plate.
 */
function createHeatGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(256, 256, 20, 256, 256, 250);
  g.addColorStop(0, 'rgba(255, 128, 36, 0.95)');
  g.addColorStop(0.55, 'rgba(234, 88, 12, 0.55)');
  g.addColorStop(0.85, 'rgba(180, 40, 10, 0.18)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 512, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds the procedural CoreXY 3D Printer Rig:
 * - Textured PEI magnetic heatbed with dynamic thermal glow
 * - Four-post anodized frame & dual chrome X/Y linear rods
 * - Moving Direct-Drive Toolhead with heatsink fins, glowing copper heater block,
 *   machined brass nozzle, molten tip bead, and spinning part-cooling fan + airflow cones
 * - Dynamic heated acrylic chamber enclosure that fades in when chamberTempC > 32°C
 */
export function createFdmPrinterRig(opts?: FdmPrinterRigOptions): FdmPrinterRig {
  const bedW = opts?.bedWidth ?? 5.6;
  const bedD = opts?.bedDepth ?? 4.0;
  const frameHalfX = bedW * 0.5 + 0.58;
  const frameHalfZ = bedD * 0.5 + 0.58;
  const frameHeight = 3.45;
  const baseFloorY = -0.66;

  const group = new THREE.Group();
  group.name = 'FdmPrinterRig';

  // Shared PBR Materials (refined machined metals — zero glare blowout!)
  const frameMat = new THREE.MeshStandardMaterial({
    color: '#1b2638',
    metalness: 0.68,
    roughness: 0.42,
  });
  const aluminumMat = new THREE.MeshStandardMaterial({
    color: '#64748b',
    metalness: 0.78,
    roughness: 0.34,
  });
  const chromeRodMat = new THREE.MeshStandardMaterial({
    color: '#94a3b8',
    metalness: 0.82,
    roughness: 0.28,
  });
  const darkStealthMat = new THREE.MeshStandardMaterial({
    color: '#0f172a',
    metalness: 0.5,
    roughness: 0.48,
  });
  const heatsinkMat = new THREE.MeshStandardMaterial({
    color: '#dc2626',
    metalness: 0.75,
    roughness: 0.32,
  });
  const brassNozzleMat = new THREE.MeshStandardMaterial({
    color: '#e5a422',
    metalness: 0.86,
    roughness: 0.26,
  });
  const heaterBlockMat = new THREE.MeshStandardMaterial({
    color: '#9a3412',
    emissive: new THREE.Color('#ff5500'),
    emissiveIntensity: 1.25,
    metalness: 0.68,
    roughness: 0.34,
    toneMapped: false,
  });
  const moltenTipMat = new THREE.MeshStandardMaterial({
    color: '#ff8a1f',
    emissive: new THREE.Color('#ff6a00'),
    emissiveIntensity: 1.8,
    roughness: 0.25,
    toneMapped: false,
  });
  const headLedMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    emissive: new THREE.Color('#38bdf8'),
    emissiveIntensity: 1.35,
    toneMapped: false,
  });

  // 1. Dark Studio Printer Plinth Base
  const plinth = new THREE.Mesh(
    new THREE.BoxGeometry(frameHalfX * 2 + 0.5, 0.22, frameHalfZ * 2 + 0.5),
    darkStealthMat
  );
  plinth.position.y = baseFloorY - 0.11;
  group.add(plinth);

  // Subtle floor shadow disc around printer base
  const benchPlate = new THREE.Mesh(
    new THREE.CylinderGeometry(6.8, 7.2, 0.04, 48),
    new THREE.MeshStandardMaterial({
      color: '#0c1424',
      metalness: 0.55,
      roughness: 0.48,
    })
  );
  benchPlate.position.y = baseFloorY - 0.24;
  group.add(benchPlate);

  // 2. Heated Build Plate Assembly (Top surface strictly at y = 0!)
  const peiTex = createPeiPlateTextures();
  const peiMat = new THREE.MeshStandardMaterial({
    map: peiTex.map,
    roughnessMap: peiTex.roughnessMap,
    bumpMap: peiTex.bumpMap,
    bumpScale: 0.012,
    metalness: 0.62,
    roughness: 0.44,
  });

  // Thin magnetic PEI spring-steel top sheet (y: -0.025 .. 0.0)
  const peiSheet = new THREE.Mesh(new THREE.BoxGeometry(bedW, 0.025, bedD), peiMat);
  peiSheet.position.y = -0.0125;
  group.add(peiSheet);

  // Front magnetic handle tab (signature Bambu PEI plate detail!)
  const handleTab = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.024, 0.22), peiMat);
  handleTab.position.set(0, -0.0125, bedD * 0.5 + 0.105);
  group.add(handleTab);

  // Aluminum heated bed chassis beneath PEI sheet
  const bedChassis = new THREE.Mesh(
    new THREE.BoxGeometry(bedW + 0.14, 0.16, bedD + 0.14),
    frameMat
  );
  bedChassis.position.y = -0.105;
  group.add(bedChassis);

  // Bed perimeter glowing thermal status bar
  const bedGlowStripMat = new THREE.MeshStandardMaterial({
    color: '#fb923c',
    emissive: new THREE.Color('#ff5e14'),
    emissiveIntensity: 0.6,
    toneMapped: false,
  });
  const frontBedStrip = new THREE.Mesh(
    new THREE.BoxGeometry(bedW * 0.72, 0.032, 0.03),
    bedGlowStripMat
  );
  frontBedStrip.position.set(0, -0.11, bedD * 0.5 + 0.08);
  group.add(frontBedStrip);

  // Dynamic surface heat glow overlay right above PEI sheet (NormalBlending = warm tint, zero white wash)
  const heatGlowTex = createHeatGlowTexture();
  const bedHeatOverlayMat = new THREE.MeshBasicMaterial({
    map: heatGlowTex,
    transparent: true,
    opacity: 0.18,
    depthWrite: false,
  });
  const bedHeatOverlay = new THREE.Mesh(
    new THREE.PlaneGeometry(bedW * 0.94, bedD * 0.92),
    bedHeatOverlayMat
  );
  bedHeatOverlay.rotation.x = -Math.PI / 2;
  bedHeatOverlay.position.y = 0.004;
  group.add(bedHeatOverlay);

  // 4 corner spring-loaded silicone leveling pillars connecting bed to plinth
  const pillarGeo = new THREE.CylinderGeometry(0.11, 0.13, Math.abs(baseFloorY) - 0.18, 16);
  const siliconeMat = new THREE.MeshStandardMaterial({
    color: '#c2410c',
    metalness: 0.15,
    roughness: 0.65,
  });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const pillar = new THREE.Mesh(pillarGeo, siliconeMat);
      pillar.position.set(
        sx * (bedW * 0.44),
        (baseFloorY - 0.18) * 0.5,
        sz * (bedD * 0.42)
      );
      group.add(pillar);
    }
  }

  // 3. CoreXY Outer Structural Frame (4 corner extrusion posts + top beams + Y side rails)
  const postGeo = new THREE.BoxGeometry(0.16, frameHeight, 0.16);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const post = new THREE.Mesh(postGeo, frameMat);
      post.position.set(sx * frameHalfX, baseFloorY + frameHeight * 0.5, sz * frameHalfZ);
      group.add(post);
    }
  }

  const topY = baseFloorY + frameHeight - 0.08;
  // Top X crossbeams (back & front slim profile so camera sees unobstructed print!)
  const topBeamXGeo = new THREE.BoxGeometry(frameHalfX * 2 + 0.16, 0.13, 0.14);
  for (const sz of [-1, 1]) {
    const beam = new THREE.Mesh(topBeamXGeo, frameMat);
    beam.position.set(0, topY, sz * frameHalfZ);
    group.add(beam);
  }
  const topBeamZGeo = new THREE.BoxGeometry(0.14, 0.13, frameHalfZ * 2 + 0.16);
  for (const sx of [-1, 1]) {
    const beam = new THREE.Mesh(topBeamZGeo, frameMat);
    beam.position.set(sx * frameHalfX, topY, 0);
    group.add(beam);
  }

  // Dual vertical Z-leadscrews at back corners
  const zScrewGeo = new THREE.CylinderGeometry(0.036, 0.036, frameHeight - 0.2, 12);
  for (const sx of [-1, 1]) {
    const screw = new THREE.Mesh(zScrewGeo, chromeRodMat);
    screw.position.set(sx * (frameHalfX - 0.24), baseFloorY + frameHeight * 0.5, -frameHalfZ + 0.24);
    group.add(screw);
  }

  // 4. Moving Gantry Bridge (tracks nozzle Y and Z smoothly!)
  const gantryBridge = new THREE.Group();
  gantryBridge.name = 'GantryBridge';

  // Side Y-rails mounted near the gantry elevation (we move the whole X-gantry vertically with nozzleY
  // like a Voron/CoreXY flying gantry so the toolhead never floats disconnected!)
  const flyingSideRailGeo = new THREE.CylinderGeometry(0.035, 0.035, frameHalfZ * 2 - 0.2, 14);
  flyingSideRailGeo.rotateX(Math.PI / 2);
  const flyingFrameGroup = new THREE.Group();
  for (const sx of [-1, 1]) {
    const yRod = new THREE.Mesh(flyingSideRailGeo, chromeRodMat);
    yRod.position.set(sx * (frameHalfX - 0.16), 0.72, 0);
    flyingFrameGroup.add(yRod);
  }
  group.add(flyingFrameGroup);

  // Dual horizontal carbon-chrome X rods spanning left-to-right across the bridge
  const xRodGeo = new THREE.CylinderGeometry(0.04, 0.04, frameHalfX * 2 - 0.28, 16);
  xRodGeo.rotateZ(Math.PI / 2);
  const xRodUpper = new THREE.Mesh(xRodGeo, chromeRodMat);
  xRodUpper.position.set(0, 0.86, -0.08);
  const xRodLower = new THREE.Mesh(xRodGeo, chromeRodMat);
  xRodLower.position.set(0, 0.58, -0.08);
  gantryBridge.add(xRodUpper, xRodLower);

  // Left & Right Y-end-trucks riding on the Y rails
  const truckGeo = new THREE.BoxGeometry(0.24, 0.42, 0.36);
  for (const sx of [-1, 1]) {
    const truck = new THREE.Mesh(truckGeo, aluminumMat);
    truck.position.set(sx * (frameHalfX - 0.16), 0.72, -0.06);
    gantryBridge.add(truck);
  }

  flyingFrameGroup.add(gantryBridge);

  // 5. Direct-Drive Extruder Toolhead (local origin (0,0,0) = exact brass nozzle tip!)
  const toolhead = new THREE.Group();
  toolhead.name = 'ExtruderToolhead';

  // Machined brass nozzle cone (tip at y = 0.0)
  const nozzleCone = new THREE.Mesh(
    new THREE.ConeGeometry(0.075, 0.16, 6),
    brassNozzleMat
  );
  nozzleCone.rotation.x = Math.PI;
  nozzleCone.position.y = 0.08;
  toolhead.add(nozzleCone);

  const nozzleHex = new THREE.Mesh(
    new THREE.CylinderGeometry(0.085, 0.085, 0.06, 6),
    brassNozzleMat
  );
  nozzleHex.position.y = 0.175;
  toolhead.add(nozzleHex);

  // Glowing molten extrusion bead droplet right at tip (y = 0.01)
  const moltenBead = new THREE.Mesh(new THREE.SphereGeometry(0.048, 12, 10), moltenTipMat);
  moltenBead.position.y = 0.012;
  toolhead.add(moltenBead);

  // Glowing hotend heater block (y = 0.20 .. 0.35)
  const heaterBlock = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.15, 0.24), heaterBlockMat);
  heaterBlock.position.y = 0.275;
  toolhead.add(heaterBlock);

  // Titanium heatbreak throat
  const throat = new THREE.Mesh(
    new THREE.CylinderGeometry(0.042, 0.042, 0.1, 12),
    chromeRodMat
  );
  throat.position.y = 0.39;
  toolhead.add(throat);

  // Anodized crimson finned aluminum heatsink (6 stacked fins!)
  const finGeo = new THREE.CylinderGeometry(0.145, 0.145, 0.022, 20);
  for (let f = 0; f < 6; f++) {
    const fin = new THREE.Mesh(finGeo, heatsinkMat);
    fin.position.y = 0.44 + f * 0.048;
    toolhead.add(fin);
  }
  const heatsinkCore = new THREE.Mesh(
    new THREE.CylinderGeometry(0.068, 0.068, 0.3, 14),
    aluminumMat
  );
  heatsinkCore.position.y = 0.56;
  toolhead.add(heatsinkCore);

  // Sleek stealth direct-drive extruder shroud behind & above heatsink
  const shroudBody = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.62, 0.44), darkStealthMat);
  shroudBody.position.set(0, 0.78, -0.14);
  toolhead.add(shroudBody);

  // Brushed aluminum upper accent faceplate + glowing telemetry LED bar
  const facePlate = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.24, 0.04), aluminumMat);
  facePlate.position.set(0, 0.92, 0.085);
  toolhead.add(facePlate);

  const ledStrip = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.032, 0.03), headLedMat);
  ledStrip.position.set(0, 0.92, 0.11);
  toolhead.add(ledStrip);

  // Dual part-cooling fan ducts angled down toward nozzle tip
  const ductMat = new THREE.MeshStandardMaterial({
    color: '#334155',
    metalness: 0.6,
    roughness: 0.38,
  });
  for (const sx of [-1, 1]) {
    const duct = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.36, 0.22), ductMat);
    duct.position.set(sx * 0.27, 0.35, 0.03);
    duct.rotation.z = sx * 0.32;
    toolhead.add(duct);
  }

  // Spinning visible part-cooling impeller on front-left of shroud
  const fanGroup = new THREE.Group();
  fanGroup.position.set(0, 0.66, 0.11);
  const fanRing = new THREE.Mesh(
    new THREE.TorusGeometry(0.11, 0.018, 10, 24),
    aluminumMat
  );
  fanGroup.add(fanRing);
  const fanRotor = new THREE.Group();
  const bladeGeo = new THREE.BoxGeometry(0.032, 0.17, 0.012);
  const bladeMat = new THREE.MeshStandardMaterial({
    color: '#38bdf8',
    metalness: 0.4,
    roughness: 0.3,
  });
  for (let b = 0; b < 5; b++) {
    const blade = new THREE.Mesh(bladeGeo, bladeMat);
    blade.rotation.z = (b * Math.PI * 2) / 5;
    fanRotor.add(blade);
  }
  fanGroup.add(fanRotor);
  toolhead.add(fanGroup);

  // Translucent cyan airflow cones blowing from the cooling ducts (NormalBlending = subtle breeze, zero white flare!)
  const airflowMat = new THREE.MeshBasicMaterial({
    color: '#38bdf8',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const airflowGroup = new THREE.Group();
  const airConeGeo = new THREE.ConeGeometry(0.16, 0.44, 14, 1, true);
  for (const sx of [-1, 1]) {
    const cone = new THREE.Mesh(airConeGeo, airflowMat);
    cone.position.set(sx * 0.16, 0.12, 0.02);
    cone.rotation.z = -sx * 0.56;
    airflowGroup.add(cone);
  }
  toolhead.add(airflowGroup);

  // Top PTFE filament guide tube stub
  const ptfeMat = new THREE.MeshStandardMaterial({
    color: '#cbd5e1',
    transparent: true,
    opacity: 0.55,
    roughness: 0.25,
  });
  const ptfeTube = new THREE.Mesh(
    new THREE.CylinderGeometry(0.034, 0.034, 0.45, 10),
    ptfeMat
  );
  ptfeTube.position.set(0, 1.3, -0.06);
  toolhead.add(ptfeTube);

  gantryBridge.add(toolhead);

  // 6. Toggleable Heated Acrylic Chamber Enclosure (ultra-clear crystal glass, zero yellow haze!)
  const enclosureGroup = new THREE.Group();
  enclosureGroup.name = 'HeatedChamberEnclosure';

  const glassMat = new THREE.MeshStandardMaterial({
    color: '#fde68a',
    transparent: true,
    opacity: 0.0,
    roughness: 0.22,
    metalness: 0.1,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const panelH = frameHeight - 0.16;
  const panelY = baseFloorY + panelH * 0.5 + 0.08;
  // Left, right, back translucent acrylic panels (front stays extra clear so print is 100% sharp)
  const sidePanelGeo = new THREE.PlaneGeometry(frameHalfZ * 2 - 0.14, panelH);
  for (const sx of [-1, 1]) {
    const panel = new THREE.Mesh(sidePanelGeo, glassMat);
    panel.position.set(sx * frameHalfX, panelY, 0);
    panel.rotation.y = Math.PI / 2;
    enclosureGroup.add(panel);
  }
  const backPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(frameHalfX * 2 - 0.14, panelH),
    glassMat
  );
  backPanel.position.set(0, panelY, -frameHalfZ);
  enclosureGroup.add(backPanel);

  // Chamber warm heater glow rails along the inner left/right vertical posts
  const chamberHeaterMat = new THREE.MeshStandardMaterial({
    color: '#fb923c',
    emissive: new THREE.Color('#f97316'),
    emissiveIntensity: 0.0,
    transparent: true,
    opacity: 0.0,
    toneMapped: false,
  });
  const heaterStripGeo = new THREE.BoxGeometry(0.045, panelH * 0.72, 0.045);
  for (const sx of [-1, 1]) {
    const strip = new THREE.Mesh(heaterStripGeo, chamberHeaterMat);
    strip.position.set(sx * (frameHalfX - 0.11), panelY, -frameHalfZ + 0.12);
    enclosureGroup.add(strip);
  }

  group.add(enclosureGroup);

  const coolNozzleCol = new THREE.Color('#78350f');
  const hotNozzleCol = new THREE.Color('#ff5a00');
  const whiteHotNozzleCol = new THREE.Color('#ffaa2b');

  return {
    group,
    update: (p: FdmRigUpdateParams) => {
      // Position flying gantry smoothly at current nozzle elevation (clamp slightly above bed)
      const safeY = Math.max(0.02, Math.min(2.4, p.nozzleY));
      const safeX = Math.max(-bedW * 0.48, Math.min(bedW * 0.48, p.nozzleX));
      const safeZ = Math.max(-bedD * 0.48, Math.min(bedD * 0.48, p.nozzleZ));

      flyingFrameGroup.position.y = safeY;
      gantryBridge.position.z = safeZ;
      toolhead.position.x = safeX;

      // Hotend heater block glow proportional to nozzleTempC (170°C .. 280°C)
      const hotRatio = Math.max(0, Math.min(1, (p.nozzleTempC - 150) / 130));
      heaterBlockMat.emissive.copy(coolNozzleCol).lerp(hotNozzleCol, hotRatio);
      if (hotRatio > 0.7) {
        heaterBlockMat.emissive.lerp(whiteHotNozzleCol, (hotRatio - 0.7) / 0.3);
      }
      heaterBlockMat.emissiveIntensity = 0.25 + hotRatio * 1.35;

      // Molten bead at nozzle tip pulses while actively extruding
      moltenBead.visible = p.extruding;
      if (p.extruding) {
        const pulse = 0.92 + 0.14 * Math.sin(performance.now() * 0.018);
        moltenBead.scale.setScalar(pulse);
        moltenTipMat.emissiveIntensity = 1.45 + hotRatio * 0.55;
      }

      // Heated PEI bed thermal radiance (subtle warm glow — preserves crisp PEI grid!)
      const bedRatio = Math.max(0, Math.min(1, (p.bedTempC - 28) / 88));
      bedHeatOverlayMat.opacity = bedRatio * 0.2;
      bedGlowStripMat.emissiveIntensity = 0.1 + bedRatio * 1.45;

      // Part-cooling fan spin + crisp subtle cool-blue breeze cones
      const fanRatio = Math.max(0, Math.min(1, p.fanSpeedPct / 100));
      fanRotor.rotation.z -= p.dt * fanRatio * 26;
      airflowGroup.visible = fanRatio > 0.04;
      airflowMat.opacity = fanRatio * 0.12;

      // Heated chamber enclosure smoothly materializes when chamberTempC > 32°C (ultra-clear <= 0.045 opacity)
      const enclRatio = Math.max(0, Math.min(1, (p.chamberTempC - 32) / 38));
      enclosureGroup.visible = enclRatio > 0.02;
      glassMat.opacity = enclRatio * 0.042;
      chamberHeaterMat.opacity = enclRatio * 0.68;
      chamberHeaterMat.emissiveIntensity = enclRatio * 1.42;
    },
    dispose: () => {
      disposeObject3D(group);
    },
  };
}
