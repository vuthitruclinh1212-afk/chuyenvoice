import React, { useRef, useState } from "react";
import {
  Sparkles,
  Loader2,
  Clock,
  Upload,
  FileText,
  Layers,
  BookOpen,
  Volume2,
  VolumeX,
  Plus,
  Check,
  AlertCircle,
  Music,
  Globe,
} from "lucide-react";
import {
  BuiltinSfxCategory,
  EMOTION_PRESETS,
  LANGUAGE_META,
  ShadowingMuteMode,
  VoiceSynthesisMode,
} from "../types/studio";
import {
  importScriptFromFileContent,
  type ParsedScriptStructure,
} from "../shared/scriptParser";
import {
  BUILTIN_SFX_LIBRARY,
  getBuiltinSfxWavBuffer,
  SFX_CATEGORY_LABELS,
} from "../utils/ambientSfxEngine";
import { formatTimecode } from "../utils/audioEngine";
import { SAMPLE_SCRIPTS } from "../data/sampleScripts";
import { MiniSirenWave } from "./SirenChrome";

interface ScriptOrchestratorPanelProps {
  scriptText: string;
  onChangeScriptText: (val: string) => void;
  parsed: ParsedScriptStructure;
  titlePauseSec: number;
  selectedEmotionIdx: number;
  onChangeEmotionIdx: (idx: number) => void;
  voiceMode: VoiceSynthesisMode;
  onChangeVoiceMode: (mode: VoiceSynthesisMode) => void;
  autoNativeForeignPronunciation: boolean;
  onChangeAutoNativeForeignPronunciation: (v: boolean) => void;
  shadowingMute: ShadowingMuteMode;
  isGenerating: boolean;
  generationProgressText: string;
  errorMessage: string | null;
  statusBanner: string | null;
  onGenerate: () => void;
  onSelectSampleScript: (content: string, suggestedFileName: string) => void;
  onInsertQuickTag: (snippet: string, placeAtStart?: boolean) => void;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}

