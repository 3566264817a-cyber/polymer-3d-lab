import { POLYMERS } from '../data/polymers';
import { FdmParams, FdmTelemetry, FdmTempSample, PolymerId, PolymerSpec } from '../types';

const TOTAL_LAYERS = 12;
const SEGMENTS_PER_LAYER = 40;
const TOTAL_SEGMENTS = TOTAL_LAYERS * SEGMENTS_PER_LAYER; // 480
const WIDTH_MM = 68;
const DEPTH_MM = 22;
const LAYER_HEIGHT_MM = 0.8;
const HEIGHT_MM = TOTAL_LAYERS * LAYER_HEIGHT_MM; // 9.6 mm
const SPEED_TIME_COMPRESSION = 5.6; // Visual teaching time-compression so a full print finishes in ~14s

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, x))));
}

/** Authoritative default FDM parameters for any of the 8 polymers. */
export function getDefaultFdmParams(polymerId: PolymerId): FdmParams {
  const pol = POLYMERS[polymerId] ?? POLYMERS.pla;
  const guide = pol.fdmPrint;
  return {
    polymerId: pol.id,
    nozzleTempC: guide?.nozzleDefaultC ?? Math.round((pol.tmC ?? pol.tfC) + 25),
    bedTempC: guide?.bedDefaultC ?? Math.max(25, Math.min(110, pol.tgC)),
    chamberTempC: guide?.chamberDefaultC ?? 25,
    fanSpeedPct: guide?.fanDefaultPct ?? 50,
    printSpeedMmS: 100,
    brimEnabled: false,
    paused: false,
  };
}

/**
 * Real-time FDM 3D printing thermal, Reptation interlayer-welding,
 * and thermal-gradient corner-warping physics engine (zero-GC TypedArrays).
 */
export class FdmThermalEngine {
  readonly totalLayers = TOTAL_LAYERS;
  readonly segmentsPerLayer = SEGMENTS_PER_LAYER;
  readonly totalSegments = TOTAL_SEGMENTS;
  readonly partBoundsMm = {
    widthMm: WIDTH_MM,
    depthMm: DEPTH_MM,
    heightMm: HEIGHT_MM,
  };

  readonly segPrinted = new Uint8Array(TOTAL_SEGMENTS);
  readonly segStartMm = new Float32Array(TOTAL_SEGMENTS * 3); // live warped printer-mm coords
  readonly segEndMm = new Float32Array(TOTAL_SEGMENTS * 3);
  readonly segTempC = new Float32Array(TOTAL_SEGMENTS);
  readonly segWeldQuality = new Float32Array(TOTAL_SEGMENTS);
  readonly segLayer = new Uint16Array(TOTAL_SEGMENTS);

  private readonly segRestStartMm = new Float32Array(TOTAL_SEGMENTS * 3);
  private readonly segRestEndMm = new Float32Array(TOTAL_SEGMENTS * 3);
  private readonly segLengthMm = new Float32Array(TOTAL_SEGMENTS);
  private readonly segCumPathMm = new Float32Array(TOTAL_SEGMENTS);
  private readonly segHealIntegral = new Float32Array(TOTAL_SEGMENTS);
  private readonly segAgeS = new Float32Array(TOTAL_SEGMENTS);

  private totalPathMm = 0;
  private traveledPathMm = 0;
  private printedCount = 0;
  private simTimeS = 0;
  private lastSampleTimeS = -1;
  private currentWarpMm = 0;
  private tempHistory: FdmTempSample[] = [];
  private params: FdmParams;
  private telemetry: FdmTelemetry;

  constructor(initialParams?: Partial<FdmParams>) {
    const base = getDefaultFdmParams(initialParams?.polymerId ?? 'abs');
    this.params = { ...base, ...initialParams };
    this.buildToolpath();
    this.telemetry = this.computeTelemetry(this.params);
    this.reset(this.params);
  }

