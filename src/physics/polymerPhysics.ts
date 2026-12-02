import {
  ChallengeEvalContext,
  ChallengeProgressResult,
  PhysicalState,
  PolymerSimulationSnapshot,
  PolymerSpec,
} from '../types';

/**
 * Coarse-grained polymer physics & thermodynamic constitutive model.
 * Explicitly models:
 *  - Temperature-dependent tensile modulus E(T) across Glassy -> Tg -> Rubbery/Crystalline Plateau -> Tm/Tf Melt
 *  - Universal WLF relaxation shift factor log10(a_T) near Tg (C1=17.44, C2=51.6 K)
 *  - Temperature-dependent stress-strain constitutive response (brittle glassy, ductile necking, rubbery Neo-Hookean, viscous melt)
 *  - Dual-specimen comparison & pure challenge evaluation
 */

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function sigmoid(x: number): number {
  return 1 / (1 + Math.exp(-Math.max(-35, Math.min(35, x))));
}

/**
 * Compute temperature-dependent tensile modulus E(T) in MPa.
 * Uses smooth log10(E) transitions at Tg (glass transition) and Tm/Tf (melting/viscous flow),
 * preserving a crystallinity-supported plateau between Tg and Tm for semi-crystalline polymers.
 */
export function computeModulusMPa(polymer: PolymerSpec, tempC: number): number {
  const safeT = clamp(tempC, -220, 500);
  const logEg = Math.log10(Math.max(1, polymer.glassyModulusMPa));
  const plateauMPa =
    polymer.tmC !== null
      ? Math.max(
          polymer.rubberyModulusMPa,
          polymer.glassyModulusMPa * Math.pow(polymer.crystallinity, 1.85) * 0.45
        )
      : polymer.rubberyModulusMPa;
  const logEp = Math.log10(Math.max(0.5, plateauMPa));
  const logEmelt = -0.7; // ~0.2 MPa molten flow stiffness

  const fTg = sigmoid((safeT - polymer.tgC) / 5.2);
  const flowTemp = polymer.tmC !== null ? polymer.tmC : polymer.tfC;
  const flowWidth = polymer.tmC !== null ? 4.2 : 12.0;
  const fFlow = sigmoid((safeT - flowTemp) / flowWidth);

  const logE = logEg - (logEg - logEp) * fTg - (logEp - logEmelt) * fFlow;
  return Math.pow(10, logE);
}

/** Classify physical state of the polymer at temperature T. */
export function classifyPhysicalState(polymer: PolymerSpec, tempC: number): PhysicalState {
  const safeT = clamp(tempC, -220, 500);
  const meltPoint = polymer.tmC !== null ? polymer.tmC - 5 : polymer.tfC - 12;
  if (safeT >= meltPoint) return 'molten';
  if (safeT < polymer.tgC - 8) return 'glassy';
  if (safeT <= polymer.tgC + 10) return 'transition';
  return 'rubbery';
}

/**
 * Universal Williams-Landel-Ferry (WLF) shift factor log10(a_T)
 * valid in [Tg, Tg + 100°C]: log10(a_T) = -C1*(T - Tg) / (C2 + (T - Tg))
 */
export function computeWlfLogAT(polymer: PolymerSpec, tempC: number): number | null {
  if (!Number.isFinite(tempC)) return null;
  const dT = tempC - polymer.tgC;
  if (dT < -2 || dT > 105) return null;
  const C1 = 17.44;
  const C2 = 51.6;
  const denom = C2 + dT;
  if (Math.abs(denom) < 1e-6) return null;
  return (-C1 * dT) / denom;
}

/**
 * Compute temperature-adjusted fracture strain (%).
 */
