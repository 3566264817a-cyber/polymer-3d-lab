import React, { useMemo, useState } from 'react';
import { FdmParams, FdmTelemetry, Language, PolymerSpec } from '../../types';

interface FdmTelemetryChartsProps {
  polymer: PolymerSpec;
  params: FdmParams;
  telemetry: FdmTelemetry;
  lang: Language;
}

export const FdmTelemetryCharts: React.FC<FdmTelemetryChartsProps> = ({
  polymer,
  params,
  telemetry,
  lang,
}) => {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  const w = 440;
  const h = 182;
  const pad = { top: 28, right: 20, bottom: 28, left: 50 };
  const pw = w - pad.left - pad.right;
  const ph = h - pad.top - pad.bottom;

  const history = telemetry.tempHistory;
  const maxT = Math.max(260, params.nozzleTempC + 20);
  const minT = 15;
  const minTime = history.length > 0 ? history[0].timeS : 0;
  const maxTime = Math.max(minTime + 6, history.length > 0 ? history[history.length - 1].timeS : 10);

  const px = (tS: number) =>
    pad.left + ((tS - minTime) / Math.max(0.1, maxTime - minTime)) * pw;
  const py = (temp: number) =>
    pad.top + (1 - Math.max(0, Math.min(1, (temp - minT) / (maxT - minT)))) * ph;

  const newestPath = useMemo(() => {
    if (history.length === 0) return '';
    return history
      .map((s, i) => `${i === 0 ? 'M' : 'L'}${px(s.timeS).toFixed(1)},${py(s.newestBeadTempC).toFixed(1)}`)
      .join(' ');
  }, [history, minTime, maxTime, maxT]);

  const avgPath = useMemo(() => {
    if (history.length === 0) return '';
    return history
      .map((s, i) => `${i === 0 ? 'M' : 'L'}${px(s.timeS).toFixed(1)},${py(s.avgPartTempC).toFixed(1)}`)
      .join(' ');
  }, [history, minTime, maxTime, maxT]);

  const tgY = py(telemetry.tgC);
  const hovered = hoverIdx !== null && history[hoverIdx] ? history[hoverIdx] : null;

  const warpDangerRatio = Math.min(1, telemetry.warpMm / 3.0);
  const weldRatio = Math.min(1, Math.max(0, telemetry.interlayerWeldPct / 100));

  const riskBadge =
    telemetry.delaminationRisk === 'low'
      ? {
          bg: 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300',
          text: lang === 'zh' ? '低风险 · 牢靠贴床' : 'Low Risk · Well Welded',
        }
      : telemetry.delaminationRisk === 'medium'
        ? {
            bg: 'bg-amber-500/15 border-amber-500/40 text-amber-300',
            text: lang === 'zh' ? '中风险 · 轻微翘边倾向' : 'Medium Risk · Mild Stress',
          }
        : {
            bg: 'bg-rose-500/15 border-rose-500/40 text-rose-300',
            text: lang === 'zh' ? '高风险 · 明显翘边与层裂' : 'High Risk · Severe Warp & Split',
          };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-2 gap-3">
      {/* Chart 1: Bead Cooling History vs Tg Freeze Line */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-3.5 shadow-lg">
        <div className="flex items-center justify-between gap-2 mb-1.5">
          <div className="text-xs font-bold text-slate-100">
            {lang === 'zh'
              ? '挤出料丝降温曲线 vs 变硬冻结线 (Tg)'
              : 'Bead Cooling Curve vs Glass Freeze Line (Tg)'}
          </div>
          <div className="flex items-center gap-2 text-[10px] font-mono">
            <span className="inline-flex items-center gap-1 text-orange-300">
              <span className="w-2 h-2 rounded-full bg-orange-400" />
              {lang === 'zh' ? '新挤出' : 'Bead'}
            </span>
            <span className="inline-flex items-center gap-1 text-cyan-300">
              <span className="w-2 h-2 rounded-full bg-cyan-400" />
              {lang === 'zh' ? '样件均温' : 'Avg'}
            </span>
          </div>
        </div>

        <svg
          viewBox={`0 0 ${w} ${h}`}
          className="w-full h-auto select-none"
          onMouseMove={(e) => {
            if (history.length === 0) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * w;
            if (x < pad.left || x > pad.left + pw) {
              setHoverIdx(null);
              return;
            }
            const tTarget = minTime + ((x - pad.left) / pw) * (maxTime - minTime);
            let bestIdx = 0;
            let bestDist = Infinity;
            history.forEach((pt, idx) => {
              const d = Math.abs(pt.timeS - tTarget);
              if (d < bestDist) {
                bestDist = d;
                bestIdx = idx;
              }
            });
            setHoverIdx(bestIdx);
          }}
          onMouseLeave={() => setHoverIdx(null)}
        >
          <rect
            x={pad.left}
            y={pad.top}
            width={pw}
            height={ph}
            fill="#060a14"
            stroke="#1e293b"
            strokeWidth={1}
            rx={6}
          />

          {/* Below-Tg frozen zone shading */}
          <rect
            x={pad.left}
            y={tgY}
            width={pw}
            height={Math.max(0, pad.top + ph - tgY)}
            fill="#38bdf8"
            fillOpacity={0.05}
          />

          {/* Temperature horizontal ticks */}
          {[50, 100, 150, 200, 250].map((tVal) => {
            if (tVal > maxT - 10) return null;
            const y = py(tVal);
            return (
              <g key={tVal}>
                <line
                  x1={pad.left}
                  y1={y}
                  x2={pad.left + pw}
                  y2={y}
                  stroke="#172033"
                  strokeDasharray="3 3"
                />
                <text
                  x={pad.left - 7}
                  y={y + 3.5}
                  textAnchor="end"
                  fill="#94a3b8"
                  fontSize={9.5}
                  className="font-mono"
                >
                  {tVal}°
                </text>
              </g>
            );
          })}

          {/* Tg Freeze Line + Top-Right Legend Pill */}
          <line
            x1={pad.left}
            y1={tgY}
            x2={pad.left + pw}
            y2={tgY}
            stroke="#f59e0b"
            strokeWidth={1.6}
            strokeDasharray="5 3"
          />
          <rect
            x={pad.left + pw - 146}
            y={6}
            width={146}
            height={18}
            rx={4}
            fill="#451a03"
            stroke="#f59e0b"
            strokeOpacity={0.7}
          />
          <text
            x={pad.left + pw - 73}
            y={18.5}
            textAnchor="middle"
            fill="#fde68a"
            fontSize={9.5}
            fontWeight="700"
            className="font-mono"
          >
            {lang === 'zh'
              ? `${polymer.shortName} 冻结线 Tg=${telemetry.tgC}°C`
              : `${polymer.shortName} Freeze Tg=${telemetry.tgC}°C`}
          </text>

          {/* Curves */}
          {avgPath && (
            <path d={avgPath} fill="none" stroke="#38bdf8" strokeWidth={2.2} strokeLinejoin="round" />
          )}
          {newestPath && (
            <path d={newestPath} fill="none" stroke="#fb923c" strokeWidth={2.4} strokeLinejoin="round" />
          )}

          {/* Hover Tooltip */}
          {hovered && (
            <g>
              <line
                x1={px(hovered.timeS)}
                y1={pad.top}
                x2={px(hovered.timeS)}
                y2={pad.top + ph}
                stroke="#94a3b8"
                strokeDasharray="2 2"
              />
              <circle cx={px(hovered.timeS)} cy={py(hovered.newestBeadTempC)} r={4} fill="#fb923c" />
              <circle cx={px(hovered.timeS)} cy={py(hovered.avgPartTempC)} r={3.5} fill="#38bdf8" />
              <rect
                x={Math.min(pad.left + pw - 144, Math.max(pad.left + 6, px(hovered.timeS) - 72))}
                y={pad.top + 8}
                width={144}
                height={22}
                rx={5}
                fill="#0f172a"
                fillOpacity={0.94}
                stroke="#334155"
              />
              <text
                x={Math.min(pad.left + pw - 72, Math.max(pad.left + 78, px(hovered.timeS)))}
                y={pad.top + 22.5}
                textAnchor="middle"
                fill="#f8fafc"
                fontSize={9}
                className="font-mono"
              >
                {hovered.newestBeadTempC.toFixed(0)}°C / {hovered.avgPartTempC.toFixed(0)}°C @ {hovered.timeS.toFixed(1)}s
              </text>
            </g>
          )}

          {/* Latest endpoints */}
          {history.length > 0 && (
            <>
              <circle
                cx={px(history[history.length - 1].timeS)}
                cy={py(history[history.length - 1].newestBeadTempC)}
                r={4.2}
                fill="#fb923c"
                stroke="#060a14"
                strokeWidth={1.5}
              />
              <circle
                cx={px(history[history.length - 1].timeS)}
                cy={py(history[history.length - 1].avgPartTempC)}
                r={4}
                fill="#38bdf8"
                stroke="#060a14"
                strokeWidth={1.5}
              />
            </>
          )}

          <text x={pad.left + pw / 2} y={h - 6} textAnchor="middle" fill="#cbd5e1" fontSize={10}>
            {lang === 'zh' ? '打印经过时间 (秒)' : 'Print Time (s)'}
          </text>
          <text
            transform={`translate(14, ${pad.top + ph / 2}) rotate(-90)`}
            textAnchor="middle"
            fill="#cbd5e1"
            fontSize={10}
          >
            {lang === 'zh' ? '料丝温度 (°C)' : 'Filament Temp (°C)'}
          </text>
        </svg>
      </div>

      {/* Panel 2: Live Print Health Gauges */}
      <div className="rounded-2xl bg-[#0a0f1d]/95 border border-white/[0.08] p-3.5 shadow-lg flex flex-col justify-between gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-bold text-slate-100">
              {lang === 'zh' ? '3D 打印质量实时体检仪' : 'Live Print Quality Telemetry'}
            </div>
            <div className="text-[11px] text-slate-400">
              {lang === 'zh'
                ? `正在打印第 ${telemetry.currentLayer} / ${telemetry.totalLayers} 层（${telemetry.progressPct.toFixed(0)}%）`
                : `Layer ${telemetry.currentLayer} / ${telemetry.totalLayers} (${telemetry.progressPct.toFixed(0)}%)`}
            </div>
          </div>
          <span className={`text-[11px] font-bold px-2.5 py-1 rounded-full border ${riskBadge.bg}`}>
            {riskBadge.text}
          </span>
        </div>

        {/* Gauge 1: Corner Warping */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium">
              {lang === 'zh' ? '边角翘起高度（目标 < 0.30 mm）' : 'Corner Warp Height (Target < 0.30 mm)'}
            </span>
            <span
              className={`font-mono tabular-nums font-bold ${
                telemetry.warpMm <= 0.3
                  ? 'text-emerald-300'
                  : telemetry.warpMm <= 0.85
                    ? 'text-amber-300'
                    : 'text-rose-400'
              }`}
            >
              {telemetry.warpMm.toFixed(2)} mm
            </span>
          </div>
          <div className="relative h-2.5 rounded-full bg-slate-800/95 overflow-hidden border border-white/[0.06]">
            {/* Safe threshold marker at 0.3 / 3.0 = 10% */}
            <div
              className="absolute top-0 bottom-0 left-[10%] w-[2px] bg-emerald-400/90 z-10"
              title="0.30 mm safe limit"
            />
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${Math.max(3, warpDangerRatio * 100)}%`,
                background:
                  telemetry.warpMm <= 0.3
                    ? 'linear-gradient(90deg, #10b981, #34d399)'
                    : telemetry.warpMm <= 0.85
                      ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                      : 'linear-gradient(90deg, #ef4444, #fb7185)',
              }}
            />
          </div>
        </div>

        {/* Gauge 2: Interlayer Weld Strength */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-300 font-medium">
              {lang === 'zh'
                ? '层间分子链熔合强度（目标 > 85%）'
                : 'Interlayer Chain Weld (Target > 85%)'}
            </span>
            <span
              className={`font-mono tabular-nums font-bold ${
                telemetry.interlayerWeldPct >= 85
                  ? 'text-emerald-300'
                  : telemetry.interlayerWeldPct >= 60
                    ? 'text-amber-300'
                    : 'text-rose-400'
              }`}
            >
              {telemetry.interlayerWeldPct.toFixed(1)} %
            </span>
          </div>
          <div className="relative h-2.5 rounded-full bg-slate-800/95 overflow-hidden border border-white/[0.06]">
            <div
              className="absolute top-0 bottom-0 left-[85%] w-[2px] bg-emerald-400/90 z-10"
              title="85% target"
            />
            <div
              className="h-full rounded-full transition-all duration-150"
              style={{
                width: `${Math.max(3, weldRatio * 100)}%`,
                background:
                  telemetry.interlayerWeldPct >= 85
                    ? 'linear-gradient(90deg, #06b6d4, #10b981)'
                    : telemetry.interlayerWeldPct >= 60
                      ? 'linear-gradient(90deg, #f59e0b, #fbbf24)'
                      : 'linear-gradient(90deg, #ef4444, #f97316)',
              }}
            />
          </div>
        </div>

        {/* Nozzle Live Coordinates Strip */}
        <div className="grid grid-cols-3 gap-2 pt-1 text-[11px]">
          <div className="rounded-lg bg-slate-900/90 border border-white/[0.06] px-2.5 py-1.5">
            <div className="text-slate-500 text-[10px]">{lang === 'zh' ? '最新料丝温度' : 'Newest Bead'}</div>
            <div className="font-mono tabular-nums font-bold text-orange-300">
              {telemetry.newestBeadTempC.toFixed(0)} °C
            </div>
          </div>
          <div className="rounded-lg bg-slate-900/90 border border-white/[0.06] px-2.5 py-1.5">
            <div className="text-slate-500 text-[10px]">{lang === 'zh' ? '样件均温' : 'Avg Temp'}</div>
            <div className="font-mono tabular-nums font-bold text-cyan-300">
              {telemetry.avgPartTempC.toFixed(0)} °C
            </div>
          </div>
          <div className="rounded-lg bg-slate-900/90 border border-white/[0.06] px-2.5 py-1.5">
            <div className="text-slate-500 text-[10px]">{lang === 'zh' ? '喷头位置' : 'Nozzle XYZ'}</div>
            <div className="font-mono tabular-nums font-bold text-slate-200 truncate">
              {telemetry.nozzlePos.x.toFixed(0)}, {telemetry.nozzlePos.y.toFixed(0)}, {telemetry.nozzlePos.z.toFixed(1)}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
