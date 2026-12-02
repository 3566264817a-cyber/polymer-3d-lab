import { POLYMERS } from '../data/polymers';
import {
  PhysicalState,
  PolymerSpec,
  VerletFractureEvent,
  VerletStepParams,
  VerletTelemetry,
} from '../types';
import {
  classifyPhysicalState,
  computeFractureStrainPct,
  computeModulusMPa,
  computeWlfLogAT,
  evaluateStressMPa,
} from './polymerPhysics';

const CHAIN_COUNT = 28;
const BEADS_PER_CHAIN = 26;
const TOTAL_BEADS = CHAIN_COUNT * BEADS_PER_CHAIN; // 728
const BONDS_PER_CHAIN = BEADS_PER_CHAIN - 1; // 25
const TOTAL_BONDS = CHAIN_COUNT * BONDS_PER_CHAIN; // 700
const REST_HALF_SPAN = 2.6;
const MAX_SPECIMEN_RADIUS = 1.02;
const MAX_CROSS_LINKS = 160;
const MAX_FORCE = 240;
const MAX_VELOCITY = 24;
const MAX_POS_BOUND = 48;

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, x))));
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

/**
 * Real-time 3D coarse-grained bead-spring Verlet/Langevin dynamics engine.
 * Features zero-GC TypedArray buffers, crystalline lamella pinning (melting at T >= Tm),
 * temperature-driven Langevin thermal noise (Tg/WLF scaled), inter-chain tie couplings,
 * excluded-volume repulsion, and progressive bond scission with elastic recoil.
 */
export class VerletPolymerEngine {
  readonly chainCount = CHAIN_COUNT;
  readonly beadsPerChain = BEADS_PER_CHAIN;
  readonly totalBeads = TOTAL_BEADS;
  readonly totalBonds = TOTAL_BONDS;

  readonly positions = new Float32Array(TOTAL_BEADS * 3);
  readonly velocities = new Float32Array(TOTAL_BEADS * 3);
  readonly forces = new Float32Array(TOTAL_BEADS * 3);
  readonly restPositions = new Float32Array(TOTAL_BEADS * 3);
  readonly crystalClusterCenter = new Float32Array(TOTAL_BEADS * 3);

  readonly bondIndices = new Uint16Array(TOTAL_BONDS * 2);
  readonly bondRestLen = new Float32Array(TOTAL_BONDS);
  readonly bondWeakness = new Float32Array(TOTAL_BONDS);
  readonly bondIntact = new Uint8Array(TOTAL_BONDS); // 1 intact, 0 broken
  readonly bondStress = new Float32Array(TOTAL_BONDS);

  readonly beadIsCrystalline = new Uint8Array(TOTAL_BEADS);
  readonly beadStress = new Float32Array(TOTAL_BEADS);
  readonly beadPinSide = new Int8Array(TOTAL_BEADS); // -1 left grip, +1 right grip, 0 free
  readonly beadRestRadius = new Float32Array(TOTAL_BEADS);

  // Inter-chain physical entanglements & crystal-to-tie crosslinks
  private readonly linkA = new Uint16Array(MAX_CROSS_LINKS);
  private readonly linkB = new Uint16Array(MAX_CROSS_LINKS);
  private readonly linkRestLen = new Float32Array(MAX_CROSS_LINKS);
  private readonly linkIsCrystal = new Uint8Array(MAX_CROSS_LINKS);
  private readonly linkIntact = new Uint8Array(MAX_CROSS_LINKS);
  private linkCount = 0;

  // Spatial hash buckets for fast O(N) inter-chain excluded-volume repulsion
  private static readonly HASH_SIZE = 256;
  private readonly cellHead = new Int16Array(VerletPolymerEngine.HASH_SIZE);
  private readonly beadNext = new Int16Array(TOTAL_BEADS);

  private polymer: PolymerSpec;
  private crystalChainCount = 0;
  private currentHalfSpan = REST_HALF_SPAN;
  private currentStrainPct = 0;
  private currentTempC = 25;
  private crystalIntactRatio = 1;
  private fractureBurstCount = 0;
  private lastIsFractured = false;
  private rngState = 0x9e3779b9;

  private pendingFractures: VerletFractureEvent[] = [];
  private consumedFractures: VerletFractureEvent[] = [];
  private telemetry: VerletTelemetry;

  constructor(polymer: PolymerSpec = POLYMERS.pla) {
    this.polymer = polymer;
    // Pre-populate static backbone bond index topology once
    let bIdx = 0;
    for (let c = 0; c < CHAIN_COUNT; c++) {
      const base = c * BEADS_PER_CHAIN;
      for (let i = 0; i < BONDS_PER_CHAIN; i++) {
        this.bondIndices[bIdx * 2] = base + i;
        this.bondIndices[bIdx * 2 + 1] = base + i + 1;
        bIdx++;
      }
    }
    this.telemetry = this.createInitialTelemetry();
    this.reset(polymer);
  }