export function computeFractureStrainPct(polymer: PolymerSpec, tempC: number): number {
  const safeT = clamp(tempC, -220, 500);
  const state = classifyPhysicalState(polymer, safeT);
  if (state === 'molten') return 160;

  const fSoft = sigmoid((safeT - polymer.tgC) / 8.0);
  const deepGlassFactor = sigmoid((safeT - (polymer.tgC - 35)) / 15.0);

  if (safeT < polymer.tgC - 10) {
    const baseBrittle = polymer.tgC > 25 ? polymer.roomElongationPct : 6 + polymer.crystallinity * 8;
    return Math.max(2.5, Math.min(145, baseBrittle * (0.45 + 0.55 * deepGlassFactor)));
  }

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
  const safeT = clamp(tempC, -220, 500);
  const safeStrain = clamp(strainPct, 0, 300);
  if (safeStrain <= 0) return 0;
  if (safeStrain > fractureStrainPct) return 0;

  const eps = safeStrain / 100;
  const state = classifyPhysicalState(polymer, safeT);

  if (state === 'molten') {
    return Math.min(1.8, 0.35 * Math.tanh(eps * 2.5));
  }

  if (state === 'rubbery' && (polymer.tmC === null || polymer.roomModulusMPa < 150) && polymer.crystallinity < 0.3) {
    const lam = 1 + eps;
    const shearG = modulusMPa / 3;
    const neoHookean = shearG * (lam - 1 / (lam * lam));
    const lockBoost = 1 + 0.45 * Math.pow(eps / Math.max(0.6, fractureStrainPct / 100), 2.4);
    return Math.max(0, neoHookean * lockBoost);
  }

  const tempRatio = Math.max(0.06, Math.min(1.35, modulusMPa / Math.max(1, polymer.roomModulusMPa)));
  const yieldStress = Math.max(3.5, polymer.roomUtsMPa * Math.pow(tempRatio, 0.72));
  const yieldStrain = Math.max(0.012, Math.min(0.08, (yieldStress / Math.max(10, modulusMPa)) * 1.25));

  if (eps <= yieldStrain) {
    const u = eps / yieldStrain;
    return yieldStress * (1.28 * u - 0.28 * u * u);
  }

  const post = eps - yieldStrain;
  const maxPost = Math.max(0.02, fractureStrainPct / 100 - yieldStrain);
  const normPost = Math.min(1, post / maxPost);

  const neckDrop = polymer.crystallinity > 0.25 || state === 'transition' ? 0.16 : 0.09;
  const plateau = yieldStress * (1 - neckDrop * (1 - Math.exp(-post * 18)));
  const hardening = yieldStress * (0.28 + 0.32 * polymer.crystallinity) * Math.pow(normPost, 2.2);
  return Math.max(0, plateau + hardening);
}

/** Generate complete live physics snapshot for 2D charts & material state summary. */
export function simulatePolymer(
  polymer: PolymerSpec,
  tempC: number,
  strainPct: number
): PolymerSimulationSnapshot {
  const safeT = clamp(tempC, -220, 500);
  const safeStrain = clamp(strainPct, 0, 200);
  const state = classifyPhysicalState(polymer, safeT);
  const modulusMPa = computeModulusMPa(polymer, safeT);
  const fractureStrainPct = computeFractureStrainPct(polymer, safeT);
  const isFractured = safeStrain > fractureStrainPct && state !== 'molten';

  const curveMax = Math.min(150, Math.max(15, Math.ceil(fractureStrainPct * 1.15)));
  const stressCurve: { strain: number; stress: number }[] = [];
  let utsMPa = 0;
  const steps = 120;
  for (let i = 0; i <= steps; i++) {
    const s = (curveMax * i) / steps;
    const sig = evaluateStressMPa(polymer, safeT, s, modulusMPa, fractureStrainPct);
    if (sig > utsMPa) utsMPa = sig;
    stressCurve.push({ strain: Number(s.toFixed(2)), stress: Number(sig.toFixed(3)) });
  }

  const currentStressMPa = evaluateStressMPa(polymer, safeT, safeStrain, modulusMPa, fractureStrainPct);

  const modulusCurve: { temp: number; logE: number; modulusMPa: number }[] = [];
  for (let t = -140; t <= 300; t += 4) {
    const E = computeModulusMPa(polymer, t);
    modulusCurve.push({ temp: t, logE: Math.log10(Math.max(0.05, E)), modulusMPa: E });
  }

  const clampedStrain = isFractured ? fractureStrainPct : safeStrain;
  const strainRatio = clampedStrain / 150;
  const neckingBase = state === 'glassy' && fractureStrainPct < 12 ? 0.08 : 0.44;
  const neckingFactor = Math.min(0.46, Math.sqrt(Math.max(0, clampedStrain / 100)) * neckingBase);

  const fTg = sigmoid((safeT - polymer.tgC) / 7.5);
  const fMelt = sigmoid((safeT - (polymer.tmC ?? polymer.tfC)) / 8.0);
  const thermalMotion = 0.018 + 0.14 * fTg + 0.22 * fMelt;

  const orientationOrder = Math.min(0.94, 0.08 + 0.86 * (1 - Math.exp(-strainRatio * 3.4)));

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
    wlfLogAT: computeWlfLogAT(polymer, safeT),
    stressCurve,
    modulusCurve,
  };
}

/** Generate side-by-side comparison snapshots for Lab 3 (Compare Dual Lab). */
export function simulateComparePair(
  leftPolymer: PolymerSpec,
  leftTempC: number,
  rightPolymer: PolymerSpec,
  rightTempC: number,
  strainPct: number
): { left: PolymerSimulationSnapshot; right: PolymerSimulationSnapshot } {
  return {
    left: simulatePolymer(leftPolymer, leftTempC, strainPct),
    right: simulatePolymer(rightPolymer, rightTempC, strainPct),
  };
}

