import { describe, expect, it } from 'vitest';
import { FDM_PRINTABLE_POLYMERS, POLYMER_LIST, POLYMERS } from '../../data/polymers';
import { FdmThermalEngine, getDefaultFdmParams } from '../fdmThermalEngine';
import { VerletPolymerEngine } from '../verletPolymerEngine';

describe('VerletPolymerEngine (3D Bead-Spring Langevin Solver)', () => {
  it('initializes TypedArray buffers cleanly with zero NaN across all 8 polymers', () => {
    const engine = new VerletPolymerEngine(POLYMERS.pla);
    expect(engine.positions.length).toBe(engine.totalBeads * 3);
    expect(engine.bondIndices.length).toBe(engine.totalBonds * 2);
    expect(engine.bondIntact.length).toBe(engine.totalBonds);

    for (const pol of POLYMER_LIST) {
      engine.reset(pol);
      const t = engine.getTelemetry();
      expect(t.brokenBondCount).toBe(0);
      expect(t.isFractured).toBe(false);
      for (let i = 0; i < engine.positions.length; i++) {
        expect(Number.isFinite(engine.positions[i])).toBe(true);
      }
    }
  });

  it('exhibits brittle bond scission and stress collapse for cold PLA (25°C) and PS (25°C)', () => {
    const engine = new VerletPolymerEngine(POLYMERS.pla);
    let tel = engine.getTelemetry();
    for (let step = 0; step < 90; step++) {
      const targetStrain = Math.min(18, (step / 45) * 18);
      tel = engine.step(1 / 60, { tempC: 25, targetStrainPct: targetStrain });
    }
    const events = engine.consumeFractureEvents();
    expect(tel.brokenBondCount).toBeGreaterThan(0);
    expect(tel.fractureBurstCount).toBeGreaterThan(0);
    expect(events.length).toBeGreaterThan(0);
    expect(tel.isFractured).toBe(true);
    expect(tel.liveStressMPa).toBe(0);

    // Brittle amorphous Polystyrene (PS, 3% room elongation) snaps by 10% strain
    engine.reset(POLYMERS.ps);
    let psTel = engine.getTelemetry();
    for (let step = 0; step < 75; step++) {
      psTel = engine.step(1 / 60, { tempC: 25, targetStrainPct: Math.min(10, (step / 40) * 10) });
    }
    expect(psTel.isFractured).toBe(true);
    expect(psTel.brokenBondCount).toBeGreaterThan(0);
    expect(psTel.liveStressMPa).toBe(0);
  });

  it('allows warm PLA (75°C > Tg) to stretch past 65% intact with orientation & necking', () => {
    const engine = new VerletPolymerEngine(POLYMERS.pla);
    const t0 = engine.step(1 / 60, { tempC: 75, targetStrainPct: 0 });

    let tel = t0;
    for (let step = 0; step < 120; step++) {
      const targetStrain = Math.min(68, (step / 60) * 68);
      tel = engine.step(1 / 60, { tempC: 75, targetStrainPct: targetStrain });
    }
    expect(tel.isFractured).toBe(false);
    expect(tel.brokenRatio).toBeLessThan(0.05);
    expect(tel.orientationP2).toBeGreaterThan(t0.orientationP2 + 0.15);
    expect(tel.neckRadiusRatio).toBeLessThan(0.92);
    expect(tel.liveStressMPa).toBeGreaterThan(1);
  });

  it('breaks warm PLA bonds when pulled past its ductile fracture limit (140% strain)', () => {
    const engine = new VerletPolymerEngine(POLYMERS.pla);
    let tel = engine.getTelemetry();
    for (let step = 0; step < 160; step++) {
      const targetStrain = Math.min(140, (step / 90) * 140);
      tel = engine.step(1 / 60, { tempC: 75, targetStrainPct: targetStrain });
    }
    expect(tel.brokenBondCount).toBeGreaterThan(0);
    expect(tel.isFractured).toBe(true);
  });

  it('melts crystalline lamella anchors completely when heated past Tm (HDPE & PLA)', () => {
    const engine = new VerletPolymerEngine(POLYMERS.hdpe);
    const cold = engine.step(1 / 60, { tempC: 25, targetStrainPct: 0 });
    expect(cold.crystalIntactRatio).toBeGreaterThan(0.9);

    let melted = cold;
    for (let s = 0; s < 30; s++) {
      melted = engine.step(1 / 60, { tempC: 155, targetStrainPct: 10 }); // HDPE Tm = 132°C
    }
    expect(melted.state).toBe('molten');
    expect(melted.crystalIntactRatio).toBeLessThan(0.05);
    expect(melted.isFractured).toBe(false);
  });

  it('keeps room-temp TPU (25°C) unbroken at 115% strain but shatters frozen TPU (-60°C)', () => {
    const engine = new VerletPolymerEngine(POLYMERS.tpu);
    let roomTel = engine.getTelemetry();
    for (let s = 0; s < 140; s++) {
      roomTel = engine.step(1 / 60, { tempC: 25, targetStrainPct: Math.min(115, s * 1.5) });
    }
    expect(roomTel.isFractured).toBe(false);
    expect(roomTel.brokenBondCount).toBe(0);

    engine.reset(POLYMERS.tpu);
    let coldTel = engine.getTelemetry();
    for (let s = 0; s < 90; s++) {
      coldTel = engine.step(1 / 60, { tempC: -60, targetStrainPct: Math.min(20, s * 0.5) });
    }
    expect(coldTel.state).toBe('glassy');
    expect(coldTel.isFractured).toBe(true);
    expect(coldTel.brokenBondCount).toBeGreaterThan(0);
  });

  it('increases Hermans P2 orientation monotonically as ductile chains extend', () => {
    const engine = new VerletPolymerEngine(POLYMERS.hdpe);
    const runTo = (target: number) => {
      let tel = engine.getTelemetry();
      for (let s = 0; s < 70; s++) {
        tel = engine.step(1 / 60, { tempC: 25, targetStrainPct: target });
      }
      return tel.orientationP2;
    };
    const p0 = runTo(0);
    const p40 = runTo(40);
    const p95 = runTo(95);
    expect(p40).toBeGreaterThan(p0);
    expect(p95).toBeGreaterThan(p40);
  });

  it('resets cleanly across 20 consecutive material switches with zero residual fracture state', () => {
    const engine = new VerletPolymerEngine(POLYMERS.ps);
    for (let cycle = 0; cycle < 20; cycle++) {
      const pol = POLYMER_LIST[cycle % POLYMER_LIST.length];
      engine.reset(pol);
      const tInit = engine.getTelemetry();
      expect(tInit.brokenBondCount).toBe(0);
      expect(tInit.fractureBurstCount).toBe(0);
      expect(tInit.isFractured).toBe(false);
      // Run 25 steps of heavy pull on each
      for (let s = 0; s < 25; s++) {
        engine.step(1 / 60, { tempC: 25, targetStrainPct: 120 });
      }
    }
    engine.reset(POLYMERS.tpu);
    const finalReset = engine.getTelemetry();
    expect(finalReset.brokenBondCount).toBe(0);
    expect(finalReset.currentStrainPct).toBe(0);
  });

  it('survives 1000-step extreme parameter stress matrix with zero NaN/Infinity or particle explosion', () => {
    const engine = new VerletPolymerEngine(POLYMERS.pla);
    const dts = [1 / 120, 1 / 60, 1 / 20];
    let stepCounter = 0;

    for (const pol of POLYMER_LIST) {
      engine.reset(pol);
      const temps = [-130, pol.tgC, pol.tmC ?? pol.tfC, 280];
      for (const tempC of temps) {
        const dt = dts[stepCounter % dts.length];
        for (let k = 0; k < 32; k++) {
          const targetStrainPct = k % 2 === 0 ? 150 : 0; // violent step jumps
          const tel = engine.step(dt, { tempC, targetStrainPct });
          stepCounter++;

          expect(Number.isFinite(tel.liveStressMPa)).toBe(true);
          expect(Number.isFinite(tel.orientationP2)).toBe(true);
          expect(Number.isFinite(tel.neckRadiusRatio)).toBe(true);
          expect(Number.isFinite(tel.crystalIntactRatio)).toBe(true);
          expect(tel.brokenRatio).toBeGreaterThanOrEqual(0);
          expect(tel.brokenRatio).toBeLessThanOrEqual(1);
          expect(tel.orientationP2).toBeGreaterThanOrEqual(0);
          expect(tel.orientationP2).toBeLessThanOrEqual(1);
        }
      }

      for (let i = 0; i < engine.positions.length; i++) {
        expect(Number.isFinite(engine.positions[i])).toBe(true);
        expect(Math.abs(engine.positions[i])).toBeLessThan(1000);
        expect(Number.isFinite(engine.velocities[i])).toBe(true);
      }
    }
    expect(stepCounter).toBeGreaterThanOrEqual(1000);
  });
});