  private createInitialTelemetry(): VerletTelemetry {
    return {
      brokenBondCount: 0,
      totalBondCount: TOTAL_BONDS,
      brokenRatio: 0,
      liveStressMPa: 0,
      orientationP2: 0.15,
      neckRadiusRatio: 1,
      crystalIntactRatio: 1,
      isFractured: false,
      fractureBurstCount: 0,
      currentStrainPct: 0,
      modulusMPa: this.polymer.roomModulusMPa,
      state: classifyPhysicalState(this.polymer, 25),
      leftGripX: -REST_HALF_SPAN,
      rightGripX: REST_HALF_SPAN,
      maxBondStretchRatio: 1,
      wlfLogAT: computeWlfLogAT(this.polymer, 25),
    };
  }

  private fastRandSigned(): number {
    let x = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x;
    return ((x >>> 0) / 4294967295) * 2 - 1;
  }

  setPolymer(polymer: PolymerSpec): void {
    if (this.polymer.id !== polymer.id) {
      this.reset(polymer);
    } else {
      this.polymer = polymer;
    }
  }

  reset(polymer?: PolymerSpec): void {
    if (polymer) {
      this.polymer = polymer;
    }

    const seedCode = this.polymer.id
      .split('')
      .reduce((acc, ch) => (acc * 31 + ch.charCodeAt(0)) | 0, 202612);
    const rand = mulberry32(seedCode);
    this.rngState = (seedCode ^ 0x517cc1b7) || 1234567;

    this.crystalChainCount =
      this.polymer.crystallinity >= 0.05
        ? Math.min(20, Math.max(1, Math.round(CHAIN_COUNT * this.polymer.crystallinity)))
        : 0;

    this.currentHalfSpan = REST_HALF_SPAN;
    this.currentStrainPct = 0;
    this.fractureBurstCount = 0;
    this.lastIsFractured = false;
    this.pendingFractures.length = 0;
    this.consumedFractures.length = 0;

    this.velocities.fill(0);
    this.forces.fill(0);
    this.beadStress.fill(0);
    this.bondStress.fill(0);
    this.bondIntact.fill(1);
    this.beadIsCrystalline.fill(0);
    this.beadPinSide.fill(0);

    // 1. Folded crystalline lamella chains
    for (let c = 0; c < this.crystalChainCount; c++) {
      const clusterSlot = (c % 3) - 1; // -1, 0, +1
      const clusterX = clusterSlot * 1.38 + (rand() - 0.5) * 0.28;
      const baseY = (rand() - 0.5) * 1.18;
      const baseZ = (rand() - 0.5) * 1.12;
      const foldAmp = 0.22 + rand() * 0.14;
      const zTwist = rand() * Math.PI * 2;
      const folds = 4;

      for (let i = 0; i < BEADS_PER_CHAIN; i++) {
        const idx = c * BEADS_PER_CHAIN + i;
        const u = i / (BEADS_PER_CHAIN - 1);
        const stemPhase = u * folds * Math.PI;
        const x = clusterX + (u - 0.5) * 1.48 + Math.sin(stemPhase) * 0.07;
        let y = baseY + Math.cos(stemPhase) * foldAmp;
        let z = baseZ + Math.sin(u * Math.PI * 2 + zTwist) * 0.14;

        const rad = Math.hypot(y, z);
        if (rad > MAX_SPECIMEN_RADIUS * 0.92) {
          const s = (MAX_SPECIMEN_RADIUS * 0.92) / rad;
          y *= s;
          z *= s;
        }

        this.setRestBead(idx, x, y, z, 1, 0, clusterX, baseY, baseZ);
      }
    }

    // 2. Amorphous entangled tie-chains spanning left-to-right grips
    for (let c = this.crystalChainCount; c < CHAIN_COUNT; c++) {
      const startY = (rand() - 0.5) * 1.38;
      const startZ = (rand() - 0.5) * 1.38;
      const w1 = 2.1 + rand() * 2.4;
      const w2 = 2.4 + rand() * 2.8;
      const p1 = rand() * Math.PI * 2;
      const p2 = rand() * Math.PI * 2;
      const ampY = 0.28 + rand() * 0.34;
      const ampZ = 0.28 + rand() * 0.34;

      for (let i = 0; i < BEADS_PER_CHAIN; i++) {
        const idx = c * BEADS_PER_CHAIN + i;
        const u = i / (BEADS_PER_CHAIN - 1);
        const endTaper = Math.sin(u * Math.PI);
        const x = (u - 0.5) * (REST_HALF_SPAN * 2) + Math.sin(u * Math.PI * w1 + p1) * 0.15 * endTaper;
        let y = startY * (1 - 0.22 * u) + Math.sin(u * Math.PI * w1 + p1) * ampY;
        let z = startZ * (1 - 0.22 * u) + Math.cos(u * Math.PI * w2 + p2) * ampZ;

        const rad = Math.hypot(y, z);
        if (rad > MAX_SPECIMEN_RADIUS * 0.94) {
          const s = (MAX_SPECIMEN_RADIUS * 0.94) / rad;
          y *= s;
          z *= s;
        }

        const pin = i === 0 ? -1 : i === BEADS_PER_CHAIN - 1 ? 1 : 0;
        this.setRestBead(idx, x, y, z, 0, pin, 0, 0, 0);
      }
    }

    // 3. Rest bond lengths & spatial quenched disorder (slight stress concentration near center)
    for (let b = 0; b < TOTAL_BONDS; b++) {
      const a = this.bondIndices[b * 2];
      const d = this.bondIndices[b * 2 + 1];
      const dx = this.restPositions[d * 3] - this.restPositions[a * 3];
      const dy = this.restPositions[d * 3 + 1] - this.restPositions[a * 3 + 1];
      const dz = this.restPositions[d * 3 + 2] - this.restPositions[a * 3 + 2];
      const len = Math.max(0.08, Math.hypot(dx, dy, dz));
      this.bondRestLen[b] = len;

      const midX = 0.5 * (this.restPositions[a * 3] + this.restPositions[d * 3]);
      // Gauge section bonds (|midX| < 1.25) nucleate realistic necking/crazing failure near center;
      // outer dogbone grip-tab bonds (localIdx <= 3 or >= 21) are clamped tabs and never tear off the jaws.
      const localIdx = b % BONDS_PER_CHAIN;
      const isGripTab = localIdx <= 3 || localIdx >= BONDS_PER_CHAIN - 4;
      const gripCollarBoost = isGripTab ? 4.5 : 1.0 + 0.35 * Math.min(1, Math.abs(midX) / 1.5);
      const centerBias = 1 - 0.1 * Math.exp(-(midX * midX) / 0.35);
      this.bondWeakness[b] = centerBias * gripCollarBoost * (0.94 + rand() * 0.12);
    }

    // 4. Build inter-chain tie-couplings & crystal-to-tie crosslinks
    this.buildCrossLinks(rand);

    this.crystalIntactRatio = this.crystalChainCount > 0 ? 1 : 0;
    this.telemetry = this.computeTelemetry(this.currentTempC, 0);
  }