/**
 * Pure deterministic evaluator for interactive 30-second lab challenges.
 */
export function evaluateChallengeProgress(
  challengeId: string,
  ctx: ChallengeEvalContext
): ChallengeProgressResult {
  if (challengeId === 'rescue-pla') {
    const isPla = ctx.polymerId === 'pla';
    const warmNotMolten = isPla && ctx.tempC >= 65 && ctx.tensileSnapshot.state !== 'molten';
    const isBroken = ctx.verletTelemetry ? ctx.verletTelemetry.isFractured : ctx.tensileSnapshot.isFractured;
    const stretchedIntact = isPla && warmNotMolten && ctx.strainPct >= 60 && !isBroken;

    const criteria = [
      {
        id: 'material',
        labelZh: '选定材料为 PLA 聚乳酸',
        labelEn: 'Polymer is PLA',
        met: isPla,
      },
      {
        id: 'heated',
        labelZh: '温度升过 Tg（65°C ~ 165°C，未熔化）',
        labelEn: 'Warm past Tg (65°C – 165°C, unmelted)',
        met: warmNotMolten,
      },
      {
        id: 'stretched',
        labelZh: '保持不断裂且拉伸超过 60%',
        labelEn: 'Stretch past 60% intact',
        met: stretchedIntact,
      },
    ];
    const metCount = criteria.filter((c) => c.met).length;
    const completed = metCount === criteria.length;

    let hintZh = '先把温度拖过 PLA 的变软点 Tg (60°C)，比如调到 72°C。';
    let hintEn = 'First drag temperature past PLA Tg (60°C), e.g. 72°C.';
    if (!isPla) {
      hintZh = '请先切换回 PLA 聚乳酸来挑战此关。';
      hintEn = 'Switch back to PLA to attempt this quest.';
    } else if (ctx.tensileSnapshot.state === 'molten') {
      hintZh = '温度太高把 PLA 熔化流淌了！请降到 68–110°C 之间。';
      hintEn = 'Too hot—PLA melted! Lower temperature into 68–110°C.';
    } else if (warmNotMolten && isBroken) {
      hintZh = '样条此前已断键，点击“重置试样”后再拉到 60% 以上即可通关！';
      hintEn = 'Specimen fractured earlier—hit Reset and pull past 60%!';
    } else if (warmNotMolten && !stretchedIntact) {
      hintZh = '漂亮，PLA 已经跨过 Tg 变软了！现在拉动应变滑块（或自动拉伸）超过 60%！';
      hintEn = 'Nice—PLA softened past Tg! Now pull strain past 60%!';
    } else if (completed) {
      hintZh = '通关成功！PLA 跨过 Tg 后链段苏醒，从脆塑料秒变可拉长高韧材料！';
      hintEn = 'Quest Complete! Crossing Tg unlocked chain mobility and large ductile stretch!';
    }

    return {
      challengeId,
      completed,
      progressPct: Math.round((metCount / criteria.length) * 100),
      hintZh,
      hintEn,
      criteria,
    };
  }

  if (challengeId === 'tame-abs-warp') {
    const fdm = ctx.fdmTelemetry;
    const activePolymer = ctx.fdmParams?.polymerId ?? ctx.polymerId;
    const isAbs = activePolymer === 'abs';
    const progressOk = Boolean(fdm && fdm.progressPct >= 35);
    const hasSamples = Boolean(fdm && fdm.progressPct >= 10);
    const lowWarp = Boolean(isAbs && hasSamples && fdm!.warpMm <= 0.3);
    const strongWeld = Boolean(isAbs && hasSamples && fdm!.interlayerWeldPct >= 85);

    const criteria = [
      {
        id: 'polymer',
        labelZh: '3D 打印材料为 ABS 工程塑料',
        labelEn: 'Printing ABS filament',
        met: isAbs,
      },
      {
        id: 'progress',
        labelZh: '打印进度 ≥ 35%（充分积累多层热应力测试）',
        labelEn: 'Print progress ≥ 35%',
        met: progressOk,
      },
      {
        id: 'low-warp',
        labelZh: '边角翘曲高度 ≤ 0.30 mm',
        labelEn: 'Corner warp ≤ 0.30 mm',
        met: lowWarp,
      },
      {
        id: 'strong-weld',
        labelZh: '层间焊接强度 ≥ 85%',
        labelEn: 'Interlayer weld ≥ 85%',
        met: strongWeld,
      },
    ];
    const metCount = criteria.filter((c) => c.met).length;
    const completed = metCount === criteria.length;

    let hintZh = '调高热床至 100–110°C、开启封箱（腔温 ≥ 50°C），并将风扇降到 0–15%！';
    let hintEn = 'Raise bed to 100–110°C, heat enclosure ≥ 50°C, and turn fan down to 0–15%!';
    if (!isAbs) {
      hintZh = '请在 3D 打印模拟器中选择 ABS 材料。';
      hintEn = 'Select ABS in the 3D Printer Lab.';
    } else if (!hasSamples) {
      hintZh = '正在逐层打印中，先把热床升到 100°C、开封箱并关小风扇，等待打印铺开！';
      hintEn = 'Printing starting—raise bed to ~100°C, heat chamber, and cut fan while layers build.';
    } else if (completed) {
      hintZh = '通关成功！上下温差缩小且层间充分蠕动扩散，翘边压平、层纹焊死！';
      hintEn = 'Quest Complete! Controlled thermal gradient eliminated warp and maximized reptation weld!';
    } else if (!lowWarp) {
      hintZh = `当前翘边 ${fdm!.warpMm.toFixed(2)} mm 仍偏大，再升高热床/封箱温度或开启 Brim 裙边！`;
      hintEn = `Warp is still ${fdm!.warpMm.toFixed(2)} mm—raise bed/chamber temp or enable Brim!`;
    } else if (!strongWeld) {
      hintZh = `当前层间结合 ${fdm!.interlayerWeldPct.toFixed(0)}%，请调低冷却风扇或适当升高喷头温度！`;
      hintEn = `Interlayer weld is ${fdm!.interlayerWeldPct.toFixed(0)}%—lower fan or raise nozzle temp!`;
    } else if (!progressOk) {
      hintZh = `参数已达标！继续打印到 35% 以上（当前 ${fdm!.progressPct.toFixed(0)}%）即可锁定通关。`;
      hintEn = `Parameters look great! Let printing reach 35% (now ${fdm!.progressPct.toFixed(0)}%) to verify.`;
    }

    return {
      challengeId,
      completed,
      progressPct: Math.round((metCount / criteria.length) * 100),
      hintZh,
      hintEn,
      criteria,
    };
  }

  if (challengeId === 'freeze-rubber') {
    const isTpu = ctx.polymerId === 'tpu';
    const frozenGlassy =
      isTpu &&
      ctx.tempC <= -45 &&
      ctx.tensileSnapshot.state === 'glassy' &&
      ctx.tensileSnapshot.modulusMPa >= 1000;
    const isBroken = ctx.verletTelemetry ? ctx.verletTelemetry.isFractured : ctx.tensileSnapshot.isFractured;
    const snapped = frozenGlassy && isBroken && ctx.strainPct >= 5;

    const criteria = [
      {
        id: 'material',
        labelZh: '选定材料为 TPU 弹性体',
        labelEn: 'Polymer is TPU',
        met: isTpu,
      },
      {
        id: 'frozen',
        labelZh: '降温至 Tg (-35°C) 以下进入玻璃态（E ≥ 1000 MPa）',
        labelEn: 'Cool below Tg (-35°C) to glassy state (E ≥ 1 GPa)',
        met: frozenGlassy,
      },
      {
        id: 'snapped',
        labelZh: '拉扯样条直至发生低温脆断',
        labelEn: 'Pull until cryo-brittle fracture occurs',
        met: snapped,
      },
    ];
    const metCount = criteria.filter((c) => c.met).length;
    const completed = metCount === criteria.length;

    let hintZh = '把温度滑块向左拖到 -55°C 以下（跨过 TPU 的 Tg = -35°C）。';
    let hintEn = 'Drag temperature below -55°C (past TPU Tg = -35°C).';
    if (!isTpu) {
      hintZh = '请先切换回 TPU 弹性体来挑战此关。';
      hintEn = 'Switch back to TPU to attempt this quest.';
    } else if (frozenGlassy && !snapped) {
      hintZh = 'TPU 已冻成硬玻璃（模量暴涨几十倍）！现在稍微拉长一点（≥ 8%）就会啪地脆断！';
      hintEn = 'TPU is now frozen glassy! Pull slightly (≥ 8%) to snap it!';
    } else if (completed) {
      hintZh = '通关成功！原来橡胶冻到 Tg 以下也会彻底失去弹性、一掰就碎！';
      hintEn = 'Quest Complete! Below Tg even flexible elastomers freeze into brittle glass!';
    }

    return {
      challengeId,
      completed,
      progressPct: Math.round((metCount / criteria.length) * 100),
      hintZh,
      hintEn,
      criteria,
    };
  }

  return {
    challengeId,
    completed: false,
    progressPct: 0,
    hintZh: '未知挑战任务',
    hintEn: 'Unknown challenge',
    criteria: [],
  };
}
