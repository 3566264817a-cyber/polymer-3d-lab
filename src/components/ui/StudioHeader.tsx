import React from 'react';
import {
  Atom,
  BarChart3,
  Camera,
  Check,
  Columns2,
  FlaskConical,
  Languages,
  Printer,
  Share2,
  Target,
  Video,
} from 'lucide-react';
import { LabMode, Language } from '../../types';

interface StudioHeaderProps {
  labMode: LabMode;
  onSelectLab: (mode: LabMode) => void;
  lang: Language;
  onToggleLang: () => void;
  challengeOpen: boolean;
  onToggleChallenge: () => void;
  completedChallengeCount: number;
  totalChallengeCount: number;
  onExportPng: () => void;
  onRecordWebm: () => void;
  isRecording: boolean;
  recordCountdownSec: number;
  exportDisabled: boolean;
  onCopyShareLink: () => void;
  shareCopied: boolean;
}

export const StudioHeader: React.FC<StudioHeaderProps> = ({
  labMode,
  onSelectLab,
  lang,
  onToggleLang,
  challengeOpen,
  onToggleChallenge,
  completedChallengeCount,
  totalChallengeCount,
  onExportPng,
  onRecordWebm,
  isRecording,
  recordCountdownSec,
  exportDisabled,
  onCopyShareLink,
  shareCopied,
}) => {
  const navItems: {
    id: LabMode;
    icon: React.ReactNode;
    zh: string;
    en: string;
    activeClass: string;
  }[] = [
    {
      id: 'tensile',
      icon: <FlaskConical className="w-3.5 h-3.5 shrink-0" />,
      zh: '🧪 拉扯分子链（拉伸与断键）',
      en: '🧪 Pull Chains & Snap',
      activeClass: 'bg-cyan-500/20 text-cyan-200 border-cyan-400/50 shadow-[0_0_14px_rgba(34,211,238,0.18)]',
    },
    {
      id: 'fdm',
      icon: <Printer className="w-3.5 h-3.5 shrink-0" />,
      zh: '🖨️ 3D 打印翘边与层裂模拟',
      en: '🖨️ 3D Print Warp & Weld',
      activeClass: 'bg-amber-500/20 text-amber-200 border-amber-400/50 shadow-[0_0_14px_rgba(245,158,11,0.18)]',
    },
    {
      id: 'compare',
      icon: <Columns2 className="w-3.5 h-3.5 shrink-0" />,
      zh: '⚡ 冷热 / 双材料同屏对比',
      en: '⚡ Dual Side-by-Side',
      activeClass: 'bg-violet-500/20 text-violet-200 border-violet-400/50 shadow-[0_0_14px_rgba(167,139,250,0.18)]',
    },
    {
      id: 'ashby',
      icon: <BarChart3 className="w-3.5 h-3.5 shrink-0" />,
      zh: '📊 一张图选塑料（Ashby）',
      en: '📊 Ashby Picker',
      activeClass: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50 shadow-[0_0_14px_rgba(16,185,129,0.18)]',
    },
  ];

  return (
    <header className="sticky top-0 z-40 bg-[#050811]/90 backdrop-blur-xl border-b border-white/[0.08]">
      <div className="max-w-[1640px] mx-auto px-3 sm:px-5 h-14 flex items-center justify-between gap-2 overflow-x-auto xl:overflow-visible custom-scrollbar">
        {/* Brand */}
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-400 via-blue-500 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-cyan-500/25">
            <Atom className="w-4.5 h-4.5" />
          </div>
          <div className="leading-tight">
            <div className="flex items-center gap-1.5">
              <span className="text-[13.5px] font-bold tracking-tight text-white whitespace-nowrap">
                {lang === 'zh' ? '高分子 3D 实验室' : 'Polymer3DLab'}
              </span>
              <span className="hidden sm:inline-block text-[10px] font-mono font-semibold px-1.5 py-[1px] rounded bg-white/[0.06] text-cyan-300 border border-white/[0.08]">
                v2.0
              </span>
            </div>
            <p className="hidden 2xl:block text-[10.5px] text-slate-400 whitespace-nowrap">
              {lang === 'zh'
                ? '真实物理 3D 分子力学与打印工艺工作台'
                : 'Interactive Polymer Mechanics & FDM Physics Studio'}
            </p>
          </div>
        </div>

        {/* Lab Mode Tabs */}
        <nav className="flex items-center gap-1 bg-slate-900/90 border border-white/[0.08] rounded-xl p-1 shrink-0">
          {navItems.map((item) => {
            const active = labMode === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectLab(item.id)}
                className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer whitespace-nowrap ${
                  active
                    ? item.activeClass
                    : 'border-transparent text-slate-400 hover:text-slate-100 hover:bg-white/[0.04]'
                }`}
              >
                <span>{lang === 'zh' ? item.zh : item.en}</span>
              </button>
            );
          })}
        </nav>

        {/* Action Toolbar */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Challenges Button */}
          <button
            type="button"
            onClick={onToggleChallenge}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-semibold border transition-all cursor-pointer whitespace-nowrap ${
              challengeOpen
                ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50'
                : 'bg-slate-900/90 text-slate-200 border-white/[0.08] hover:border-emerald-400/40'
            }`}
            title={
              lang === 'zh'
                ? '闯关小实验（30 秒搞懂高分子）'
                : '30-Second Guided Polymer Challenges'
            }
          >
            <Target className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>{lang === 'zh' ? '闯关小实验' : 'Challenges'}</span>
            <span className="font-mono text-[10px] px-1.5 py-[1px] rounded-full bg-emerald-500/20 text-emerald-300">
              {completedChallengeCount}/{totalChallengeCount}
            </span>
          </button>

          {/* PNG Screenshot */}
          <button
            type="button"
            onClick={onExportPng}
            disabled={exportDisabled}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium bg-slate-900/90 hover:bg-slate-800 border border-white/[0.08] text-slate-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap"
            title={lang === 'zh' ? '导出当前 3D 高清截图 (PNG)' : 'Export High-Res 3D PNG'}
          >
            <Camera className="w-3.5 h-3.5 text-cyan-300" />
            <span>{lang === 'zh' ? '截图' : 'PNG'}</span>
          </button>

          {/* 5s WebM Recording */}
          <button
            type="button"
            onClick={onRecordWebm}
            disabled={exportDisabled || isRecording}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border cursor-pointer whitespace-nowrap disabled:opacity-60 disabled:cursor-not-allowed ${
              isRecording
                ? 'bg-rose-500/25 border-rose-400/60 text-rose-200'
                : 'bg-slate-900/90 hover:bg-slate-800 border-white/[0.08] text-slate-200'
            }`}
            title={lang === 'zh' ? '录制 5 秒 3D 演示视频 (WebM)' : 'Record 5s 3D Video (WebM)'}
          >
            <Video className={`w-3.5 h-3.5 ${isRecording ? 'text-rose-400 animate-pulse' : 'text-violet-300'}`} />
            <span className="font-mono">
              {isRecording
                ? `${recordCountdownSec.toFixed(1)}s`
                : lang === 'zh'
                  ? '5s录像'
                  : '5s Rec'}
            </span>
          </button>

          {/* Copy Share Link */}
          <button
            type="button"
            onClick={onCopyShareLink}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer whitespace-nowrap ${
              shareCopied
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-slate-900/90 hover:bg-slate-800 border-white/[0.08] text-slate-200'
            }`}
            title={
              lang === 'zh'
                ? '复制带当前全部实验参数的分享链接'
                : 'Copy shareable link preserving all parameters'
            }
          >
            {shareCopied ? (
              <Check className="w-3.5 h-3.5 text-emerald-400" />
            ) : (
              <Share2 className="w-3.5 h-3.5 text-amber-300" />
            )}
            <span>
              {shareCopied
                ? lang === 'zh'
                  ? '已复制'
                  : 'Copied'
                : lang === 'zh'
                  ? '分享'
                  : 'Share'}
            </span>
          </button>

          {/* Bilingual Toggle */}
          <button
            type="button"
            onClick={onToggleLang}
            className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-white/[0.08] text-slate-200 text-[11px] font-semibold cursor-pointer whitespace-nowrap"
            title="Switch Language / 切换语言"
          >
            <Languages className="w-3.5 h-3.5 text-slate-400" />
            <span>{lang === 'zh' ? 'EN' : '中文'}</span>
          </button>
        </div>
      </div>
    </header>
  );
};