  private buildToolpath(): void {
    const hw = WIDTH_MM * 0.5; // 34
    const hd = DEPTH_MM * 0.5; // 11
    let segIdx = 0;
    let cumPath = 0;

    const pushSegment = (
      x0: number,
      y0: number,
      z0: number,
      x1: number,
      y1: number,
      z1: number,
      layer: number
    ) => {
      const o = segIdx * 3;
      this.segRestStartMm[o] = x0;
      this.segRestStartMm[o + 1] = y0;
      this.segRestStartMm[o + 2] = z0;
      this.segRestEndMm[o] = x1;
      this.segRestEndMm[o + 1] = y1;
      this.segRestEndMm[o + 2] = z1;
      this.segLayer[segIdx] = layer;
      const len = Math.max(0.1, Math.hypot(x1 - x0, y1 - y0, z1 - z0));
      this.segLengthMm[segIdx] = len;
      cumPath += len;
      this.segCumPathMm[segIdx] = cumPath;
      segIdx++;
    };

    for (let layer = 0; layer < TOTAL_LAYERS; layer++) {
      const z = (layer + 0.5) * LAYER_HEIGHT_MM;

      // 16 outer perimeter segments (6 bottom, 2 right, 6 top, 2 left) -> 16 total
      for (let i = 0; i < 6; i++) {
        const x0 = -hw + (WIDTH_MM * i) / 6;
        const x1 = -hw + (WIDTH_MM * (i + 1)) / 6;
        pushSegment(x0, -hd, z, x1, -hd, z, layer);
      }
      for (let i = 0; i < 2; i++) {
        const y0 = -hd + (DEPTH_MM * i) / 2;
        const y1 = -hd + (DEPTH_MM * (i + 1)) / 2;
        pushSegment(hw, y0, z, hw, y1, z, layer);
      }
      for (let i = 0; i < 6; i++) {
        const x0 = hw - (WIDTH_MM * i) / 6;
        const x1 = hw - (WIDTH_MM * (i + 1)) / 6;
        pushSegment(x0, hd, z, x1, hd, z, layer);
      }
      for (let i = 0; i < 2; i++) {
        const y0 = hd - (DEPTH_MM * i) / 2;
        const y1 = hd - (DEPTH_MM * (i + 1)) / 2;
        pushSegment(-hw, y0, z, -hw, y1, z, layer);
      }

      // 24 interior serpentine raster infill segments (alternating direction per layer)
      const infillRows = 8;
      const segsPerRow = 3;
      const xMin = -hw + 2.2;
      const xMax = hw - 2.2;
      const yMin = -hd + 2.0;
      const yMax = hd - 2.0;
      const flip = layer % 2 === 1;

      for (let r = 0; r < infillRows; r++) {
        const y = yMin + ((yMax - yMin) * r) / (infillRows - 1);
        const goRight = flip ? r % 2 === 1 : r % 2 === 0;
        const startX = goRight ? xMin : xMax;
        const endX = goRight ? xMax : xMin;
        for (let s = 0; s < segsPerRow; s++) {
          const t0 = s / segsPerRow;
          const t1 = (s + 1) / segsPerRow;
          const x0 = startX + (endX - startX) * t0;
          const x1 = startX + (endX - startX) * t1;
          pushSegment(x0, y, z, x1, y, z, layer);
        }
      }
    }

    this.totalPathMm = cumPath;
  }

  reset(params?: Partial<FdmParams>): void {
    if (params) {
      const base = params.polymerId ? getDefaultFdmParams(params.polymerId) : this.params;
      this.params = { ...base, ...params };
    }
    this.segPrinted.fill(0);
    this.segStartMm.set(this.segRestStartMm);
    this.segEndMm.set(this.segRestEndMm);
    this.segTempC.fill(this.params.chamberTempC);
    this.segWeldQuality.fill(1);
    this.segHealIntegral.fill(0);
    this.segAgeS.fill(0);

    this.traveledPathMm = 0;
    this.printedCount = 0;
    this.simTimeS = 0;
    this.lastSampleTimeS = -1;
    this.currentWarpMm = 0;
    this.tempHistory = [];
    this.telemetry = this.computeTelemetry(this.params);
  }

  seekProgress(progressPct: number, params: FdmParams): FdmTelemetry {
    const safePct = clamp(progressPct, 0, 100);
    this.reset(params);
    if (safePct <= 0) return this.telemetry;

    const speed = clamp(params.printSpeedMmS, 15, 300);
    const totalNeededSec = (this.totalPathMm * (safePct / 100)) / (speed * SPEED_TIME_COMPRESSION);
    // Keep each substep strictly <= 0.04s so step()'s dt clamp never truncates seek progress
    const targetSteps = Math.max(1, Math.ceil(totalNeededSec / 0.04));
    const dt = totalNeededSec / targetSteps;

    for (let s = 0; s < targetSteps; s++) {
      this.step(dt, { ...params, paused: false });
    }
    if (safePct >= 99.9 && this.printedCount < TOTAL_SEGMENTS) {
      this.step(0.04, { ...params, paused: false });
    }
    return this.telemetry;
  }