  private setRestBead(
    idx: number,
    x: number,
    y: number,
    z: number,
    isCryst: number,
    pinSide: number,
    cx: number,
    cy: number,
    cz: number
  ): void {
    const o = idx * 3;
    this.positions[o] = x;
    this.positions[o + 1] = y;
    this.positions[o + 2] = z;
    this.restPositions[o] = x;
    this.restPositions[o + 1] = y;
    this.restPositions[o + 2] = z;
    this.crystalClusterCenter[o] = cx;
    this.crystalClusterCenter[o + 1] = cy;
    this.crystalClusterCenter[o + 2] = cz;
    this.beadIsCrystalline[idx] = isCryst;
    this.beadPinSide[idx] = pinSide;
    this.beadRestRadius[idx] = Math.hypot(y, z);
  }

  private buildCrossLinks(rand: () => number): void {
    this.linkCount = 0;
    const addLink = (a: number, b: number, isCryst: number) => {
      if (this.linkCount >= MAX_CROSS_LINKS || a === b) return;
      const dx = this.restPositions[b * 3] - this.restPositions[a * 3];
      const dy = this.restPositions[b * 3 + 1] - this.restPositions[a * 3 + 1];
      const dz = this.restPositions[b * 3 + 2] - this.restPositions[a * 3 + 2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist < 0.04 || dist > 1.45) return;
      const k = this.linkCount++;
      this.linkA[k] = a;
      this.linkB[k] = b;
      this.linkRestLen[k] = dist;
      this.linkIsCrystal[k] = isCryst;
      this.linkIntact[k] = 1;
    };

    // Connect each crystalline lamella's ends and center to nearest amorphous tie-chain beads
    for (let c = 0; c < this.crystalChainCount; c++) {
      const sampleIndices = [0, 8, 17, BEADS_PER_CHAIN - 1];
      for (const localIdx of sampleIndices) {
        const beadA = c * BEADS_PER_CHAIN + localIdx;
        const ax = this.restPositions[beadA * 3];
        const ay = this.restPositions[beadA * 3 + 1];
        const az = this.restPositions[beadA * 3 + 2];

        let bestBead = -1;
        let bestD2 = Infinity;
        for (let ac = this.crystalChainCount; ac < CHAIN_COUNT; ac++) {
          for (let j = 1; j < BEADS_PER_CHAIN - 1; j++) {
            const beadB = ac * BEADS_PER_CHAIN + j;
            const dx = this.restPositions[beadB * 3] - ax;
            const dy = this.restPositions[beadB * 3 + 1] - ay;
            const dz = this.restPositions[beadB * 3 + 2] - az;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < bestD2) {
              bestD2 = d2;
              bestBead = beadB;
            }
          }
        }
        if (bestBead >= 0) addLink(beadA, bestBead, 1);
      }
    }