export const ScriptOrchestratorPanel: React.FC<ScriptOrchestratorPanelProps> = ({
  scriptText,
  onChangeScriptText,
  parsed,
  titlePauseSec,
  selectedEmotionIdx,
  onChangeEmotionIdx,
  voiceMode,
  onChangeVoiceMode,
  autoNativeForeignPronunciation,
  onChangeAutoNativeForeignPronunciation,
  shadowingMute,
  isGenerating,
  generationProgressText,
  errorMessage,
  statusBanner,
  onGenerate,
  onSelectSampleScript,
  onInsertQuickTag,
  textareaRef,
}) => {
  const [viewMode, setViewMode] = useState<"cards" | "raw">("cards");
  const [showSamples, setShowSamples] = useState(false);
  const [showCustomPause, setShowCustomPause] = useState(false);
  const [showSfxMenu, setShowSfxMenu] = useState(false);
  const [sfxCategoryFilter, setSfxCategoryFilter] = useState<BuiltinSfxCategory | "all">("all");
  const [customPauseSec, setCustomPauseSec] = useState("10");
  const [autoInsertParagraphPause, setAutoInsertParagraphPause] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sfxPreviewAudioRef = useRef<HTMLAudioElement | null>(null);

  const playSfxPreview = (sfxId: typeof BUILTIN_SFX_LIBRARY[number]["id"]) => {
    try {
      if (sfxPreviewAudioRef.current) {
        sfxPreviewAudioRef.current.pause();
      }
      const wav = getBuiltinSfxWavBuffer(sfxId, 24000);
      const blob = new Blob([wav], { type: "audio/wav" });
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      sfxPreviewAudioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(url);
      audio.play().catch(() => {});
    } catch {
      // ignore autoplay blocks
    }
  };

  const handleImportFile = async (file: File) => {
    try {
      const text = await file.text();
      const cleaned = importScriptFromFileContent(text, file.name, {
        autoInsertParagraphPause,
        pauseSec: 2.5,
      });
      if (cleaned) {
        onChangeScriptText(cleaned);
        setViewMode("cards");
      }
    } catch (err) {
      console.error("Import script error:", err);
    }
  };

  const handleQuickInsert = (snippet: string, placeAtStart = false) => {
    onInsertQuickTag(snippet, placeAtStart);
    if (viewMode === "cards") {
      setViewMode("raw");
    }
  };

  const handleConfirmCustomPause = () => {
    const val = Math.min(60, Math.max(0.5, parseFloat(customPauseSec) || 5));
    handleQuickInsert(`[Nghỉ ${val}s]`);
    setShowCustomPause(false);
  };

  const estimatedCalls = parsed.estimatedApiCalls;

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFile(true);
      }}
      onDragLeave={() => setIsDraggingFile(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFile(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleImportFile(file);
      }}
      className={`relative siren-abyss-panel rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-4 transition-all ${
        isDraggingFile ? "ring-2 ring-emerald-400/80 bg-[#082230]/90" : ""
      }`}
    >
      {/* Top Header & Quick-Insert Toolbar */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-cyan-500/20">
          <div className="flex items-center gap-3">
            <h2 className="font-crest text-sm sm:text-[15px] font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase">
              Kịch Bản &amp; Điều Phối Giai Điệu
            </h2>
          </div>

          {/* Quick-Insert Bronze Pills matching reference mockup */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleQuickInsert("[Tựa đề] ", true)}
              className="px-2.5 py-1 rounded-lg bg-[#091A28] hover:bg-[#10293D] border border-[#C89246]/45 text-[11px] font-semibold text-amber-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              + Tựa đề
            </button>
            <button
              type="button"
              onClick={() => handleQuickInsert("Nam: ")}
              className="px-2.5 py-1 rounded-lg bg-[#091A28] hover:bg-[#0D2C2B] border border-emerald-400/35 text-[11px] font-semibold text-emerald-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              + Giọng Nam
            </button>
            <button
              type="button"
              onClick={() => handleQuickInsert("Nữ: ")}
              className="px-2.5 py-1 rounded-lg bg-[#091A28] hover:bg-[#231538] border border-purple-400/35 text-[11px] font-semibold text-purple-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              + Giọng Nữ
            </button>
            <button
              type="button"
              onClick={() => handleQuickInsert("[Nghỉ 2s]")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#091A28] hover:bg-[#10293D] border border-[#C89246]/45 text-[11px] font-semibold text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Clock className="w-3 h-3 text-cyan-300" />
              + Nghỉ 2s
            </button>
            <button
              type="button"
              onClick={() => handleQuickInsert("[Nghỉ 5s]")}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#091A28] hover:bg-[#10293D] border border-[#C89246]/45 text-[11px] font-semibold text-slate-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              <Clock className="w-3 h-3 text-cyan-300" />
              + Nghỉ 5s
            </button>

            {/* Custom Pause Popover Trigger */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowCustomPause((v) => !v);
                  setShowSfxMenu(false);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#091A28] hover:bg-[#10293D] border border-slate-600/60 text-[11px] font-semibold text-slate-300 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                title="Chèn khoảng nghỉ tùy chỉnh (VD: 10s, 15s)"
              >
                <Plus className="w-3 h-3" />
                Tùy chỉnh
              </button>
              {showCustomPause && (
                <div className="absolute right-0 mt-1.5 z-30 p-2.5 rounded-xl bg-[#071622] border border-[#C89246]/55 shadow-2xl flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0.5}
                    max={60}
                    step={0.5}
                    value={customPauseSec}
                    onChange={(e) => setCustomPauseSec(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && handleConfirmCustomPause()}
                    className="w-16 px-2 py-1 rounded-md bg-[#040D14] border border-slate-700 text-xs text-slate-100 tabular-nums focus:outline-none focus:border-cyan-400"
                  />
                  <span className="text-[11px] text-slate-400">giây</span>
                  <button
                    type="button"
                    onClick={handleConfirmCustomPause}
                    className="p-1 rounded-md bg-emerald-500/25 hover:bg-emerald-500/35 text-emerald-200 cursor-pointer"
                  >
                    <Check className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>

            {/* 0-Token SFX Tag Inserter */}
            <div className="relative">
              <button
                type="button"
                onClick={() => {
                  setShowSfxMenu((v) => !v);
                  setShowCustomPause(false);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0B2230] hover:bg-[#123347] border border-cyan-400/45 text-[11px] font-semibold text-cyan-200 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                title="Chèn hiệu ứng âm thanh có sẵn trong web (0 Token)"
              >
                <Music className="w-3 h-3 text-emerald-300" />
                + Âm thanh SFX
              </button>
              {showSfxMenu && (
                <div className="absolute right-0 mt-1.5 w-80 sm:w-96 z-30 rounded-xl bg-[#071622] border border-cyan-400/45 shadow-2xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between px-1">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-300">
                      20 Âm thanh SFX tự nhiên · 0 Token API
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowSfxMenu(false)}
                      className="text-[10px] text-slate-400 hover:text-slate-200 cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>

                  {/* Category Filter Bar */}
                  <div className="flex flex-wrap gap-1 px-0.5">
                    {(
                      [
                        { key: "all", label: "Tất cả (20)" },
                        { key: "transition", label: "Chuyển cảnh" },
                        { key: "life", label: "Đời sống" },
                        { key: "drama", label: "Kịch tính" },
                        { key: "nature", label: "Thiên nhiên" },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setSfxCategoryFilter(tab.key)}
                        className={`px-2 py-1 rounded-md text-[10px] font-semibold cursor-pointer transition-colors ${
                          sfxCategoryFilter === tab.key
                            ? "bg-cyan-500/25 text-cyan-100 border border-cyan-400/45"
                            : "bg-[#05101A] text-slate-400 hover:text-slate-200 border border-slate-700/70"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  <div className="max-h-72 overflow-y-auto pr-1 space-y-2">
                    {(Object.keys(SFX_CATEGORY_LABELS) as BuiltinSfxCategory[])
                      .filter((cat) => sfxCategoryFilter === "all" || sfxCategoryFilter === cat)
                      .map((cat) => {
                        const items = BUILTIN_SFX_LIBRARY.filter((s) => s.category === cat);
                        return (
                          <div key={cat} className="space-y-1">
                            <div className="px-1.5 pt-1 text-[10px] font-bold text-amber-300/90 uppercase tracking-wide">
                              {SFX_CATEGORY_LABELS[cat]}
                            </div>
                            {items.map((sfx) => (
                              <div
                                key={sfx.id}
                                className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg hover:bg-cyan-500/10"
                              >
                                <button
                                  type="button"
                                  onClick={() => {
                                    handleQuickInsert(sfx.tag);
                                    setShowSfxMenu(false);
                                  }}
                                  className="flex-1 text-left cursor-pointer min-w-0"
                                >
                                  <div className="text-xs font-semibold text-slate-100 truncate">
                                    {sfx.tag}{" "}
                                    <span className="text-[10px] text-cyan-300 font-mono">
                                      ({sfx.durationSec.toFixed(1)}s)
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-slate-400 line-clamp-1">
                                    {sfx.description}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => playSfxPreview(sfx.id)}
                                  className="px-2 py-1 rounded bg-[#05101A] border border-cyan-500/30 text-[10px] font-semibold text-cyan-200 hover:bg-cyan-500/20 whitespace-nowrap shrink-0 cursor-pointer"
                                >
                                  Nghe
                                </button>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Secondary Control Row: View Mode Switcher + File Import (.TXT/.MD/.SRT) + Sample Scripts */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          {/* View Toggle */}
          <div className="inline-flex items-center rounded-xl bg-[#051019] p-0.5 border border-cyan-500/25">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                viewMode === "cards"
                  ? "bg-gradient-to-r from-cyan-500/25 to-emerald-500/25 text-cyan-100 border border-cyan-400/35"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              Thẻ Thoại Trực Quan
            </button>
            <button
              type="button"
              onClick={() => setViewMode("raw")}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                viewMode === "raw"
                  ? "bg-gradient-to-r from-cyan-500/25 to-emerald-500/25 text-cyan-100 border border-cyan-400/35"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              <FileText className="w-3.5 h-3.5" />
              Soạn Kịch Bản Thô
            </button>
          </div>

          {/* Right tools: Sample Picker + File Import */}
          <div className="flex flex-wrap items-center gap-2">
            {/* Sample Scripts Dropdown */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setShowSamples((v) => !v)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#081926] hover:bg-[#0D2537] border border-slate-700/80 text-xs font-medium text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-amber-300" />
                Kịch bản mẫu (VI/EN/ZH)
              </button>
              {showSamples && (
                <div className="absolute right-0 mt-1.5 w-72 z-30 rounded-xl bg-[#071622] border border-[#C89246]/50 shadow-2xl p-1.5 space-y-1">
                  {SAMPLE_SCRIPTS.map((sample) => (
                    <button
                      key={sample.id}
                      type="button"
                      onClick={() => {
                        onSelectSampleScript(sample.content, sample.suggestedFileName);
                        setShowSamples(false);
                      }}
                      className="w-full text-left px-3 py-2 rounded-lg hover:bg-cyan-500/15 transition-colors cursor-pointer"
                    >
                      <div className="text-xs font-semibold text-slate-100">{sample.title}</div>
                      <div className="text-[10px] text-cyan-300/80 mt-0.5">{sample.languageLabel}</div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Import .TXT/.MD/.SRT */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.srt,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImportFile(file);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#081926] hover:bg-[#0D2537] border border-cyan-500/30 text-xs font-medium text-cyan-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5" />
              Nhập .TXT / .MD / .SRT
            </button>

            <label
              className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer select-none"
              title="Khi nhập file, tự động chèn [Nghỉ 2.5s] vào các dòng trống phân đoạn"
            >
              <input
                type="checkbox"
                checked={autoInsertParagraphPause}
                onChange={(e) => setAutoInsertParagraphPause(e.target.checked)}
                className="accent-emerald-400 rounded cursor-pointer"
              />
              <span className="whitespace-nowrap">Tự chèn nghỉ đoạn</span>
            </label>
          </div>
        </div>
      </div>

      {/* Main Content Area: Visual Track Cards OR Raw Script Editor */}
      {viewMode === "cards" ? (
        <div className="space-y-2.5 min-h-[340px] max-h-[430px] overflow-y-auto pr-1">
          {parsed.tracks.length === 0 ? (
            <div
              onClick={() => setViewMode("raw")}
              className="h-[320px] rounded-xl border border-dashed border-cyan-500/35 bg-[#051019]/70 flex flex-col items-center justify-center gap-2 text-center p-6 cursor-pointer hover:border-emerald-400/50 transition-colors"
            >
              <FileText className="w-8 h-8 text-cyan-400/70" />
              <p className="text-sm font-semibold text-slate-200">
                Chưa có nội dung kịch bản
              </p>
              <p className="text-xs text-slate-400 max-w-md">
                Bấm vào đây để dán kịch bản tiếng Việt, Anh, Trung hoặc kéo thả tệp .TXT / .MD / .SRT vào khung này.
              </p>
            </div>
          ) : (
            parsed.tracks.map((item, idx) => {
              if (item.type === "silence") {
                return (
                  <div
                    key={item.id}
                    onClick={() => setViewMode("raw")}
                    title="Bấm để chỉnh sửa kịch bản"
                    className="py-1.5 flex items-center justify-center gap-3 cursor-pointer group"
                  >
                    <div className="flex-1 h-px border-t border-dashed border-cyan-500/35 group-hover:border-cyan-400/60" />
                    <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-lg bg-[#061522] border border-cyan-500/30 text-[11px] font-mono text-cyan-200/90 tabular-nums">
                      <Clock className="w-3 h-3 text-cyan-300" />
                      [Nghỉ {item.seconds.toFixed(1)}s]
                    </span>
                    <div className="flex-1 h-px border-t border-dashed border-cyan-500/35 group-hover:border-cyan-400/60" />
                  </div>
                );
              }

              if (item.type === "sfx") {
                return (
                  <div
                    key={item.id}
                    className="py-1.5 flex items-center justify-center gap-3"
                  >
                    <div className="flex-1 h-px border-t border-dashed border-emerald-400/35" />
                    <button
                      type="button"
                      onClick={() => playSfxPreview(item.sfxId)}
                      title="Bấm để nghe thử hiệu ứng (0 Token)"
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#082423] hover:bg-[#0D3532] border border-emerald-400/45 text-[11px] font-mono text-emerald-200 tabular-nums cursor-pointer"
                    >
                      <Music className="w-3 h-3 text-emerald-300" />
                      {item.rawTag} · {item.label} ({item.durationSec.toFixed(1)}s · 0 Token)
                    </button>
                    <div className="flex-1 h-px border-t border-dashed border-emerald-400/35" />
                  </div>
                );
              }

              const { turn, estimatedDurationSec } = item;
              const isTitle = turn.isTitle;
              const isNarrator = turn.isNarrator;
              const isFemale = turn.gender === "female";

              const tone = isTitle
                ? "amber"
                : isNarrator
                ? "teal"
                : isFemale
                ? "amethyst"
                : "emerald";

              const cardClasses =
                tone === "amber"
                  ? "bg-gradient-to-r from-[#3D2B12]/55 via-[#241A0D]/55 to-[#16130D]/55 border-[#D4AF37]/65 hover:border-[#FBBF24]"
                  : tone === "teal"
                  ? "bg-gradient-to-r from-[#0C2B40]/70 to-[#081D2D]/70 border-sky-400/45 hover:border-sky-300/70"
                  : tone === "amethyst"
                  ? "bg-gradient-to-r from-[#33194F]/70 via-[#23123A]/70 to-[#160D28]/70 border-purple-400/50 hover:border-purple-300/75"
                  : "bg-gradient-to-r from-[#083530]/70 via-[#072626]/70 to-[#061A1E]/70 border-emerald-400/50 hover:border-emerald-300/75";

              const badgeColor =
                tone === "amber"
                  ? "text-amber-300"
                  : tone === "teal"
                  ? "text-cyan-300"
                  : tone === "amethyst"
                  ? "text-purple-300"
                  : "text-emerald-300";

              const isMutedTurn =
                Boolean(turn.muted) ||
                (!isTitle &&
                  ((shadowingMute === "mute_male" && turn.gender === "male") ||
                    (shadowingMute === "mute_female" && turn.gender === "female")));

              return (
                <div
                  key={item.id}
                  onClick={() => setViewMode("raw")}
                  title="Bấm để chỉnh sửa nội dung câu thoại"
                  className={`rounded-xl border px-4 py-3 transition-all cursor-pointer ${cardClasses} ${
                    isMutedTurn ? "opacity-55 border-dashed" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`text-xs font-bold ${badgeColor}`}>
                          [{isTitle ? "Tựa đề" : turn.speakerName}]
                        </span>
                        {turn.emotionHint && !isTitle && (
                          <span className="text-xs font-medium text-slate-300/90">
                            · {turn.emotionHint}
                          </span>
                        )}
                        {turn.mixedLanguageHint && (
                          <span
                            title={turn.mixedLanguageHint}
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-cyan-300"
                          >
                            <Globe className="w-3 h-3" />
                            Đa ngữ bản xứ
                          </span>
                        )}
                        {isMutedTurn && (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/20 border border-amber-400/40 text-[10px] font-semibold text-amber-200">
                            <VolumeX className="w-3 h-3" />
                            Đang tắt tiếng · 0 Token
                          </span>
                        )}
                      </div>

                      <p
                        className={`text-sm leading-relaxed ${
                          isTitle ? "font-display font-semibold text-amber-100" : "text-slate-100/95"
                        }`}
                      >
                        {turn.cleanText}
                      </p>

                      {isTitle && titlePauseSec > 0 && (
                        <div className="inline-flex items-center gap-1 text-[11px] text-amber-200/80 pt-0.5">
                          <Clock className="w-3 h-3" />
                          Nghỉ {titlePauseSec} giây
                        </div>
                      )}
                    </div>

                    {/* Right side waveform + duration badge matching mockup */}
                    {!isTitle && (
                      <div className="hidden sm:flex items-center gap-3 shrink-0">
                        {!isNarrator && !isMutedTurn && (
                          <MiniSirenWave tone={tone} seed={idx + 3} wide />
                        )}
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#05101A]/85 border border-slate-600/50 text-[11px] font-mono text-slate-200 tabular-nums">
                          {isNarrator ? (
                            <Volume2 className="w-3 h-3 text-cyan-300" />
                          ) : turn.muted ? (
                            <VolumeX className="w-3 h-3 text-amber-300" />
                          ) : null}
                          {formatTimecode(estimatedDurationSec)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <textarea
            ref={textareaRef}
            value={scriptText}
            onChange={(e) => onChangeScriptText(e.target.value)}
            rows={13}
            placeholder="Dán văn bản hoặc kịch bản hội thoại tiếng Việt, Anh, Trung...&#10;&#10;[Tựa đề] Chuyến Tàu Đêm Mùa Thu&#10;Đêm thu Hà Nội se lạnh...&#10;Minh (trầm ấm, xúc động): Em vẫn nhớ lời hứa năm ấy chứ, Lan?&#10;[Nghỉ 2s]&#10;Lan (nghẹn ngào): Sao em quên được hả anh."
            className="w-full min-h-[340px] rounded-xl bg-[#051019]/90 border border-cyan-500/30 p-4 text-sm leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400/70 focus:ring-1 focus:ring-emerald-400/30 resize-y font-sans"
          />
          <p className="text-[11px] text-slate-400">
            Mẹo: Dùng <code className="text-amber-300">[Tựa đề]</code>,{" "}
            <code className="text-emerald-300">Tên nhân vật (cảm xúc):</code>,{" "}
            <code className="text-cyan-300">[Nghỉ 2s]</code> và{" "}
            <code className="text-emerald-300">[Vuốt chuyển cảnh] [Ting] [Lật sách] [Gõ cửa] [Sấm rền]...</code> (20 SFX · 0 Token).
          </p>
        </div>
      )}

      {/* Alerts / Status Banner */}
      {errorMessage && (
        <div className="rounded-xl bg-rose-950/60 border border-rose-400/45 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-100">
          <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
          <span>{errorMessage}</span>
        </div>
      )}
      {statusBanner && !errorMessage && (
        <div className="rounded-xl bg-emerald-950/50 border border-emerald-400/40 px-3.5 py-2 text-xs text-emerald-100 flex items-center justify-between gap-2">
          <span>{statusBanner}</span>
        </div>
      )}

      {/* Bottom Action Bar: Tone Preset + Native Foreign Words + Mode + Single CTA */}
      <div className="pt-2 border-t border-cyan-500/15 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <span className="text-slate-400">Cảm xúc chung:</span>
              <select
                aria-label="Chọn cảm xúc chung"
                value={selectedEmotionIdx}
                onChange={(e) => onChangeEmotionIdx(Number(e.target.value))}
                className="rounded-lg bg-[#071622] border border-cyan-500/30 px-2.5 py-1 text-xs text-cyan-100 focus:outline-none focus:border-emerald-400 cursor-pointer"
              >
                {EMOTION_PRESETS.map((preset, i) => (
                  <option key={preset.label} value={i} className="bg-[#081622]">
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            <label
              className="inline-flex items-center gap-1.5 text-[11px] text-slate-300 cursor-pointer select-none"
              title="Tự động nhận diện từ tiếng Anh / tiếng Trung xen giữa câu để phát âm chuẩn bản xứ"
            >
              <input
                type="checkbox"
                checked={autoNativeForeignPronunciation}
                onChange={(e) => onChangeAutoNativeForeignPronunciation(e.target.checked)}
                className="accent-cyan-400 rounded cursor-pointer"
              />
              <Globe className="w-3.5 h-3.5 text-cyan-300" />
              <span className="whitespace-nowrap">Phát âm chuẩn từ ngoại ngữ xen câu</span>
            </label>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-400">Chế độ:</span>
            <div className="inline-flex rounded-lg bg-[#051019] p-0.5 border border-slate-700/80">
              <button
                type="button"
                onClick={() => onChangeVoiceMode("auto_multi")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  voiceMode === "auto_multi"
                    ? "bg-emerald-500/25 text-emerald-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                Đa vai thông minh
              </button>
              <button
                type="button"
                onClick={() => onChangeVoiceMode("single")}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  voiceMode === "single"
                    ? "bg-cyan-500/25 text-cyan-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                1 Giọng toàn bài
              </button>
            </div>
          </div>
        </div>

        {/* Single Centered Glowing Primary CTA */}
        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            disabled={isGenerating || parsed.turnCount === 0}
            onClick={onGenerate}
            className="siren-cta-glow inline-flex items-center justify-center gap-2.5 px-7 py-3 rounded-xl text-sm font-bold tracking-wide text-[#03131A] transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed w-full sm:w-auto sm:min-w-[380px]"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                {generationProgressText || "Đang lồng tiếng bằng Gemini 3.8 TTS..."}
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4" />
                LỒNG TIẾNG TOÀN BỘ KỊCH BẢN (Tối ưu {Math.max(1, estimatedCalls)} lượt gọi API · Ctrl+Enter)
              </>
            )}
          </button>

          {/* Accurate Live Zero-Token Stats Line */}
          <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] text-slate-300/80 tabular-nums">
            <span>{parsed.charCount.toLocaleString("vi-VN")} ký tự</span>
            <span className="text-slate-600">·</span>
            <span>{parsed.characters.length} vai diễn</span>
            <span className="text-slate-600">·</span>
            <span>
              {parsed.turnCount} câu thoại ({parsed.maleTurnCount} Nam / {parsed.femaleTurnCount} Nữ)
            </span>
            <span className="text-slate-600">·</span>
            <span>
              {parsed.pauseCount} khoảng nghỉ ({parsed.totalPauseSec}s)
            </span>
            {parsed.sfxCount > 0 && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-emerald-300 font-semibold">{parsed.sfxCount} SFX (0 Token)</span>
              </>
            )}
            {parsed.mixedLangTurnCount > 0 && autoNativeForeignPronunciation && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-cyan-300">{parsed.mixedLangTurnCount} câu đa ngữ bản xứ</span>
              </>
            )}
            {parsed.detectedLanguages.length > 0 && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-cyan-300 font-semibold">
                  {parsed.detectedLanguages.map((l) => LANGUAGE_META[l].codeLabel).join(" + ")}
                </span>
              </>
            )}
            {shadowingMute !== "off" && (
              <>
                <span className="text-slate-600">·</span>
                <span className="text-amber-300 font-semibold">
                  Luyện nói: {shadowingMute === "mute_male" ? "Tắt Nam" : "Tắt Nữ"} (0 Token)
                </span>
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