  getTelemetry(): FdmTelemetry {
    return this.telemetry;
  }

  step(dtSec: number, rawParams: FdmParams): FdmTelemetry {
    const params = this.sanitizeParams(rawParams);
    this.params = params;

    if (params.paused) {
      this.telemetry = this.computeTelemetry(params);
      return this.telemetry;
    }

    const dt = clamp(dtSec, 0.0005, 0.08);
    this.simTimeS += dt;

    const pol = POLYMERS[params.polymerId] ?? POLYMERS.abs;

    // 1. Advance nozzle toolpath extrusion
    if (this.printedCount < TOTAL_SEGMENTS) {
      const advanceMm = params.printSpeedMmS * SPEED_TIME_COMPRESSION * dt;
      this.traveledPathMm = Math.min(this.totalPathMm, this.traveledPathMm + advanceMm);

      while (
        this.printedCount < TOTAL_SEGMENTS &&
        this.traveledPathMm >= this.segCumPathMm[this.printedCount]
      ) {
        const idx = this.printedCount;
        this.segPrinted[idx] = 1;
        this.segTempC[idx] = params.nozzleTempC;
        this.segAgeS[idx] = 0;
        this.segHealIntegral[idx] = 0;
        // Initialize weld quality from initial contact wetting; grows via reptation integration
        this.segWeldQuality[idx] = 0.16;
        this.printedCount++;
      }
    }

    // 2. Thermal decay & Reptation interlayer weld healing for all extruded segments
    const fanFrac = params.fanSpeedPct / 100;
    const weldWindowScale = pol.tmC !== null
      ? Math.max(28, pol.tmC - pol.tgC)
      : Math.max(30, pol.tfC - pol.tgC);

    for (let i = 0; i < this.printedCount; i++) {
      this.segAgeS[i] += dt;
      const layer = this.segLayer[i];
      const wBed = Math.exp(-layer * 0.48);
      const tSink = wBed * params.bedTempC + (1 - wBed) * params.chamberTempC;
      // Convective cooling accelerates sharply with part-cooling fan blast on thin 0.4mm beads
      const hCool = (0.16 + 1.45 * fanFrac) * (0.72 + 0.55 * (1 - wBed));

      const tPrev = this.segTempC[i];
      const tNext = tSink + (tPrev - tSink) * Math.exp(-hCool * dt);
      this.segTempC[i] = clamp(tNext, 0, 360);

      // Semi-infinite thermal contact interface temperature between fresh bead and layer below
      let tBelow = params.bedTempC;
      if (layer > 0) {
        const belowIdx = Math.max(0, i - SEGMENTS_PER_LAYER);
        tBelow = this.segTempC[belowIdx];
      }
      const tInterface = 0.54 * this.segTempC[i] + 0.46 * tBelow;

      // Nonlinear WLF-like Reptation inter-diffusion rate above Tg
      if (tInterface > pol.tgC - 2) {
        const normAboveTg = clamp((tInterface - pol.tgC) / weldWindowScale, 0, 2.2);
        const wlfBoost = sigmoid((tInterface - (pol.tgC + 26)) / 14);
        const rate = (1.75 + 6.4 * wlfBoost) * Math.pow(normAboveTg, 1.75);
        this.segHealIntegral[i] = Math.min(12.0, this.segHealIntegral[i] + rate * dt);
      }

      // Convert accumulated reptation healing into 0..1 weld bond strength
      if (layer === 0) {
        const bedWet = sigmoid((params.bedTempC - (pol.tgC - 25)) / 14);
        const brimBonus = params.brimEnabled ? 0.12 : 0;
        const selfWeld = 1 - Math.exp(-1.9 * this.segHealIntegral[i]);
        this.segWeldQuality[i] = clamp(0.32 + 0.68 * bedWet * selfWeld + brimBonus, 0.1, 1);
      } else {
        this.segWeldQuality[i] = clamp(1 - Math.exp(-1.85 * this.segHealIntegral[i]), 0.08, 1);
      }
    }

    // 3. Compute live thermal-gradient corner warping & relax toward targetWarpMm
    const progressFrac = this.printedCount / TOTAL_SEGMENTS;
    const targetWarp = this.computeTargetWarpMm(pol, params, progressFrac);
    const warpAlpha = 1 - Math.exp(-dt * 3.2);
    this.currentWarpMm = clamp(this.currentWarpMm + (targetWarp - this.currentWarpMm) * warpAlpha, 0, 6);

    // Apply warped 3D geometry displacement to every extruded segment
    const hw = WIDTH_MM * 0.5;
    const hd = DEPTH_MM * 0.5;
    for (let i = 0; i < this.printedCount; i++) {
      const o = i * 3;
      const sx = this.segRestStartMm[o];
      const sy = this.segRestStartMm[o + 1];
      const sz = this.segRestStartMm[o + 2];
      const ex = this.segRestEndMm[o];
      const ey = this.segRestEndMm[o + 1];
      const ez = this.segRestEndMm[o + 2];

      const liftS = this.computeCornerLiftMm(sx, sy, sz, hw, hd, this.currentWarpMm);
      const liftE = this.computeCornerLiftMm(ex, ey, ez, hw, hd, this.currentWarpMm);

      this.segStartMm[o] = sx;
      this.segStartMm[o + 1] = sy;
      this.segStartMm[o + 2] = sz + liftS;
      this.segEndMm[o] = ex;
      this.segEndMm[o + 1] = ey;
      this.segEndMm[o + 2] = ez + liftE;
    }

    this.telemetry = this.computeTelemetry(params);

    // Record temperature/telemetry curve sample at ~4 Hz simulated cadence
    if (this.lastSampleTimeS < 0 || this.simTimeS - this.lastSampleTimeS >= 0.25) {
      this.lastSampleTimeS = this.simTimeS;
      this.tempHistory.push({
        timeS: Number(this.simTimeS.toFixed(2)),
        newestBeadTempC: Number(this.telemetry.newestBeadTempC.toFixed(1)),
        avgPartTempC: Number(this.telemetry.avgPartTempC.toFixed(1)),
        tgC: pol.tgC,
        warpMm: Number(this.telemetry.warpMm.toFixed(3)),
        interlayerWeldPct: Number(this.telemetry.interlayerWeldPct.toFixed(1)),
      });
      if (this.tempHistory.length > 96) {
        // Keep oldest baseline sample + thin rolling window cleanly
        this.tempHistory.splice(1, 1);
      }
      this.telemetry.tempHistory = this.tempHistory;
    }

    return this.telemetry;
  }

