export type Language = 'zh' | 'en';

export type PolymerId = 'pla' | 'petg' | 'abs' | 'tpu' | 'hdpe' | 'pa6' | 'ps' | 'pc';

export type PhysicalState = 'glassy' | 'transition' | 'rubbery' | 'molten';

export interface PolymerSpec {
  id: PolymerId;
  shortName: string;
  nameZh: string;
  nameEn: string;
  everydayZh: string;
  everydayEn: string;
  /** Glass transition temperature (°C) */
  tgC: number;
  /** Melting temperature (°C), null for purely amorphous polymers */
  tmC: number | null;
  /** Typical flow temperature (°C) for amorphous polymers without Tm */
  tfC: number;
  /** Nominal crystallinity fraction 0..1 */
  crystallinity: number;
  /** Glassy Young's modulus at T << Tg (MPa) */
  glassyModulusMPa: number;
  /** Room temperature (25°C) typical tensile modulus (MPa) */
  roomModulusMPa: number;
  /** Rubbery plateau modulus above Tg (MPa) */
  rubberyModulusMPa: number;
  /** Room-temp ultimate tensile strength (MPa) */
  roomUtsMPa: number;
  /** Room-temp brittle vs ductile index: 0 = very brittle, 1 = ultra ductile */
  roomDuctility: number;
  /** Room-temp nominal fracture strain (%) */
  roomElongationPct: number;
  /** 3D printing parameters (null if rarely FDM printed) */
  fdmPrint: {
    nozzleC: string;
    bedC: string;
    enclosureNeeded: boolean;
    dryBeforePrint: boolean;
    warpingRisk: 'low' | 'medium' | 'high';
    tipZh: string;
    tipEn: string;
  } | null;
  /** Accent visual theme colors for 3D chains */
  chainColorHex: string;
  crystalColorHex: string;
  /** Plain-language molecular structure explanation */
  microExplainZh: string;
  microExplainEn: string;
  /** Verifiable open data source */
  sourceRef: string;
}

export interface PolymerSimulationSnapshot {
  state: PhysicalState;
  modulusMPa: number;
  logModulus: number;
  currentStressMPa: number;
  fractureStrainPct: number;
  utsMPa: number;
  isFractured: boolean;
  /** Visual necking factor 0..0.48 */
  neckingFactor: number;
  /** Visual thermal jiggling amplitude 0.01..0.38 */
  thermalMotion: number;
  /** Hermans chain orientation order 0..0.95 */
  orientationOrder: number;
  /** Normalized stress level 0..1 for chain glow coloring */
  stressHeat: number;
  /** WLF log10(a_T) relaxation speed factor (null outside WLF window) */
  wlfLogAT: number | null;
  /** Full stress-strain curve at current T for live 2D plot */
  stressCurve: { strain: number; stress: number }[];
  /** Full E-T curve from -140°C to 300°C for live 2D plot */
  modulusCurve: { temp: number; logE: number; modulusMPa: number }[];
}

export interface TroubleshootCase {
  id: string;
  titleZh: string;
  titleEn: string;
  symptomZh: string;
  symptomEn: string;
  microCauseZh: string;
  microCauseEn: string;
  fixStepsZh: string[];
  fixStepsEn: string[];
  presetPolymer: PolymerId;
  presetTempC: number;
  presetStrainPct: number;
}
