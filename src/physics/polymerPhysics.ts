import { PhysicalState, PolymerSimulationSnapshot, PolymerSpec } from '../types';

/**
 * Phenomenological coarse-grained polymer physics model for interactive education.
 * Explicitly models:
 *  - Temperature-dependent tensile modulus E(T) across Glassy -> Tg -> Rubbery/Crystalline Plateau -> Tm/Tf Melt
 *  - Universal WLF relaxation shift factor log10(a_T) near Tg (C1=17.44, C2=51.6 K)
 *  - Temperature-dependent stress-strain constitutive response (brittle glassy, ductile necking, rubbery Neo-Hookean, viscous melt)
 */

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, x))));
}

/**
 * Compute temperature-dependent tensile modulus E(T) in MPa.
 * Uses smooth log10(E) transitions at Tg (glass transition) and Tm/Tf (melting/viscous flow),
 * preserving a crystallinity-supported plateau between Tg and Tm for semi-crystalline polymers.
 */
export function computeModulusMPa(polymer: PolymerSpec, tempC: number): number {
  const logEg = Math.log10(Math.max(1, polymer.glassyModulusMPa));
  // Semi-crystalline polymers keep higher plateau modulus between Tg and Tm
  const plateauMPa =
    polymer.tmC !== null
      ? Math.max(
          polymer.rubberyModulusMPa,
          polymer.glassyModulusMPa * Math.pow(polymer.crystallinity, 1.85) * 0.45
        )
      : polymer.rubberyModulusMPa;
  const logEp = Math.log10(Math.max(0.5, plateauMPa));
  const logEmelt = -0.7; // ~0.2 MPa molten flow stiffness

  // Glass transition drop centered at Tg (width ~5.5°C)
  const fTg = sigmoid((tempC - polymer.tgC) / 5.2);

  // Melting / flow drop centered at Tm (sharp, width ~4°C) or Tf for amorphous (broader, width ~12°C)
  const flowTemp = polymer.tmC !== null ? polymer.tmC : polymer.tfC;
  const flowWidth = polymer.tmC !== null ? 4.2 : 12.0;
  const fFlow = sigmoid((tempC - flowTemp) / flowWidth);

  const logE = logEg - (logEg - logEp) * fTg - (logEp - logEmelt) * fFlow;
  return Math.pow(10, logE);
}

/** Classify physical state of the polymer at temperature T. */
export function classifyPhysicalState(polymer: PolymerSpec, tempC: number): PhysicalState {
  const meltPoint = polymer.tmC !== null ? polymer.tmC - 5 : polymer.tfC - 12;
  if (tempC >= meltPoint) return 'molten';
  if (tempC < polymer.tgC - 8) return 'glassy';
  if (tempC <= polymer.tgC + 10) return 'transition';
  return 'rubbery';
}

/**
 * Universal Williams-Landel-Ferry (WLF) shift factor log10(a_T)
 * valid in [Tg, Tg + 100°C]: log10(a_T) = -C1*(T - Tg) / (C2 + (T - Tg))
 */
export function computeWlfLogAT(polymer: PolymerSpec, tempC: number): number | null {
  const dT = tempC - polymer.tgC;
  if (dT < -2 || dT > 105) return null;
  const C1 = 17.44;
  const C2 = 51.6;
  return (-C1 * dT) / (C2 + dT);
}

/**
 * Compute constitutive stress (MPa) at a given strain (%) and temperature (°C),
 * along with temperature-adjusted fracture strain (%).
 */
export function computeFractureStrainPct(polymer: PolymerSpec, tempC: number): number {
  const state = classifyPhysicalState(polymer, tempC);
  if (state === 'molten') return 160;

  // Below Tg: ductility drops sharply as T goes deeper into glassy regime
  const fSoft = sigmoid((tempC - polymer.tgC) / 8.0);
  const deepGlassFactor = sigmoid((tempC - (polymer.tgC - 35)) / 15.0);

  if (tempC < polymer.tgC - 10) {
    // Glassy state: scale around roomElongationPct if 25°C is glassy, else freeze brittle (~4-12%)
    const baseBrittle = polymer.tgC > 25 ? polymer.roomElongationPct : 6 + polymer.crystallinity * 8;
    return Math.max(2.5, Math.min(145, baseBrittle * (0.45 + 0.55 * deepGlassFactor)));
  }

  // Transition & Rubbery state: dramatic jump in stretchability!
  const rubberStretch = Math.min(150, Math.max(95, polymer.roomElongationPct * 1.15));
  const base = polymer.tgC > 25 ? polymer.roomElongationPct : 10;
  return Math.min(150, base + (rubberStretch - base) * fSoft);
}