describe('FdmThermalEngine (FDM Layer Extrusion, Reptation Weld & Thermal Warping)', () => {
  it('advances nozzle layer-by-layer to 100% completion and records temperature history', () => {
    const engine = new FdmThermalEngine({ polymerId: 'pla' });
    const params = getDefaultFdmParams('pla');
    let tel = engine.getTelemetry();
    expect(tel.progressPct).toBe(0);

    for (let s = 0; s < 500; s++) {
      tel = engine.step(1 / 30, params);
      if (tel.progressPct >= 100) break;
    }
    expect(tel.progressPct).toBe(100);
    expect(tel.currentLayer).toBe(engine.totalLayers);
    expect(tel.extruding).toBe(false);
    expect(tel.tempHistory.length).toBeGreaterThan(5);
  });

  it('cools extruded segments faster when part-cooling fan speed increases', () => {
    const paramsLowFan = { ...getDefaultFdmParams('pla'), fanSpeedPct: 0 };
    const paramsHighFan = { ...getDefaultFdmParams('pla'), fanSpeedPct: 100 };

    const eLow = new FdmThermalEngine(paramsLowFan);
    const eHigh = new FdmThermalEngine(paramsHighFan);
    const tLow = eLow.seekProgress(60, paramsLowFan);
    const tHigh = eHigh.seekProgress(60, paramsHighFan);

    expect(tHigh.avgPartTempC).toBeLessThan(tLow.avgPartTempC);
    expect(tHigh.interlayerWeldPct).toBeLessThan(tLow.interlayerWeldPct);
  });

  it('monotonically reduces ABS warping when raising bed temperature, raising chamber temp, or enabling Brim', () => {
    const makeWarp = (overrides: Partial<ReturnType<typeof getDefaultFdmParams>>) => {
      const p = {
        ...getDefaultFdmParams('abs'),
        bedTempC: 40,
        chamberTempC: 24,
        fanSpeedPct: 90,
        brimEnabled: false,
        ...overrides,
      };
      const eng = new FdmThermalEngine(p);
      return eng.seekProgress(70, p).warpMm;
    };

    const wCold = makeWarp({ bedTempC: 40 });
    const wMidBed = makeWarp({ bedTempC: 75 });
    const wHotBed = makeWarp({ bedTempC: 105 });
    expect(wCold).toBeGreaterThan(2.0);
    expect(wMidBed).toBeLessThan(wCold);
    expect(wHotBed).toBeLessThan(wMidBed);

    const wChamber = makeWarp({ bedTempC: 90, chamberTempC: 60, fanSpeedPct: 20 });
    const wOpen = makeWarp({ bedTempC: 90, chamberTempC: 24, fanSpeedPct: 20 });
    expect(wChamber).toBeLessThan(wOpen);

    const wBrim = makeWarp({ brimEnabled: true });
    expect(wBrim).toBeLessThan(wCold);
  });

  it('seeks exact target progressPct within +-4% without dt-clamp truncation', () => {
    const demoAbs = {
      polymerId: 'abs' as const,
      nozzleTempC: 248,
      bedTempC: 48,
      chamberTempC: 24,
      fanSpeedPct: 80,
      printSpeedMmS: 105,
      brimEnabled: false,
    };
    const e48 = new FdmThermalEngine(demoAbs);
    const t48 = e48.seekProgress(48, demoAbs);
    expect(Math.abs(t48.progressPct - 48)).toBeLessThanOrEqual(4);
    expect(t48.currentLayer).toBeGreaterThanOrEqual(5);
    expect(t48.warpMm).toBeGreaterThanOrEqual(2.0);
    expect(t48.interlayerWeldPct).toBeLessThanOrEqual(55);
    expect(t48.delaminationRisk).toBe('high');

    const e75 = new FdmThermalEngine(demoAbs);
    const t75 = e75.seekProgress(75, demoAbs);
    expect(Math.abs(t75.progressPct - 75)).toBeLessThanOrEqual(4);
    expect(t75.warpMm).toBeGreaterThanOrEqual(2.0);
    expect(t75.interlayerWeldPct).toBeLessThanOrEqual(55);
  });

  it('achieves Challenge 2 passing target (warp <= 0.30 mm, weld >= 85%) under proper ABS enclosure tuning', () => {
    const configs = [
      {
        polymerId: 'abs' as const,
        nozzleTempC: 255,
        bedTempC: 105,
        chamberTempC: 58,
        fanSpeedPct: 15,
        printSpeedMmS: 100,
        brimEnabled: false,
      },
      {
        polymerId: 'abs' as const,
        nozzleTempC: 260,
        bedTempC: 110,
        chamberTempC: 68,
        fanSpeedPct: 0,
        printSpeedMmS: 100,
        brimEnabled: false,
      },
    ];
    for (const cfg of configs) {
      const eng = new FdmThermalEngine(cfg);
      const tel = eng.seekProgress(55, cfg);
      expect(tel.progressPct).toBeGreaterThanOrEqual(50);
      expect(tel.warpMm).toBeLessThanOrEqual(0.3);
      expect(tel.interlayerWeldPct).toBeGreaterThanOrEqual(85);
      expect(tel.delaminationRisk).toBe('low');
    }
  });

  it('dynamically flattens curled corners in real time when bed/chamber temperature is raised', () => {
    const coldAbs = {
      ...getDefaultFdmParams('abs'),
      bedTempC: 40,
      chamberTempC: 22,
      fanSpeedPct: 95,
    };
    const eng = new FdmThermalEngine(coldAbs);
    const warped = eng.seekProgress(65, coldAbs);
    expect(warped.warpMm).toBeGreaterThan(2.5);

    const cornerSegZBefore = eng.segStartMm[0 * 3 + 2];

    const hotAbs = {
      ...coldAbs,
      bedTempC: 108,
      chamberTempC: 65,
      fanSpeedPct: 0,
    };
    let flattened = warped;
    for (let s = 0; s < 60; s++) {
      flattened = eng.step(1 / 30, hotAbs);
    }
    const cornerSegZAfter = eng.segStartMm[0 * 3 + 2];

    expect(flattened.warpMm).toBeLessThan(warped.warpMm * 0.35);
    expect(cornerSegZAfter).toBeLessThan(cornerSegZBefore);
  });

  it('survives 500+ extreme FDM parameter steps across printable polymers with zero NaN or bounds overflow', () => {
    const dts = [1 / 120, 1 / 60, 1 / 20];
    let steps = 0;

    for (const pol of FDM_PRINTABLE_POLYMERS) {
      const eng = new FdmThermalEngine({ polymerId: pol.id });
      const extremes = [
        { nozzleTempC: 150, bedTempC: 15, chamberTempC: 15, fanSpeedPct: 100, printSpeedMmS: 300 },
        { nozzleTempC: 330, bedTempC: 130, chamberTempC: 90, fanSpeedPct: 0, printSpeedMmS: 20 },
      ];
      for (const ex of extremes) {
        for (let k = 0; k < 50; k++) {
          const tel = eng.step(dts[steps % dts.length], {
            polymerId: pol.id,
            ...ex,
            brimEnabled: k % 2 === 0,
          });
          steps++;
          expect(Number.isFinite(tel.warpMm)).toBe(true);
          expect(Number.isFinite(tel.interlayerWeldPct)).toBe(true);
          expect(Number.isFinite(tel.avgPartTempC)).toBe(true);
          expect(Number.isFinite(tel.newestBeadTempC)).toBe(true);
          expect(Number.isFinite(tel.nozzlePos.x)).toBe(true);
          expect(Number.isFinite(tel.nozzlePos.y)).toBe(true);
          expect(Number.isFinite(tel.nozzlePos.z)).toBe(true);
          expect(tel.warpMm).toBeGreaterThanOrEqual(0);
          expect(tel.warpMm).toBeLessThanOrEqual(6);
          expect(tel.interlayerWeldPct).toBeGreaterThanOrEqual(0);
          expect(tel.interlayerWeldPct).toBeLessThanOrEqual(100);
          expect(tel.progressPct).toBeGreaterThanOrEqual(0);
          expect(tel.progressPct).toBeLessThanOrEqual(100);
        }
      }
    }
    expect(steps).toBeGreaterThanOrEqual(500);
  });
});