  private sanitizeParams(p: FdmParams): FdmParams {
    const polId = POLYMERS[p.polymerId] ? p.polymerId : 'abs';
    return {
      polymerId: polId,
      nozzleTempC: clamp(p.nozzleTempC, 150, 340),
      bedTempC: clamp(p.bedTempC, 15, 130),
      chamberTempC: clamp(p.chamberTempC, 15, 95),
      fanSpeedPct: clamp(p.fanSpeedPct, 0, 100),
      printSpeedMmS: clamp(p.printSpeedMmS, 15, 300),
      brimEnabled: Boolean(p.brimEnabled),
      paused: Boolean(p.paused),
    };
  }

  private computeCornerLiftMm(
    x: number,
    y: number,
    z0: number,
    hw: number,
    hd: number,
    warpMm: number
  ): number {
    if (warpMm <= 1e-4) return 0;
    const ux = Math.abs(x) / hw;
    const uy = Math.abs(y) / hd;
    const rCorner = Math.pow((ux * ux + 0.55 * uy * uy) / 1.55, 1.15);
    const heightAtten = 1 - 0.16 * clamp(z0 / HEIGHT_MM, 0, 1);
    return warpMm * rCorner * heightAtten;
  }

  private computeTargetWarpMm(
    pol: PolymerSpec,
    params: FdmParams,
    progressFrac: number
  ): number {
    if (progressFrac <= 0.01) return 0;

    // Elastomers (e.g. TPU) with room modulus << 100 MPa cannot sustain rigid curling moments
    const rigidityFactor = clamp(Math.pow(pol.roomModulusMPa / 1800, 0.55), 0.06, 1.35);
    const cteFactor = clamp(pol.ctePerK / 7.5e-5, 0.65, 1.8);

    const bedDeficit = Math.max(0, pol.tgC - params.bedTempC);
    const chamberDeficit = Math.max(0, pol.tgC - params.chamberTempC);
    const crystShrink =
      pol.tmC !== null ? pol.crystallinity * 0.42 * Math.max(0, pol.tmC - params.chamberTempC) : 0;

    // Bed relaxation near Tg sharply suppresses corner peel; cold bed lets internal moment win
    const bedRelaxFactor = 0.065 + 0.935 * clamp(bedDeficit / Math.max(25, pol.tgC - 20), 0, 1.3);
    const chamberReliefFactor = 0.22 + 0.78 * clamp(chamberDeficit / Math.max(35, pol.tgC - 15), 0, 1.35);
    const fanBoost = 1 + 0.48 * (params.fanSpeedPct / 100);
    const brimFactor = params.brimEnabled ? 0.62 : 1.0;

    const rawDrive =
      0.11 *
      rigidityFactor *
      cteFactor *
      (0.46 * bedDeficit + 0.36 * chamberDeficit + crystShrink) *
      bedRelaxFactor *
      chamberReliefFactor *
      fanBoost *
      brimFactor;

    const layerGrowth = Math.pow(clamp(progressFrac, 0, 1), 0.58);
    return clamp(rawDrive * layerGrowth, 0, 6.0);
  }