export function evaluateStressMPa(
  polymer: PolymerSpec,
  tempC: number,
  strainPct: number,
  modulusMPa: number,
  fractureStrainPct: number
): number {
  if (strainPct <= 0) return 0;
  if (strainPct > fractureStrainPct) return 0;

  const eps = strainPct / 100; // dimensionless engineering strain
  const state = classifyPhysicalState(polymer, tempC);

  if (state === 'molten') {
    // Low-stress viscous flow
    return Math.min(1.8, 0.35 * Math.tanh(eps * 2.5));
  }

  // Rubbery / Elastomeric Neo-Hookean + Langevin upturn (finite extensibility)
  if (state === 'rubbery' && polymer.crystallinity < 0.35) {
    const lam = 1 + eps;
    const shearG = modulusMPa / 3;
    const neoHookean = shearG * (lam - 1 / (lam * lam));
    // Chain-locking strain stiffening near high stretch
    const lockBoost = 1 + 0.45 * Math.pow(eps / Math.max(0.6, fractureStrainPct / 100), 2.4);
    return Math.max(0, neoHookean * lockBoost);
  }

  // Glassy or Semi-Crystalline Elastic -> Yield -> Necking -> Strain Hardening
  const tempRatio = Math.max(0.06, Math.min(1.35, modulusMPa / Math.max(1, polymer.roomModulusMPa)));
  const yieldStress = Math.max(3.5, polymer.roomUtsMPa * Math.pow(tempRatio, 0.72));
  const yieldStrain = Math.max(0.012, Math.min(0.08, (yieldStress / Math.max(10, modulusMPa)) * 1.25));

  if (eps <= yieldStrain) {
    // Smooth elastic rise with slight roll-off near yield
    const u = eps / yieldStrain;
    return yieldStress * (1.28 * u - 0.28 * u * u);
  }

  // Post-yield necking drop + cold-drawing plateau + orientational strain hardening
  const post = eps - yieldStrain;
  const maxPost = Math.max(0.02, fractureStrainPct / 100 - yieldStrain);
  const normPost = Math.min(1, post / maxPost);

  const neckDrop = polymer.crystallinity > 0.25 || state === 'transition' ? 0.16 : 0.09;
  const plateau = yieldStress * (1 - neckDrop * (1 - Math.exp(-post * 18)));
  const hardening = yieldStress * (0.28 + 0.32 * polymer.crystallinity) * Math.pow(normPost, 2.2);
  return Math.max(0, plateau + hardening);
}

/** Generate complete live physics snapshot for 3D scene + synced 2D charts. */
export function simulatePolymer(
  polymer: PolymerSpec,
  tempC: number,
  strainPct: number
): PolymerSimulationSnapshot {
  const state = classifyPhysicalState(polymer, tempC);
  const modulusMPa = computeModulusMPa(polymer, tempC);
  const fractureStrainPct = computeFractureStrainPct(polymer, tempC);
  const isFractured = strainPct > fractureStrainPct && state !== 'molten';

  // Generate live Stress-Strain curve up to fracture (or 150%)
  const curveMax = Math.min(150, Math.max(15, Math.ceil(fractureStrainPct * 1.15)));
  const stressCurve: { strain: number; stress: number }[] = [];
  let utsMPa = 0;
  const steps = 120;
  for (let i = 0; i <= steps; i++) {
    const s = (curveMax * i) / steps;
    const sig = evaluateStressMPa(polymer, tempC, s, modulusMPa, fractureStrainPct);
    if (sig > utsMPa) utsMPa = sig;
    stressCurve.push({ strain: Number(s.toFixed(2)), stress: Number(sig.toFixed(3)) });
  }

  const currentStressMPa = evaluateStressMPa(polymer, tempC, strainPct, modulusMPa, fractureStrainPct);

  // Generate live E-T master curve (-140°C to 300°C)
  const modulusCurve: { temp: number; logE: number; modulusMPa: number }[] = [];
  for (let t = -140; t <= 300; t += 4) {
    const E = computeModulusMPa(polymer, t);
    modulusCurve.push({ temp: t, logE: Math.log10(Math.max(0.05, E)), modulusMPa: E });
  }

  // Visual 3D deformation couplings
  const clampedStrain = isFractured ? fractureStrainPct : strainPct;
  const strainRatio = clampedStrain / 150;
  const neckingBase = state === 'glassy' && fractureStrainPct < 12 ? 0.08 : 0.44;
  const neckingFactor = Math.min(0.46, Math.sqrt(Math.max(0, clampedStrain / 100)) * neckingBase);

  // Thermal micro-Brownian jiggling wakes up sharply across Tg and explodes above Tm
  const fTg = sigmoid((tempC - polymer.tgC) / 7.5);
  const fMelt = sigmoid((tempC - (polymer.tmC ?? polymer.tfC)) / 8.0);
  const thermalMotion = 0.018 + 0.14 * fTg + 0.22 * fMelt;

  // Hermans chain orientation order P2 grows as specimen stretches
  const orientationOrder = Math.min(0.94, 0.08 + 0.86 * (1 - Math.exp(-strainRatio * 3.4)));

  // Normalized stress heat (0..1) drives glowing red bond tension in 3D chains
  const stressHeat = isFractured
    ? 0.05
    : Math.min(1, currentStressMPa / Math.max(4, utsMPa * 0.95));

  return {
    state,
    modulusMPa,
    logModulus: Math.log10(Math.max(0.05, modulusMPa)),
    currentStressMPa,
    fractureStrainPct,
    utsMPa,
    isFractured,
    neckingFactor,
    thermalMotion,
    orientationOrder,
    stressHeat,
    wlfLogAT: computeWlfLogAT(polymer, tempC),
    stressCurve,
    modulusCurve,
  };
}
