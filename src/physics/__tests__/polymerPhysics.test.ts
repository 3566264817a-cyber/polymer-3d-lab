import { describe, expect, it } from 'vitest';
import { POLYMER_LIST, POLYMERS } from '../../data/polymers';
import {
  classifyPhysicalState,
  computeModulusMPa,
  computeWlfLogAT,
  simulatePolymer,
} from '../polymerPhysics';

describe('Polymer3DLab Physics Kernel & Material Database Invariants', () => {
  it('enforces physical consistency Tg < Tm/Tf and glassy > rubbery modulus for all 8 polymers', () => {
    for (const p of POLYMER_LIST) {
      if (p.tmC !== null) {
        expect(p.tgC).toBeLessThan(p.tmC);
      }
      expect(p.tgC).toBeLessThan(p.tfC);
      expect(p.glassyModulusMPa).toBeGreaterThan(p.rubberyModulusMPa);
      expect(p.crystallinity).toBeGreaterThanOrEqual(0);
      expect(p.crystallinity).toBeLessThanOrEqual(1);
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
    // At T = Tg + 51.6°C, log10(a_T) = -17.44 * 51.6 / (51.6 + 51.6) = -8.72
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
});
