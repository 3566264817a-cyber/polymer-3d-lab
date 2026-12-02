export type Language = 'zh' | 'en';

export type PolymerId = 'pla' | 'petg' | 'abs' | 'tpu' | 'hdpe' | 'pa6' | 'ps' | 'pc';

export type PhysicalState = 'glassy' | 'transition' | 'rubbery' | 'molten';

export type LabMode = 'tensile' | 'fdm' | 'compare' | 'ashby';

export type CameraPreset = 'overview' | 'macro' | 'fracture';

export interface ViewportExportHandle {
  capturePng: () => string | null;
  recordWebm: (durationMs?: number) => Promise<Blob | null>;
}

export interface FdmPrintGuide {
  nozzleC: string;
  bedC: string;
  nozzleDefaultC: number;
  bedDefaultC: number;
  chamberDefaultC: number;
  fanDefaultPct: number;
  enclosureNeeded: boolean;
  dryBeforePrint: boolean;
  warpingRisk: 'low' | 'medium' | 'high';
  tipZh: string;
  tipEn: string;
}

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
  /** Linear thermal expansion coefficient (1/K) for shrinkage/warp modeling */
  ctePerK: number;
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
  fdmPrint: FdmPrintGuide | null;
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

export interface VerletStepParams {
  tempC: number;
  targetStrainPct: number;
  /** Optional Langevin viscous damping factor override */
  damping?: number;
  /** Optional thermal noise amplitude multiplier (default 1.0) */
  thermalScale?: number;
  /** When true, freezes integration and returns latest telemetry */
  paused?: boolean;
}

export interface VerletFractureEvent {
  x: number;
  y: number;
  z: number;
  energy: number;
  chainIndex: number;
  bondIndex: number;
}

export interface VerletTelemetry {
  brokenBondCount: number;
  totalBondCount: number;
  brokenRatio: number;
  liveStressMPa: number;
  orientationP2: number;
  /** Normalized specimen waist radius relative to rest radius (1.0 unnecked -> ~0.48 deep neck) */
  neckRadiusRatio: number;
  /** Fraction (0..1) of crystalline lamella anchors remaining unmelted & intact */
  crystalIntactRatio: number;
  isFractured: boolean;
  /** Cumulative number of bond scission burst events since last reset */
  fractureBurstCount: number;
  /** Actual instantaneous engineering strain (%) resolved by the solver */
  currentStrainPct: number;
  modulusMPa: number;
  state: PhysicalState;
  leftGripX: number;
  rightGripX: number;
  maxBondStretchRatio: number;
  wlfLogAT: number | null;
}

export interface FdmParams {
  polymerId: PolymerId;
  nozzleTempC: number;
  bedTempC: number;
  chamberTempC: number;
  fanSpeedPct: number;
  printSpeedMmS: number;
  brimEnabled?: boolean;
  paused?: boolean;
}

export interface FdmTempSample {
  timeS: number;
  newestBeadTempC: number;
  avgPartTempC: number;
  tgC: number;
  warpMm: number;
  interlayerWeldPct: number;
}

export interface FdmTelemetry {
  currentLayer: number;
  totalLayers: number;
  progressPct: number;
  /** Printer-space coordinates in mm: x/y on build plate, z height above bed */
  nozzlePos: { x: number; y: number; z: number };
  extruding: boolean;
  newestBeadTempC: number;
  avgPartTempC: number;
  /** Corner uplift warp height in mm (0..6 mm) */
  warpMm: number;
  /** Reptation-integrated interlayer weld strength (0..100%) */
  interlayerWeldPct: number;
  delaminationRisk: 'low' | 'medium' | 'high';
  tempHistory: FdmTempSample[];
  printedSegmentCount: number;
  totalSegmentCount: number;
  tgC: number;
}

export interface CompareSideConfig {
  polymerId: PolymerId;
  tempC: number;
  labelZh: string;
  labelEn: string;
}

export interface ComparePreset {
  id: string;
  titleZh: string;
  titleEn: string;
  subtitleZh: string;
  subtitleEn: string;
  left: CompareSideConfig;
  right: CompareSideConfig;
  recommendedMaxStrainPct: number;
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
  recommendedLab?: LabMode;
  fdmPreset?: Partial<FdmParams>;
}

export interface LabChallenge {
  id: string;
  labMode: LabMode;
  titleZh: string;
  titleEn: string;
  goalZh: string;
  goalEn: string;
  badgeZh: string;
  badgeEn: string;
  initialState: {
    polymerId: PolymerId;
    tempC: number;
    strainPct: number;
    fdmParams?: Partial<FdmParams>;
  };
}

export interface ChallengeCriterionStatus {
  id: string;
  labelZh: string;
  labelEn: string;
  met: boolean;
}

export interface ChallengeProgressResult {
  challengeId: string;
  completed: boolean;
  progressPct: number;
  hintZh: string;
  hintEn: string;
  criteria: ChallengeCriterionStatus[];
}

export interface ChallengeEvalContext {
  labMode: LabMode;
  polymerId: PolymerId;
  tempC: number;
  strainPct: number;
  tensileSnapshot: PolymerSimulationSnapshot;
  verletTelemetry?: VerletTelemetry | null;
  fdmParams?: FdmParams | null;
  fdmTelemetry?: FdmTelemetry | null;
}