    // Add inter-chain amorphous entanglement slip-links
    const attempts = 220;
    for (let t = 0; t < attempts && this.linkCount < MAX_CROSS_LINKS; t++) {
      const c1 = Math.floor(rand() * CHAIN_COUNT);
      const c2 = Math.floor(rand() * CHAIN_COUNT);
      if (c1 === c2) continue;
      const i1 = 2 + Math.floor(rand() * (BEADS_PER_CHAIN - 4));
      const i2 = 2 + Math.floor(rand() * (BEADS_PER_CHAIN - 4));
      const a = c1 * BEADS_PER_CHAIN + i1;
      const b = c2 * BEADS_PER_CHAIN + i2;
      addLink(a, b, 0);
    }
  }

  consumeFractureEvents(): readonly VerletFractureEvent[] {
    this.consumedFractures.length = 0;
    for (let i = 0; i < this.pendingFractures.length; i++) {
      this.consumedFractures.push(this.pendingFractures[i]);
    }
    this.pendingFractures.length = 0;
    return this.consumedFractures;
  }

  getTelemetry(): VerletTelemetry {
    return this.telemetry;
  }

  step(dtSec: number, params: VerletStepParams): VerletTelemetry {
    const safeTempC = clamp(params.tempC, -200, 450);
    const safeTargetStrainPct = clamp(params.targetStrainPct, 0, 150);
    this.currentTempC = safeTempC;

    if (params.paused) {
      this.telemetry = this.computeTelemetry(safeTempC, safeTargetStrainPct);
      return this.telemetry;
    }

    const dt = clamp(dtSec, 0.0005, 0.05);
    const substeps = dt > 0.025 ? 6 : 4;
    const h = dt / substeps;

    const pol = this.polymer;
    const state = classifyPhysicalState(pol, safeTempC);
    const modulusMPa = computeModulusMPa(pol, safeTempC);
    const critFracturePct = computeFractureStrainPct(pol, safeTempC);
    const thermalScale = clamp(params.thermalScale ?? 1.0, 0, 3.0);

    // Physical phase blend weights
    const fTg = sigmoid((safeTempC - pol.tgC) / 6.5);
    const meltTemp = pol.tmC ?? pol.tfC;
    const fMelt = sigmoid((safeTempC - meltTemp) / 4.5);
    const isMolten = state === 'molten';

    // Crystal integrity drops sharply when approaching/exceeding Tm
    const targetCrystalIntact =
      this.crystalChainCount === 0
        ? 0
        : pol.tmC !== null
          ? clamp(1 - sigmoid((safeTempC - pol.tmC) / 3.8), 0, 1)
          : clamp(1 - fMelt, 0, 1);
    const crystalEffective = targetCrystalIntact < 0.08 ? 0 : targetCrystalIntact;
    this.crystalIntactRatio = crystalEffective;

    // Smooth grip tracking prevents shockwave spikes when strain jumps 0 -> 150%
    const targetVisualStretch = 1 + (safeTargetStrainPct / 100) * 0.78;
    const targetHalfSpan = REST_HALF_SPAN * targetVisualStretch;
    const maxGripDelta = 3.2 * h; // smooth fast grip actuator

    // Effective solver constants (bounded for unconditional Verlet stability)
    const bondK = 165 + 85 * (1 - fTg) * (1 - fMelt);
    const crystalK = 110 * crystalEffective;
    const entangleK = isMolten ? 0 : (16 * (1 - fTg) + 4.5 * fTg) * (1 - fMelt);
    const bendK = isMolten ? 0.4 : 10 * (1 - fTg) + 1.2 * fTg;

    // Damping: rubbery/molten softens, glassy is tightly overdamped to lock frozen vibration
    const defaultGamma = 13.0 + 7.0 * (1 - fTg) - 4.5 * fMelt;
    const gamma = clamp(params.damping ?? defaultGamma, 4.0, 30.0);
    const velDecay = Math.exp(-gamma * h);

    // Langevin thermal agitation amplitude jumps across Tg and surges above Tm
    const thermalAmp = (0.35 + 3.2 * fTg + 5.2 * fMelt) * thermalScale;

    // Critical covalent bond stretch threshold calibrated from polymer fracture strain
    const critEps = critFracturePct / 100;
    const glassyFocus = 1 - fTg;
    // Scale critical bond stretch cleanly with macro fracture strain (preserving lambdaCrit > 1)
    const glassLambdaCrit = 1.038 + critEps * 0.45;
    const rubberLambdaCrit = 1.06 + critEps * 0.82;
    const baseLambdaCrit = glassLambdaCrit + (rubberLambdaCrit - glassLambdaCrit) * fTg;
    const canBreakBonds = !isMolten;

    // Effective necking target radius factor (Poisson + cold drawing)
    const neckDepth = state === 'glassy' && critFracturePct < 12 ? 0.07 : 0.43;

    // Count broken chains first for cascade stress concentration
    for (let sub = 0; sub < substeps; sub++) {
      // Advance grips smoothly toward targetHalfSpan and transmit smooth bulk advection
      // so overdamped chains don't shear right at the clamp jaw before stress reaches the gauge center.
      const prevHalfSpan = this.currentHalfSpan;
      const diffSpan = targetHalfSpan - prevHalfSpan;
      if (Math.abs(diffSpan) <= maxGripDelta) {
        this.currentHalfSpan = targetHalfSpan;
      } else {
        this.currentHalfSpan += Math.sign(diffSpan) * maxGripDelta;
      }
      const gripStep = this.currentHalfSpan - prevHalfSpan;
      if (Math.abs(gripStep) > 1e-7 && !this.lastIsFractured) {
        for (let i = 0; i < TOTAL_BEADS; i++) {
          if (this.beadPinSide[i] === 0 && this.beadIsCrystalline[i] === 0) {
            const uNorm = this.restPositions[i * 3] / REST_HALF_SPAN;
            this.positions[i * 3] += gripStep * uNorm;
          }
        }
      }
      const curVisualStretch = this.currentHalfSpan / REST_HALF_SPAN;
      this.currentStrainPct = Math.max(0, ((curVisualStretch - 1) / 0.78) * 100);

      // Zero forces
      this.forces.fill(0);

      // A. Covalent backbone bond springs + scission check
      for (let b = 0; b < TOTAL_BONDS; b++) {
        if (this.bondIntact[b] === 0) {
          this.bondStress[b] = 0;
          continue;
        }
        const a = this.bondIndices[b * 2];
        const d = this.bondIndices[b * 2 + 1];
        const ao = a * 3;
        const doff = d * 3;

        const dx = this.positions[doff] - this.positions[ao];
        const dy = this.positions[doff + 1] - this.positions[ao + 1];
        const dz = this.positions[doff + 2] - this.positions[ao + 2];
        const dist = Math.hypot(dx, dy, dz);
        const L0 = this.bondRestLen[b];
        const stretchRatio = dist / L0;

        // Check covalent bond scission (scale only excess stretch by weakness so localCrit > 1 always)
        const localCrit = 1 + (baseLambdaCrit - 1) * this.bondWeakness[b];
        if (canBreakBonds && stretchRatio > localCrit && this.currentStrainPct > 1.2) {
          this.bondIntact[b] = 0;
          this.bondStress[b] = 0;
          this.fractureBurstCount++;
          if (this.pendingFractures.length < 48) {
            this.pendingFractures.push({
              x: 0.5 * (this.positions[ao] + this.positions[doff]),
              y: 0.5 * (this.positions[ao + 1] + this.positions[doff + 1]),
              z: 0.5 * (this.positions[ao + 2] + this.positions[doff + 2]),
              energy: Math.min(2.0, stretchRatio - 1),
              chainIndex: Math.floor(b / BONDS_PER_CHAIN),
              bondIndex: b,
            });
          }
          // Immediate small recoil kick away from snapped bond
          if (dist > 1e-5) {
            const kick = 1.4 / dist;
            this.velocities[ao] -= dx * kick;
            this.velocities[doff] += dx * kick;
          }
          continue;
        }

        if (dist > 1e-6) {
          // Harmonic + gentle FENE stiffening near finite extensibility
          const delta = dist - L0;
          const relExt = Math.max(0, stretchRatio - 1);
          const feneBoost = 1 + Math.min(2.5, relExt * relExt * 3.5);
          const fMag = (bondK * delta * feneBoost) / dist;
          const fx = dx * fMag;
          const fy = dy * fMag;
          const fz = dz * fMag;

          this.forces[ao] += fx;
          this.forces[ao + 1] += fy;
          this.forces[ao + 2] += fz;
          this.forces[doff] -= fx;
          this.forces[doff + 1] -= fy;
          this.forces[doff + 2] -= fz;

          const normStress = clamp((stretchRatio - 1) / Math.max(0.08, localCrit - 1), 0, 1.35);
          this.bondStress[b] = normStress;
        } else {
          this.bondStress[b] = 0;
        }
      }

      // B. Bending / persistence stiffness along consecutive triples (A-B-C)
      if (bendK > 0.05) {
        for (let c = 0; c < CHAIN_COUNT; c++) {
          const base = c * BEADS_PER_CHAIN;
          for (let i = 1; i < BEADS_PER_CHAIN - 1; i++) {
            const bPrev = c * BONDS_PER_CHAIN + (i - 1);
            const bNext = c * BONDS_PER_CHAIN + i;
            if (this.bondIntact[bPrev] === 0 || this.bondIntact[bNext] === 0) continue;

            const p0 = (base + i - 1) * 3;
            const p1 = (base + i) * 3;
            const p2 = (base + i + 1) * 3;

            const mx = 0.5 * (this.positions[p0] + this.positions[p2]);
            const my = 0.5 * (this.positions[p0 + 1] + this.positions[p2 + 1]);
            const mz = 0.5 * (this.positions[p0 + 2] + this.positions[p2 + 2]);

            const fx = (mx - this.positions[p1]) * bendK;
            const fy = (my - this.positions[p1 + 1]) * bendK;
            const fz = (mz - this.positions[p1 + 2]) * bendK;

            this.forces[p1] += fx;
            this.forces[p1 + 1] += fy;
            this.forces[p1 + 2] += fz;
            this.forces[p0] -= 0.5 * fx;
            this.forces[p0 + 1] -= 0.5 * fy;
            this.forces[p0 + 2] -= 0.5 * fz;
            this.forces[p2] -= 0.5 * fx;
            this.forces[p2 + 1] -= 0.5 * fy;
            this.forces[p2 + 2] -= 0.5 * fz;
          }
        }
      }

      // C. Crystalline lamella fold-anchors (dissolve completely when T >= Tm!)
      if (crystalK > 0.5) {
        for (let c = 0; c < this.crystalChainCount; c++) {
          const base = c * BEADS_PER_CHAIN;
          // Shift cluster centroid smoothly with specimen extension
          const cxRest = this.crystalClusterCenter[base * 3];
          const shiftX = cxRest * (curVisualStretch - 1) * 0.88;
          for (let i = 0; i < BEADS_PER_CHAIN; i++) {
            const idx = base + i;
            const o = idx * 3;
            const tx = this.restPositions[o] + shiftX;
            const ty = this.restPositions[o + 1];
            const tz = this.restPositions[o + 2];
            this.forces[o] += (tx - this.positions[o]) * crystalK;
            this.forces[o + 1] += (ty - this.positions[o + 1]) * crystalK;
            this.forces[o + 2] += (tz - this.positions[o + 2]) * crystalK;
          }
        }
      }

      // D. Inter-chain tie couplings & crystal-to-tie crosslinks
      for (let k = 0; k < this.linkCount; k++) {
        if (this.linkIntact[k] === 0) continue;
        const isCrystLink = this.linkIsCrystal[k] === 1;
        const springK = isCrystLink ? crystalK * 0.45 : entangleK;
        if (springK < 0.05) continue;

        const a = this.linkA[k] * 3;
        const b = this.linkB[k] * 3;
        const dx = this.positions[b] - this.positions[a];
        const dy = this.positions[b + 1] - this.positions[a + 1];
        const dz = this.positions[b + 2] - this.positions[a + 2];
        const dist = Math.hypot(dx, dy, dz);
        const L0 = this.linkRestLen[k];
        // Detach secondary entanglement if severely torn across a crack
        if (dist > L0 * 2.35 && !isMolten) {
          this.linkIntact[k] = 0;
          continue;
        }
        if (dist > 1e-5) {
          const fMag = (springK * (dist - L0)) / dist;
          const fx = dx * fMag;
          const fy = dy * fMag;
          const fz = dz * fMag;
          this.forces[a] += fx;
          this.forces[a + 1] += fy;
          this.forces[a + 2] += fz;
          this.forces[b] -= fx;
          this.forces[b + 1] -= fy;
          this.forces[b + 2] -= fz;
        }
      }

      // E. Soft O(N) spatial-hashed inter-chain excluded-volume repulsion
      this.applyExcludedVolumeRepulsion();

      // F. Glassy crazing-localization & Poisson necking radial profile + Langevin thermal forces
      const strainFrac = clamp(this.currentStrainPct / 100, 0, 1.5);
      const radialNeck = Math.min(0.46, Math.sqrt(strainFrac) * neckDepth);
      const glassMatrixK = glassyFocus * (1 - fMelt) * 42;

      for (let i = 0; i < TOTAL_BEADS; i++) {
        const pin = this.beadPinSide[i];
        const o = i * 3;
        if (pin !== 0) {
          this.positions[o] = pin * this.currentHalfSpan;
          this.positions[o + 1] = this.restPositions[o + 1] * (1 - 0.14 * strainFrac);
          this.positions[o + 2] = this.restPositions[o + 2] * (1 - 0.14 * strainFrac);
          this.velocities[o] = 0;
          this.velocities[o + 1] = 0;
          this.velocities[o + 2] = 0;
          continue;
        }

        const rx = this.restPositions[o];
        const uNorm = rx / REST_HALF_SPAN; // -1..1

        // Below Tg, rigid glassy bulk outside the central craze band (|rx| > 0.65) locks onto affine grip shift,
        // concentrating stretch cleanly into the central fracture plane!
        if (glassMatrixK > 1.0 && this.beadIsCrystalline[i] === 0 && Math.abs(rx) > 0.65) {
          const affineX =
            rx >= 0
              ? rx + (this.currentHalfSpan - REST_HALF_SPAN) * 0.96
              : rx - (this.currentHalfSpan - REST_HALF_SPAN) * 0.96;
          const zoneWeight = clamp((Math.abs(rx) - 0.65) / 1.1, 0, 1);
          this.forces[o] += (affineX - this.positions[o]) * glassMatrixK * zoneWeight;
        }

        // Specimen cylindrical containment + Poisson necking waist profile
        const neckProfile = 1 - radialNeck * Math.exp(-uNorm * uNorm * 3.6);
        const maxR = MAX_SPECIMEN_RADIUS * neckProfile * (isMolten ? 1.18 : 1.0);
        const py = this.positions[o + 1];
        const pz = this.positions[o + 2];
        const curR = Math.hypot(py, pz);
        if (curR > maxR && curR > 1e-5) {
          const push = (maxR - curR) * (isMolten ? 22 : 55);
          this.forces[o + 1] += (py / curR) * push;
          this.forces[o + 2] += (pz / curR) * push;
        } else if (radialNeck > 0.05 && this.beadIsCrystalline[i] === 0 && !isMolten) {
          // Gentle inward Poisson draw toward neck radius
          const targetR = this.beadRestRadius[i] * neckProfile;
          if (curR > targetR && curR > 1e-5) {
            const draw = (targetR - curR) * 14;
            this.forces[o + 1] += (py / curR) * draw;
            this.forces[o + 2] += (pz / curR) * draw;
          }
        }

        // Langevin random thermal kicks
        this.forces[o] += this.fastRandSigned() * thermalAmp;
        this.forces[o + 1] += this.fastRandSigned() * thermalAmp;
        this.forces[o + 2] += this.fastRandSigned() * thermalAmp;

        // Semi-implicit Verlet velocity & position integration with strict bounds
        const fx = clamp(this.forces[o], -MAX_FORCE, MAX_FORCE);
        const fy = clamp(this.forces[o + 1], -MAX_FORCE, MAX_FORCE);
        const fz = clamp(this.forces[o + 2], -MAX_FORCE, MAX_FORCE);

        const vx = clamp((this.velocities[o] + fx * h) * velDecay, -MAX_VELOCITY, MAX_VELOCITY);
        const vy = clamp((this.velocities[o + 1] + fy * h) * velDecay, -MAX_VELOCITY, MAX_VELOCITY);
        const vz = clamp((this.velocities[o + 2] + fz * h) * velDecay, -MAX_VELOCITY, MAX_VELOCITY);

        const nx = clamp(this.positions[o] + vx * h, -MAX_POS_BOUND, MAX_POS_BOUND);
        const ny = clamp(this.positions[o + 1] + vy * h, -MAX_POS_BOUND, MAX_POS_BOUND);
        const nz = clamp(this.positions[o + 2] + vz * h, -MAX_POS_BOUND, MAX_POS_BOUND);

        if (Number.isFinite(nx) && Number.isFinite(ny) && Number.isFinite(nz)) {
          this.velocities[o] = vx;
          this.velocities[o + 1] = vy;
          this.velocities[o + 2] = vz;
          this.positions[o] = nx;
          this.positions[o + 1] = ny;
          this.positions[o + 2] = nz;
        } else {
          this.velocities[o] = 0;
          this.velocities[o + 1] = 0;
          this.velocities[o + 2] = 0;
          this.positions[o] = this.restPositions[o];
          this.positions[o + 1] = this.restPositions[o + 1];
          this.positions[o + 2] = this.restPositions[o + 2];
        }
      }
    }

    // Update per-bead normalized stress colors from adjacent bond stress
    this.beadStress.fill(0);
    for (let b = 0; b < TOTAL_BONDS; b++) {
      const s = this.bondStress[b];
      if (s <= 0) continue;
      const a = this.bondIndices[b * 2];
      const d = this.bondIndices[b * 2 + 1];
      if (s > this.beadStress[a]) this.beadStress[a] = s;
      if (s > this.beadStress[d]) this.beadStress[d] = s;
    }

    this.telemetry = this.computeTelemetry(safeTempC, safeTargetStrainPct, modulusMPa, state);
    return this.telemetry;
  }

  private applyExcludedVolumeRepulsion(): void {
    const cellInv = 1 / 0.34;
    const minD = 0.16;
    const minD2 = minD * minD;
    const repK = 24;
    const mask = VerletPolymerEngine.HASH_SIZE - 1;

    this.cellHead.fill(-1);
    for (let i = 0; i < TOTAL_BEADS; i++) {
      const o = i * 3;
      const ix = Math.floor(this.positions[o] * cellInv);
      const iy = Math.floor(this.positions[o + 1] * cellInv);
      const iz = Math.floor(this.positions[o + 2] * cellInv);
      const h = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) & mask;
      this.beadNext[i] = this.cellHead[h];
      this.cellHead[h] = i;
    }

    for (let i = 0; i < TOTAL_BEADS; i++) {
      const io = i * 3;
      const px = this.positions[io];
      const py = this.positions[io + 1];
      const pz = this.positions[io + 2];
      const chainI = Math.floor(i / BEADS_PER_CHAIN);
      const isCrystI = this.beadIsCrystalline[i] === 1;
      const ix = Math.floor(px * cellInv);
      const iy = Math.floor(py * cellInv);
      const iz = Math.floor(pz * cellInv);
      const h = ((ix * 73856093) ^ (iy * 19349663) ^ (iz * 83492791)) & mask;

      let j = this.cellHead[h];
      let checks = 0;
      while (j !== -1 && checks < 8) {
        if (j > i) {
          const chainJ = Math.floor(j / BEADS_PER_CHAIN);
          const sameChain = chainI === chainJ;
          const bothCrystalSame = sameChain && isCrystI;
          if (!bothCrystalSame && (!sameChain || Math.abs(j - i) > 3)) {
            const jo = j * 3;
            const dx = px - this.positions[jo];
            const dy = py - this.positions[jo + 1];
            const dz = pz - this.positions[jo + 2];
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 < minD2 && d2 > 1e-6) {
              const d = Math.sqrt(d2);
              const fMag = (repK * (minD - d)) / d;
              const fx = dx * fMag;
              const fy = dy * fMag;
              const fz = dz * fMag;
              this.forces[io] += fx;
              this.forces[io + 1] += fy;
              this.forces[io + 2] += fz;
              this.forces[jo] -= fx;
              this.forces[jo + 1] -= fy;
              this.forces[jo + 2] -= fz;
            }
          }
        }
        j = this.beadNext[j];
        checks++;
      }
    }
  }

  private computeTelemetry(
    tempC: number,
    targetStrainPct: number,
    modulusArg?: number,
    stateArg?: PhysicalState
  ): VerletTelemetry {
    const state = stateArg ?? classifyPhysicalState(this.polymer, tempC);
    const modulusMPa = modulusArg ?? computeModulusMPa(this.polymer, tempC);
    const critStrainPct = computeFractureStrainPct(this.polymer, tempC);

    let brokenBondCount = 0;
    let sumCos2 = 0;
    let intactCount = 0;
    let maxStretch = 1;

    for (let b = 0; b < TOTAL_BONDS; b++) {
      if (this.bondIntact[b] === 0) {
        brokenBondCount++;
        continue;
      }
      const a = this.bondIndices[b * 2] * 3;
      const d = this.bondIndices[b * 2 + 1] * 3;
      const dx = this.positions[d] - this.positions[a];
      const dy = this.positions[d + 1] - this.positions[a + 1];
      const dz = this.positions[d + 2] - this.positions[a + 2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist > 1e-6) {
        const cosT = dx / dist;
        sumCos2 += cosT * cosT;
        intactCount++;
        const stretch = dist / this.bondRestLen[b];
        if (stretch > maxStretch) maxStretch = stretch;
      }
    }

    // Count how many spanning tie-chains are severed
    const tieChainCount = Math.max(1, CHAIN_COUNT - this.crystalChainCount);
    let severedTieChains = 0;
    for (let c = this.crystalChainCount; c < CHAIN_COUNT; c++) {
      const bStart = c * BONDS_PER_CHAIN;
      for (let i = 0; i < BONDS_PER_CHAIN; i++) {
        if (this.bondIntact[bStart + i] === 0) {
          severedTieChains++;
          break;
        }
      }
    }
    const severedTieRatio = severedTieChains / tieChainCount;
    const isFractured =
      state !== 'molten' &&
      (this.lastIsFractured || severedTieRatio >= 0.35 || brokenBondCount >= 10);
    this.lastIsFractured = isFractured;

    // Hermans orientation order P2 = (3*<cos^2 theta> - 1)/2 clamped cleanly to [0, 0.98]
    const meanCos2 = intactCount > 0 ? sumCos2 / intactCount : 1 / 3;
    const rawP2 = (3 * meanCos2 - 1) * 0.5;
    const orientationP2 = clamp(rawP2, 0, 0.98);

    // Measure live radial waist ratio near gauge center |x| < 1.15
    let liveR2Sum = 0;
    let restR2Sum = 0;
    let waistCount = 0;
    for (let i = 0; i < TOTAL_BEADS; i++) {
      const o = i * 3;
      if (Math.abs(this.restPositions[o]) < 1.15) {
        const ly = this.positions[o + 1];
        const lz = this.positions[o + 2];
        const ry = this.restPositions[o + 1];
        const rz = this.restPositions[o + 2];
        liveR2Sum += ly * ly + lz * lz;
        restR2Sum += ry * ry + rz * rz;
        waistCount++;
      }
    }
    const neckRadiusRatio =
      waistCount > 0 && restR2Sum > 1e-6
        ? clamp(Math.sqrt(liveR2Sum / restR2Sum), 0.42, 1.25)
        : 1;

    // Live stress blends constitutive backbone curve with real discrete intact-bond capacity
    const effectiveEvalStrain = Math.max(this.currentStrainPct, Math.min(targetStrainPct, this.currentStrainPct + 0.5));
    const constitutiveMPa = evaluateStressMPa(
      this.polymer,
      tempC,
      Math.min(effectiveEvalStrain, critStrainPct),
      modulusMPa,
      critStrainPct
    );
    const intactCapacity = isFractured ? 0 : clamp(1 - severedTieRatio * 1.15, 0, 1);
    const stretchContrib = clamp((maxStretch - 1) * 4.5, 0, 1.25);
    const liveStressMPa = isFractured
      ? 0
      : clamp(constitutiveMPa * intactCapacity * (0.45 + 0.55 * Math.min(1, stretchContrib + 0.35)), 0, 180);

    return {
      brokenBondCount,
      totalBondCount: TOTAL_BONDS,
      brokenRatio: clamp(brokenBondCount / TOTAL_BONDS, 0, 1),
      liveStressMPa,
      orientationP2,
      neckRadiusRatio,
      crystalIntactRatio: clamp(this.crystalIntactRatio, 0, 1),
      isFractured,
      fractureBurstCount: this.fractureBurstCount,
      currentStrainPct: clamp(this.currentStrainPct, 0, 150),
      modulusMPa,
      state,
      leftGripX: -this.currentHalfSpan,
      rightGripX: this.currentHalfSpan,
      maxBondStretchRatio: clamp(maxStretch, 0.5, 5.0),
      wlfLogAT: computeWlfLogAT(this.polymer, tempC),
    };
  }
}
