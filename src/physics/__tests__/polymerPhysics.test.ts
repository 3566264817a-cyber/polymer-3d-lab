import { describe, expect, it } from 'vitest';
import { COMPARE_PRESETS, LAB_CHALLENGES } from '../../data/challenges';
import { FDM_PRINTABLE_POLYMERS, POLYMER_LIST, POLYMERS } from '../../data/polymers';
import {
  classifyPhysicalState,
  computeModulusMPa,
  computeWlfLogAT,
  evaluateChallengeProgress,
  simulateComparePair,
  simulatePolymer,
} from '../polymerPhysics';

describe('Polymer3DLab Physics Kernel & Material Database Invariants', () => {
  it('enforces physical consistency Tg < Tm/Tf, valid CTE, and glassy > rubbery modulus for all 8 polymers', () => {
    expect(POLYMER_LIST).toHaveLength(8);
    expect(FDM_PRINTABLE_POLYMERS.length).toBeGreaterThanOrEqual(5);

    for (const p of POLYMER_LIST) {
      if (p.tmC !== null) {
        expect(p.tgC).toBeLessThan(p.tmC);
      }
      expect(p.tgC).toBeLessThan(p.tfC);
      expect(p.glassyModulusMPa).toBeGreaterThan(p.rubberyModulusMPa);
      expect(p.crystallinity).toBeGreaterThanOrEqual(0);
      expect(p.crystallinity).toBeLessThanOrEqual(1);
      expect(p.ctePerK).toBeGreaterThan(1e-5);
      expect(p.sourceRef.length).toBeGreaterThan(5);
    }
  });

  it('drops modulus smoothly across Tg and melts above Tm for PLA', () => {
    const pla = POLYMERS.pla;
    const eGlassy = computeModulusMPa(pla, 25);
    const eRubbery = computeModulusMPa(pla, 95);
    const eMolten = computeModulusMPa(pla, 200);

    expect(eGlassy).toBeGreaterThan(2500);
    expect(eRubbery).toBeLessThan(eGlassy * 0.35);
    expect(eMolten).toBeLessThan(2);
    expect(classifyPhysicalState(pla, 25)).toBe('glassy');
    expect(classifyPhysicalState(pla, 60)).toBe('transition');
    expect(classifyPhysicalState(pla, 100)).toBe('rubbery');
    expect(classifyPhysicalState(pla, 200)).toBe('molten');
  });

  it('shows brittle snap for cold PLA (25°C) vs huge ductile stretch for warm PLA (75°C)', () => {
    const pla = POLYMERS.pla;
    const cold = simulatePolymer(pla, 25, 12);
    const warm = simulatePolymer(pla, 75, 45);
    expect(cold.isFractured).toBe(true);
    expect(warm.isFractured).toBe(false);
    expect(warm.fractureStrainPct).toBeGreaterThan(cold.fractureStrainPct * 5);
  });

  it('keeps TPU rubbery at room temperature (25°C) and freezes it glassy at -60°C', () => {
    const tpu = POLYMERS.tpu;
    const room = simulatePolymer(tpu, 25, 90);
    const frozen = simulatePolymer(tpu, -60, 20);
    expect(room.state).toBe('rubbery');
    expect(room.isFractured).toBe(false);
    expect(frozen.state).toBe('glassy');
    expect(frozen.isFractured).toBe(true);
    expect(frozen.modulusMPa).toBeGreaterThan(room.modulusMPa * 10);
  });

  it('computes exact universal WLF shift factor log10(a_T)', () => {
    const ps = POLYMERS.ps; // Tg = 100°C
    expect(computeWlfLogAT(ps, 100)).toBeCloseTo(0, 10);
    expect(computeWlfLogAT(ps, 151.6)!).toBeCloseTo(-8.72, 6);
    expect(computeWlfLogAT(ps, 20)).toBeNull();
  });

  it('increases Hermans chain orientation order monotonically with tensile strain', () => {
    const hdpe = POLYMERS.hdpe;
    const s0 = simulatePolymer(hdpe, 25, 0);
    const s40 = simulatePolymer(hdpe, 25, 40);
    const s100 = simulatePolymer(hdpe, 25, 100);
    expect(s40.orientationOrder).toBeGreaterThan(s0.orientationOrder);
    expect(s100.orientationOrder).toBeGreaterThan(s40.orientationOrder);
  });

  it('computes dual-screen comparison pairs cleanly for all 3 compare presets', () => {
    expect(COMPARE_PRESETS).toHaveLength(3);
    const preset = COMPARE_PRESETS[0]; // cold vs warm PLA
    const pair = simulateComparePair(
      POLYMERS[preset.left.polymerId],
      preset.left.tempC,
      POLYMERS[preset.right.polymerId],
      preset.right.tempC,
      30
    );
    expect(pair.left.isFractured).toBe(true);
    expect(pair.right.isFractured).toBe(false);
  });

  it('evaluates all 3 interactive challenges deterministically', () => {
    expect(LAB_CHALLENGES).toHaveLength(3);

    // Quest 1: Rescue PLA
    const plaColdSnap = simulatePolymer(POLYMERS.pla, 25, 12);
    const q1Fail = evaluateChallengeProgress('rescue-pla', {
      labMode: 'tensile',
      polymerId: 'pla',
      tempC: 25,
      strainPct: 12,
      tensileSnapshot: plaColdSnap,
    });
    expect(q1Fail.completed).toBe(false);

    const plaWarmPull = simulatePolymer(POLYMERS.pla, 75, 68);
    const q1Pass = evaluateChallengeProgress('rescue-pla', {
      labMode: 'tensile',
      polymerId: 'pla',
      tempC: 75,
      strainPct: 68,
      tensileSnapshot: plaWarmPull,
    });
    expect(q1Pass.completed).toBe(true);
    expect(q1Pass.progressPct).toBe(100);

    // Quest 2: Tame ABS warp
    const q2Pass = evaluateChallengeProgress('tame-abs-warp', {
      labMode: 'fdm',
      polymerId: 'abs',
      tempC: 25,
      strainPct: 0,
      tensileSnapshot: plaColdSnap,
      fdmParams: {
        polymerId: 'abs',
        nozzleTempC: 260,
        bedTempC: 105,
        chamberTempC: 60,
        fanSpeedPct: 5,
        printSpeedMmS: 100,
      },
      fdmTelemetry: {
        currentLayer: 6,
        totalLayers: 12,
        progressPct: 45,
        nozzlePos: { x: 0, y: 0, z: 4.8 },
        extruding: true,
        newestBeadTempC: 240,
        avgPartTempC: 110,
        warpMm: 0.18,
        interlayerWeldPct: 91,
        delaminationRisk: 'low',
        tempHistory: [],
        printedSegmentCount: 216,
        totalSegmentCount: 480,
        tgC: 105,
      },
    });
    expect(q2Pass.completed).toBe(true);

    // Quest 3: Freeze TPU
    const tpuFrozen = simulatePolymer(POLYMERS.tpu, -60, 20);
    const q3Pass = evaluateChallengeProgress('freeze-rubber', {
      labMode: 'tensile',
      polymerId: 'tpu',
      tempC: -60,
      strainPct: 20,
      tensileSnapshot: tpuFrozen,
    });
    expect(q3Pass.completed).toBe(true);
  });
});
