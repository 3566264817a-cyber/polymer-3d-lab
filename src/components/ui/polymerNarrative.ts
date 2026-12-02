import { Language, PolymerSimulationSnapshot, PolymerSpec } from '../../types';

function formatModulusPlain(mpa: number): string {
  if (mpa >= 1000) return `${(mpa / 1000).toFixed(2)} GPa`;
  if (mpa >= 10) return `${mpa.toFixed(0)} MPa`;
  return `${mpa.toFixed(1)} MPa`;
}

/**
 * Generates plain-language molecular behavior explanation dynamically matched to
 * the polymer's actual temperature and physical state (never stale room-temp text).
 */
export function describePolymerStateAtTemp(
  polymer: PolymerSpec,
  snapshot: PolymerSimulationSnapshot,
  tempC: number,
  lang: Language
): string {
  const isNearRoom = Math.abs(tempC - 25) <= 7;
  if (isNearRoom) {
    return lang === 'zh' ? polymer.microExplainZh : polymer.microExplainEn;
  }

  const E = formatModulusPlain(snapshot.modulusMPa);
  const flowT = polymer.tmC ?? polymer.tfC;

  if (snapshot.state === 'glassy') {
    return lang === 'zh'
      ? `当前处于 ${tempC}°C（低于变软点 Tg = ${polymer.tgC}°C），分子主链像冰柱一样被冻死无法滑动，材料硬挺（模量 ${E}），一旦强行拉扯会直接扯断化学键发生脆断！`
      : `At ${tempC}°C (below Tg = ${polymer.tgC}°C), backbone segments are frozen glassy (${E}). Pulling concentrates stress on covalent bonds until sudden brittle snap.`;
  }

  if (snapshot.state === 'transition') {
    return lang === 'zh'
      ? `当前 ${tempC}°C 正卡在变软转折温度 Tg (${polymer.tgC}°C) 附近！链段热运动正在“解冻苏醒”，硬度迅速跳水至 ${E}，抗拉断能力开始成倍提升。`
      : `At ${tempC}°C (inside the Tg = ${polymer.tgC}°C transition window), segmental motion is waking up—modulus drops sharply (${E}) and stretchability surges.`;
  }

  if (snapshot.state === 'molten') {
    return lang === 'zh'
      ? `当前 ${tempC}°C 已超过熔化/流动温度 (${flowT}°C)，结晶片晶彻底熔解、链间缠结迅速滑脱，变成可挤出拉丝的高温黏流熔体（模量仅 ${E}）。`
      : `At ${tempC}°C (past ${flowT}°C melt/flow), crystal domains melt away and chains slip freely as a printable viscous melt (${E}).`;
  }

  // Rubbery / ductile plateau
  if (polymer.crystallinity > 0.25 && polymer.tmC !== null) {
    return lang === 'zh'
      ? `当前 ${tempC}°C 已跨过 Tg (${polymer.tgC}°C) 但低于熔点 Tm (${polymer.tmC}°C)！无定形链段彻底解冻可大幅拉直取向，而未熔的结晶片晶充当“物理铆钉”拉住网络不断裂（模量 ${E}）。`
      : `At ${tempC}°C (above Tg ${polymer.tgC}°C, below Tm ${polymer.tmC}°C), amorphous tie-chains uncoil smoothly while intact crystal lamellae anchor the network (${E}).`;
  }

  return lang === 'zh'
    ? `当前 ${tempC}°C 远高于 Tg (${polymer.tgC}°C)！被冻住的分子链彻底解冻变成柔软高弹态（模量降至 ${E}），受力时链段可大幅滑移展开而不易脆断（断键极限约 ${snapshot.fractureStrainPct.toFixed(0)}%）。`
    : `At ${tempC}°C (well above Tg = ${polymer.tgC}°C), chains have thawed into a soft rubbery state (${E}), uncoiling to sustain ~${snapshot.fractureStrainPct.toFixed(0)}% stretch without brittle fracture.`;
}
