import { ComparePreset, LabChallenge } from '../types';

/**
 * Three high-contrast side-by-side experiment presets for Lab 3 (Compare Dual Lab).
 */
export const COMPARE_PRESETS: ComparePreset[] = [
  {
    id: 'pla-cold-vs-warm',
    titleZh: '冷热同种 PLA：25°C 一拉就断 vs 75°C 狂拉不断',
    titleEn: 'Cold vs Warm PLA: 25°C Brittle Snap vs 75°C Ductile Stretch',
    subtitleZh: '同一种塑料，跨过变软温度 Tg (60°C) 后分子链瞬间解冻，韧性暴涨十几倍！',
    subtitleEn: 'Same polymer across Tg (60°C): frozen glassy bonds snap early while warmed chains uncoil cleanly.',
    left: {
      polymerId: 'pla',
      tempC: 25,
      labelZh: '左：室温 PLA (25°C < Tg)',
      labelEn: 'Left: Cold PLA (25°C < Tg)',
    },
    right: {
      polymerId: 'pla',
      tempC: 75,
      labelZh: '右：热水中 PLA (75°C > Tg)',
      labelEn: 'Right: Warm PLA (75°C > Tg)',
    },
    recommendedMaxStrainPct: 85,
  },
  {
    id: 'pla-vs-tpu',
    titleZh: '同温 25°C 对比：硬脆 PLA vs 软弹 TPU',
    titleEn: 'Both at 25°C: Rigid PLA vs Elastic TPU',
    subtitleZh: 'PLA 的 Tg 在 +60°C（已冻僵），TPU 的 Tg 在 -35°C（像橡皮筋一样柔软能扯）。',
    subtitleEn: 'At 25°C, PLA sits deep in its glassy regime (Tg 60°C) while TPU operates far in its rubbery plateau (Tg -35°C).',
    left: {
      polymerId: 'pla',
      tempC: 25,
      labelZh: '左：PLA (Tg = +60°C)',
      labelEn: 'Left: PLA (Tg = +60°C)',
    },
    right: {
      polymerId: 'tpu',
      tempC: 25,
      labelZh: '右：TPU 弹性体 (Tg = -35°C)',
      labelEn: 'Right: TPU Elastomer (Tg = -35°C)',
    },
    recommendedMaxStrainPct: 110,
  },
  {
    id: 'tpu-frozen-vs-room',
    titleZh: '液氮冰冻对比：-60°C 冻成玻璃的 TPU vs 25°C 弹性 TPU',
    titleEn: 'Cryo-Freeze Test: -60°C Frozen TPU vs 25°C Rubbery TPU',
    subtitleZh: '哪怕是防摔手机壳橡皮筋，冻到低于它的 Tg (-35°C) 也会变得像玻璃一样一掰就碎！',
    subtitleEn: 'Even ultra-stretchy TPU freezes into brittle glass once cooled below its -35°C glass transition.',
    left: {
      polymerId: 'tpu',
      tempC: -60,
      labelZh: '左：冰冻 TPU (-60°C < Tg)',
      labelEn: 'Left: Cryo TPU (-60°C < Tg)',
    },
    right: {
      polymerId: 'tpu',
      tempC: 25,
      labelZh: '右：室温 TPU (25°C > Tg)',
      labelEn: 'Right: Room TPU (25°C > Tg)',
    },
    recommendedMaxStrainPct: 90,
  },
];

/**
 * Three 30-second interactive mini-challenges with deterministic physics evaluation.
 */
export const LAB_CHALLENGES: LabChallenge[] = [
  {
    id: 'rescue-pla',
    labMode: 'tensile',
    titleZh: '第 1 关：把一掰就断的 PLA “加热救活”',
    titleEn: 'Quest 1: Rescue Brittle PLA with Heat',
    goalZh: '室温 25°C 的 PLA 一拉就断！请升高温度跨过变软点 Tg (60°C)，在不拉断的前提下把样条拉长超过 60%。',
    goalEn: 'Room-temp PLA snaps cleanly under tiny tension. Warm it past Tg (60°C) without melting it and stretch beyond 60% intact!',
    badgeZh: '温控大师',
    badgeEn: 'Tg Whisperer',
    initialState: {
      polymerId: 'pla',
      tempC: 25,
      strainPct: 12,
    },
  },
  {
    id: 'tame-abs-warp',
    labMode: 'fdm',
    titleZh: '第 2 关：驯服 ABS 3D 打印翘边与层裂',
    titleEn: 'Quest 2: Tame ABS Warping & Weak Layers',
    goalZh: '当前冷床+强风导致 ABS 四角狂翘！请调高热床、打开高温封箱并关小冷却风扇，待打印进度 ≥ 35% 时将翘边压到 0.30 mm 以下且层间强度 > 85%。',
    goalEn: 'Cold bed + full fan causes severe ABS corner curl! Raise bed & chamber heat, dial back cooling fan, and hold warp ≤ 0.30 mm with weld ≥ 85% (progress ≥ 35%).',
    badgeZh: '零翘边打印大师',
    badgeEn: 'Zero-Warp Maker',
    initialState: {
      polymerId: 'abs',
      tempC: 25,
      strainPct: 0,
      fdmParams: {
        polymerId: 'abs',
        nozzleTempC: 245,
        bedTempC: 45,
        chamberTempC: 24,
        fanSpeedPct: 95,
        printSpeedMmS: 100,
        brimEnabled: false,
      },
    },
  },
  {
    id: 'freeze-rubber',
    labMode: 'tensile',
    titleZh: '第 3 关：把软弹橡皮筋 TPU 冻成脆玻璃并拉断',
    titleEn: 'Quest 3: Freeze Elastic TPU into Brittle Glass',
    goalZh: '防摔手机壳 TPU 常温怎么扯都不断。请将温度降到它的 Tg (-35°C) 以下让它冻硬（模量 ≥ 1000 MPa），然后轻轻一拉让它脆断！',
    goalEn: 'Stretchy TPU refuses to break at room temp. Cool it deep below Tg (-35°C) until glassy (E ≥ 1000 MPa), then pull to snap it!',
    badgeZh: '低温脆断猎手',
    badgeEn: 'Cryo Fracture Pro',
    initialState: {
      polymerId: 'tpu',
      tempC: 25,
      strainPct: 80,
    },
  },
];