  private computeTelemetry(params: FdmParams): FdmTelemetry {
    const pol = POLYMERS[params.polymerId] ?? POLYMERS.abs;
    const progressPct = clamp((this.printedCount / TOTAL_SEGMENTS) * 100, 0, 100);
    const extruding = this.printedCount < TOTAL_SEGMENTS && !params.paused;

    // Nozzle world position in printer mm
    let nx = -WIDTH_MM * 0.5 - 2;
    let ny = DEPTH_MM * 0.5 + 2;
    let nz = HEIGHT_MM + 8;
    let currentLayer = TOTAL_LAYERS;

    if (this.printedCount < TOTAL_SEGMENTS) {
      const idx = this.printedCount;
      currentLayer = this.segLayer[idx] + 1;
      const o = idx * 3;
      const prevCum = idx === 0 ? 0 : this.segCumPathMm[idx - 1];
      const frac = clamp(
        (this.traveledPathMm - prevCum) / Math.max(0.01, this.segLengthMm[idx]),
        0,
        1
      );
      nx = this.segRestStartMm[o] + (this.segRestEndMm[o] - this.segRestStartMm[o]) * frac;
      ny = this.segRestStartMm[o + 1] + (this.segRestEndMm[o + 1] - this.segRestStartMm[o + 1]) * frac;
      const baseZ =
        this.segRestStartMm[o + 2] + (this.segRestEndMm[o + 2] - this.segRestStartMm[o + 2]) * frac;
      nz =
        baseZ +
        this.computeCornerLiftMm(nx, ny, baseZ, WIDTH_MM * 0.5, DEPTH_MM * 0.5, this.currentWarpMm);
    }

    // Average part temp, newest bead temp, and interlayer weld strength
    let newestBeadTempC = params.chamberTempC;
    let avgPartTempC = params.chamberTempC;
    let interlayerWeldPct = 100;

    if (this.printedCount > 0) {
      newestBeadTempC = this.segTempC[this.printedCount - 1];
      let sumT = 0;
      let sumWeld = 0;
      let upperWeldSum = 0;
      let upperCount = 0;
      for (let i = 0; i < this.printedCount; i++) {
        sumT += this.segTempC[i];
        sumWeld += this.segWeldQuality[i];
        if (this.segLayer[i] >= 1) {
          upperWeldSum += this.segWeldQuality[i];
          upperCount++;
        }
      }
      avgPartTempC = sumT / this.printedCount;
      const avgWeld = upperCount > 0 ? upperWeldSum / upperCount : sumWeld / this.printedCount;
      interlayerWeldPct = clamp(avgWeld * 100, 0, 100);
    } else {
      currentLayer = 1;
    }

    const delaminationRisk: 'low' | 'medium' | 'high' =
      interlayerWeldPct >= 75 ? 'low' : interlayerWeldPct >= 48 ? 'medium' : 'high';

    return {
      currentLayer,
      totalLayers: TOTAL_LAYERS,
      progressPct,
      nozzlePos: { x: nx, y: ny, z: nz },
      extruding,
      newestBeadTempC,
      avgPartTempC,
      warpMm: clamp(this.currentWarpMm, 0, 6),
      interlayerWeldPct,
      delaminationRisk,
      tempHistory: this.tempHistory,
      printedSegmentCount: this.printedCount,
      totalSegmentCount: TOTAL_SEGMENTS,
      tgC: pol.tgC,
    };
  }
}
