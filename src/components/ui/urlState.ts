import {
  FdmParams,
  LabMode,
  Language,
  PolymerId,
} from '../../types';

const VALID_LABS: readonly LabMode[] = ['tensile', 'fdm', 'compare', 'ashby'];
const VALID_POLYMERS: readonly PolymerId[] = [
  'pla',
  'petg',
  'abs',
  'tpu',
  'hdpe',
  'pa6',
  'ps',
  'pc',
];
const VALID_LANGS: readonly Language[] = ['zh', 'en'];

export interface ShareableLabState {
  labMode: LabMode;
  lang: Language;
  polymerId: PolymerId;
  tempC: number;
  strainPct: number;
  fdmParams: FdmParams;
  compareLeftPolymer: PolymerId;
  compareLeftTempC: number;
  compareRightPolymer: PolymerId;
  compareRightTempC: number;
  compareStrainPct: number;
}

function clampFinite(raw: string | null, min: number, max: number, fallback: number): number {
  if (raw === null || raw.trim() === '') return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function pickPolymer(raw: string | null, fallback: PolymerId): PolymerId {
  if (raw && (VALID_POLYMERS as readonly string[]).includes(raw)) {
    return raw as PolymerId;
  }
  return fallback;
}

export function encodeStateToHash(state: ShareableLabState): string {
  const params = new URLSearchParams();
  params.set('lab', state.labMode);
  params.set('lang', state.lang);
  params.set('p', state.polymerId);
  params.set('t', String(Math.round(state.tempC)));
  params.set('s', state.strainPct.toFixed(1));
  params.set('fp', state.fdmParams.polymerId);
  params.set('fn', String(Math.round(state.fdmParams.nozzleTempC)));
  params.set('fb', String(Math.round(state.fdmParams.bedTempC)));
  params.set('fc', String(Math.round(state.fdmParams.chamberTempC)));
  params.set('ff', String(Math.round(state.fdmParams.fanSpeedPct)));
  params.set('fs', String(Math.round(state.fdmParams.printSpeedMmS)));
  params.set('fbr', state.fdmParams.brimEnabled ? '1' : '0');
  params.set('lp', state.compareLeftPolymer);
  params.set('lt', String(Math.round(state.compareLeftTempC)));
  params.set('rp', state.compareRightPolymer);
  params.set('rt', String(Math.round(state.compareRightTempC)));
  params.set('cs', state.compareStrainPct.toFixed(1));
  return `#${params.toString()}`;
}

export function decodeStateFromHash(
  hash: string,
  defaults: ShareableLabState
): ShareableLabState {
  if (!hash || hash.length <= 1) return defaults;
  try {
    const clean = hash.startsWith('#') ? hash.slice(1) : hash;
    const params = new URLSearchParams(clean);

    const rawLab = params.get('lab');
    const labMode =
      rawLab && (VALID_LABS as readonly string[]).includes(rawLab)
        ? (rawLab as LabMode)
        : defaults.labMode;

    const rawLang = params.get('lang');
    const lang =
      rawLang && (VALID_LANGS as readonly string[]).includes(rawLang)
        ? (rawLang as Language)
        : defaults.lang;

    const polymerId = pickPolymer(params.get('p'), defaults.polymerId);
    const tempC = clampFinite(params.get('t'), -130, 280, defaults.tempC);
    const strainPct = clampFinite(params.get('s'), 0, 150, defaults.strainPct);

    const fdmPolymer = pickPolymer(params.get('fp'), defaults.fdmParams.polymerId);
    const fdmParams: FdmParams = {
      polymerId: fdmPolymer,
      nozzleTempC: clampFinite(params.get('fn'), 170, 310, defaults.fdmParams.nozzleTempC),
      bedTempC: clampFinite(params.get('fb'), 20, 130, defaults.fdmParams.bedTempC),
      chamberTempC: clampFinite(params.get('fc'), 15, 90, defaults.fdmParams.chamberTempC),
      fanSpeedPct: clampFinite(params.get('ff'), 0, 100, defaults.fdmParams.fanSpeedPct),
      printSpeedMmS: clampFinite(params.get('fs'), 20, 250, defaults.fdmParams.printSpeedMmS),
      brimEnabled:
        params.get('fbr') === null
          ? defaults.fdmParams.brimEnabled
          : params.get('fbr') === '1',
    };

    const compareLeftPolymer = pickPolymer(params.get('lp'), defaults.compareLeftPolymer);
    const compareLeftTempC = clampFinite(params.get('lt'), -130, 280, defaults.compareLeftTempC);
    const compareRightPolymer = pickPolymer(params.get('rp'), defaults.compareRightPolymer);
    const compareRightTempC = clampFinite(params.get('rt'), -130, 280, defaults.compareRightTempC);
    const compareStrainPct = clampFinite(params.get('cs'), 0, 150, defaults.compareStrainPct);

    return {
      labMode,
      lang,
      polymerId,
      tempC,
      strainPct,
      fdmParams,
      compareLeftPolymer,
      compareLeftTempC,
      compareRightPolymer,
      compareRightTempC,
      compareStrainPct,
    };
  } catch {
    return defaults;
  }
}
