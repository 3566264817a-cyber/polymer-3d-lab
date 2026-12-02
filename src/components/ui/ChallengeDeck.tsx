import React from 'react';
import {
  CheckCircle2,
  Circle,
  Play,
  Sparkles,
  Trophy,
  X,
} from 'lucide-react';
import { ChallengeProgressResult, LabChallenge, Language } from '../../types';

interface ChallengeDeckProps {
  challenges: LabChallenge[];
  activeChallengeId: string;
  onSelectChallenge: (challenge: LabChallenge) => void;
  onRestartChallenge: (challenge: LabChallenge) => void;
  progress: ChallengeProgressResult;
  completedIds: string[];
  justUnlockedId: string | null;
  onClose: () => void;
  lang: Language;
}

const CONFETTI_COLORS = ['#22d3ee', '#34d399', '#fbbf24', '#f472b6', '#a78bfa'];

const SHORT_TAB_TITLES: Record<string, { zh: string; en: string }> = {
  'rescue-pla': { zh: '第1关 · 救活PLA', en: 'Q1 · Heat PLA' },
  'tame-abs-warp': { zh: '第2关 · 压平ABS', en: 'Q2 · Fix ABS' },
  'freeze-rubber': { zh: '第3关 · 冻脆TPU', en: 'Q3 · Freeze TPU' },
};

export const ChallengeDeck: React.FC<ChallengeDeckProps> = ({
  challenges,
  activeChallengeId,
  onSelectChallenge,
  onRestartChallenge,
  progress,
  completedIds,
  justUnlockedId,
  onClose,
  lang,
}) => {
  const active =
    challenges.find((c) => c.id === activeChallengeId) ?? challenges[0];
  if (!active) return null;

  const isCompleted = completedIds.includes(active.id) || progress.completed;
  const showBurst = justUnlockedId === active.id;

  return (
    <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-slate-900/95 via-[#0a1324]/95 to-emerald-950/35 border border-emerald-500/30 p-3.5 shadow-xl">
      {/* Subtle Celebratory Confetti Burst */}
      {showBurst && (
        <div className="pointer-events-none absolute inset-x-0 top-0 h-28 overflow-hidden z-20">
          {Array.from({ length: 16 }).map((_, idx) => (
            <span
              key={idx}
              className="confetti-piece absolute top-1 w-2 h-2.5 rounded-sm"
              style={{
                left: `${6 + ((idx * 19) % 88)}%`,
                backgroundColor: CONFETTI_COLORS[idx % CONFETTI_COLORS.length],
                animationDelay: `${(idx % 5) * 70}ms`,
              }}
            />
          ))}
        </div>
      )}

      {/* Header Row */}
      <div className="flex items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2">
          <span className="inline-flex items-center gap-1 text-xs font-bold text-emerald-300">
            <Trophy className="w-4 h-4 text-amber-300" />
            {lang === 'zh' ? '闯关小实验（30 秒搞懂高分子）' : '30-Sec Polymer Lab Challenges'}
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
          aria-label="Close challenges"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Mission Switcher Pills */}
      <div className="grid grid-cols-3 gap-1.5 mb-2.5">
        {challenges.map((ch, idx) => {
          const selected = ch.id === active.id;
          const done = completedIds.includes(ch.id);
          const shortTitle = SHORT_TAB_TITLES[ch.id];
          const label = shortTitle
            ? lang === 'zh'
              ? shortTitle.zh
              : shortTitle.en
            : `${idx + 1}. ${lang === 'zh' ? ch.titleZh : ch.titleEn}`;
          return (
            <button
              key={ch.id}
              type="button"
              onClick={() => onSelectChallenge(ch)}
              className={`flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg text-[10.5px] font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                selected
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/60'
                  : done
                    ? 'bg-emerald-950/35 text-emerald-300/90 border-emerald-500/25 hover:border-emerald-400/50'
                    : 'bg-slate-900/80 text-slate-300 border-white/[0.08] hover:border-white/20'
              }`}
              title={lang === 'zh' ? ch.titleZh : ch.titleEn}
            >
              {done && <CheckCircle2 className="w-3 h-3 text-emerald-400 shrink-0" />}
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Active Mission Goal & Action */}
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <p className="text-xs text-slate-200 leading-relaxed">
            {lang === 'zh' ? active.goalZh : active.goalEn}
          </p>
          <button
            type="button"
            onClick={() => onRestartChallenge(active)}
            className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-200 border border-cyan-400/40 text-[11px] font-semibold cursor-pointer"
          >
            <Play className="w-3 h-3" />
            <span>{lang === 'zh' ? '载入初始场景' : 'Load Start'}</span>
          </button>
        </div>

        {/* Progress Bar */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-slate-400">
              {lang === 'zh' ? '实时达标进度' : 'Live Progress'}
            </span>
            <span className="font-mono font-bold text-emerald-300">
              {Math.round(progress.progressPct)}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-slate-800/90 overflow-hidden border border-white/[0.06]">
            <div
              className="h-full rounded-full transition-all duration-200"
              style={{
                width: `${Math.max(4, Math.min(100, progress.progressPct))}%`,
                background: isCompleted
                  ? 'linear-gradient(90deg, #10b981, #34d399)'
                  : 'linear-gradient(90deg, #06b6d4, #3b82f6)',
              }}
            />
          </div>
        </div>

        {/* Live Criteria Checklist */}
        <div className="space-y-1">
          {progress.criteria.map((cr) => (
            <div
              key={cr.id}
              className={`flex items-center gap-1.5 text-[11.5px] ${
                cr.met ? 'text-emerald-300' : 'text-slate-300'
              }`}
            >
              {cr.met ? (
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              ) : (
                <Circle className="w-3.5 h-3.5 text-slate-500 shrink-0" />
              )}
              <span>{lang === 'zh' ? cr.labelZh : cr.labelEn}</span>
            </div>
          ))}
        </div>

        {/* Unlock Badge OR Contextual Hint */}
        {isCompleted ? (
          <div className="animate-confetti-pop rounded-xl bg-emerald-500/20 border border-emerald-400/50 px-3 py-2 flex items-center gap-2 text-xs font-bold text-emerald-200">
            <Sparkles className="w-4 h-4 text-amber-300 shrink-0" />
            <span>
              {lang === 'zh'
                ? `🎉 通关解锁徽章：【${active.badgeZh}】`
                : `🎉 Mission Unlocked: ${active.badgeEn}`}
            </span>
          </div>
        ) : (
          <div className="rounded-lg bg-slate-900/80 border border-white/[0.06] px-2.5 py-1.5 text-[11px] text-amber-200/90">
            💡 {lang === 'zh' ? progress.hintZh : progress.hintEn}
          </div>
        )}
      </div>
    </div>
  );
};
