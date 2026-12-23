import React, { useEffect, useMemo, useRef, useState } from "react";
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
  Search,
  Undo2,
  Redo2,
  RotateCcw,
  CopyCheck,
  AlertTriangle,
  Pin,
} from "lucide-react";
import {
  BuiltinSfxCategory,
  EMOTION_PRESETS,
  LANGUAGE_META,
  ShadowingMuteMode,
  SubtitleCue,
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
import { computeScaledCues } from "../utils/subtitleExporter";
import {
  addPrefixSuffixToLines,
  applyBatchReplaceRules,
  BatchReplaceRule,
  CaseConversionMode,
  convertTextCase,
  findLongSentences,
  findMatches,
  FindReplaceOptions,
  getSelectionOrWordAtCursor,
  joinBrokenLines,
  normalizePunctuationForTts,
  normalizeWhitespaceAndBlankLines,
  removeDuplicateLines,
  replaceAllMatches,
  replaceSingleMatchAt,
  splitBySentence,
  splitOrJoinByDelimiter,
  stripBracketedNotes,
  stripUrlsEmojisAndMarkdown,
} from "../utils/scriptTextTools";
import { SAMPLE_SCRIPTS } from "../data/sampleScripts";
import { MiniSirenWave } from "./SirenChrome";
import { EditorToolkitTab, ScriptEditorToolkit } from "./ScriptEditorToolkit";

interface HighlightSpan {
  start: number;
  end: number;
  kind: "long" | "find" | "find_active" | "multicursor";
}

function buildHighlightedNodes(text: string, spans: HighlightSpan[]): React.ReactNode[] {
  if (spans.length === 0) {
    return [text.endsWith("\n") ? `${text} ` : text];
  }

  // Sort by start ascending; higher priority kind overrides overlapping lower priority
  const priority: Record<HighlightSpan["kind"], number> = {
    long: 1,
    find: 2,
    find_active: 3,
    multicursor: 4,
  };
  const sorted = [...spans].sort((a, b) => a.start - b.start || priority[b.kind] - priority[a.kind]);

  // Flatten into non-overlapping intervals keeping highest priority for each slice
  const boundariesSet = new Set<number>([0, text.length]);
  for (const s of sorted) {
    if (s.end > s.start) {
      boundariesSet.add(Math.max(0, s.start));
      boundariesSet.add(Math.min(text.length, s.end));
    }
  }
  const boundaries = Array.from(boundariesSet).sort((a, b) => a - b);

  const nodes: React.ReactNode[] = [];
  for (let i = 0; i < boundaries.length - 1; i++) {
    const a = boundaries[i];
    const b = boundaries[i + 1];
    if (b <= a) continue;
    const slice = text.slice(a, b);
    let bestKind: HighlightSpan["kind"] | null = null;
    for (const s of sorted) {
      if (s.start <= a && s.end >= b) {
        if (!bestKind || priority[s.kind] > priority[bestKind]) {
          bestKind = s.kind;
        }
      }
    }
    if (!bestKind) {
      nodes.push(slice);
    } else {
      const cls =
        bestKind === "multicursor"
          ? "bg-purple-400/35 ring-1 ring-purple-300/80 text-transparent rounded-[2px]"
          : bestKind === "find_active"
          ? "bg-emerald-400/40 ring-1 ring-emerald-300 text-transparent rounded-[2px]"
          : bestKind === "find"
          ? "bg-cyan-400/25 ring-1 ring-cyan-300/50 text-transparent rounded-[2px]"
          : "bg-amber-500/20 border-b border-amber-400/75 text-transparent rounded-[2px]";
      nodes.push(
        <mark key={`${a}-${b}-${bestKind}`} className={cls}>
          {slice}
        </mark>
      );
    }
  }

  if (text.endsWith("\n")) {
    nodes.push(" ");
  }
  return nodes;
}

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
  hasMasterAudio: boolean;
  masterDurationSec: number;
  baseDurationSec: number;
  playbackTimeSec: number;
  cues: SubtitleCue[];
  onSeekAudio: (timeSec: number) => void;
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
  hasMasterAudio,
  masterDurationSec,
  baseDurationSec,
  playbackTimeSec,
  cues,
  onSeekAudio,
}) => {
  const [viewMode, setViewMode] = useState<"cards" | "raw">("cards");
  const [showSamples, setShowSamples] = useState(false);
  const [showCustomPause, setShowCustomPause] = useState(false);
  const [showSfxMenu, setShowSfxMenu] = useState(false);
  const [sfxCategoryFilter, setSfxCategoryFilter] = useState<BuiltinSfxCategory | "all">("all");
  const [customPauseSec, setCustomPauseSec] = useState("10");
  const [autoInsertParagraphPause, setAutoInsertParagraphPause] = useState(false);
  const [isDraggingFile, setIsDraggingFile] = useState(false);

  // Text Editing & Find/Replace Studio states (#1 - #16)
  const [showToolkit, setShowToolkit] = useState(false);
  const [toolkitTab, setToolkitTab] = useState<EditorToolkitTab>("find_replace");
  const [findFocusSignal, setFindFocusSignal] = useState(0);
  const [findOptions, setFindOptions] = useState<FindReplaceOptions>({
    query: "",
    replacement: "",
    useRegex: false,
    matchCase: false,
    wholeWord: false,
  });
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);

  // Undo / Redo / Original Baseline (#15)
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);
  const [baselineText, setBaselineText] = useState<string>(scriptText);
  const lastTypingSnapshotRef = useRef<string>(scriptText);
  const typingTimerRef = useRef<number | null>(null);

  // Multi-cursor Ctrl+D (#14)
  const [multiCursorState, setMultiCursorState] = useState<{
    originalWord: string;
    currentWord: string;
    matchCase: boolean;
    wholeWord: boolean;
    pushedUndo: boolean;
  } | null>(null);
  const multiCursorInputRef = useRef<HTMLInputElement | null>(null);

  // Long Sentence Highlighter (#16)
  const [highlightLongSentences, setHighlightLongSentences] = useState<boolean>(true);
  const [longWordThreshold, setLongWordThreshold] = useState<number>(45);
  const [longJumpIdx, setLongJumpIdx] = useState<number>(0);

  // Subtle inline notice for seek hint or editing feedback
  const [toolNotice, setToolNotice] = useState<string | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sfxPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);

  const showNotice = (msg: string) => {
    setToolNotice(msg);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setToolNotice(null), 4000);
  };

  useEffect(() => {
    return () => {
      if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  // Push immediate snapshot & apply text change (for cleanups / replacements / resets)
  const applyTransformedText = (nextText: string, feedback?: string, updateBaseline = false) => {
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    if (nextText !== scriptText) {
      setUndoStack((prev) => [...prev.slice(-59), scriptText]);
      setRedoStack([]);
      lastTypingSnapshotRef.current = nextText;
      onChangeScriptText(nextText);
    }
    if (updateBaseline) {
      setBaselineText(nextText);
    }
    if (feedback) {
      showNotice(feedback);
    }
  };

  const handleTextareaChange = (nextText: string) => {
    onChangeScriptText(nextText);
    if (typingTimerRef.current) window.clearTimeout(typingTimerRef.current);
    const snapshotBeforeEdit = lastTypingSnapshotRef.current;
    typingTimerRef.current = window.setTimeout(() => {
      if (snapshotBeforeEdit !== nextText) {
        setUndoStack((prev) => [...prev.slice(-59), snapshotBeforeEdit]);
        setRedoStack([]);
        lastTypingSnapshotRef.current = nextText;
      }
    }, 450);
  };

  const handleUndo = () => {
    if (typingTimerRef.current) {
      window.clearTimeout(typingTimerRef.current);
      typingTimerRef.current = null;
    }
    // If user typed something not yet committed to undoStack, revert to last committed snapshot first
    if (lastTypingSnapshotRef.current !== scriptText && undoStack[undoStack.length - 1] !== lastTypingSnapshotRef.current) {
      const target = lastTypingSnapshotRef.current;
      setRedoStack((prev) => [...prev.slice(-59), scriptText]);
      onChangeScriptText(target);
      showNotice("Đã hoàn tác thao tác vừa nhập.");
      return;
    }
    if (undoStack.length === 0) return;
    const prevText = undoStack[undoStack.length - 1];
    setUndoStack((prev) => prev.slice(0, -1));
    setRedoStack((prev) => [...prev.slice(-59), scriptText]);
    lastTypingSnapshotRef.current = prevText;
    onChangeScriptText(prevText);
    showNotice("Đã hoàn tác (Undo).");
  };

  const handleRedo = () => {
    if (redoStack.length === 0) return;
    const nextText = redoStack[redoStack.length - 1];
    setRedoStack((prev) => prev.slice(0, -1));
    setUndoStack((prev) => [...prev.slice(-59), scriptText]);
    lastTypingSnapshotRef.current = nextText;
    onChangeScriptText(nextText);
    showNotice("Đã làm lại (Redo).");
  };

  const handleResetOriginal = () => {
    if (scriptText === baselineText) {
      showNotice("Kịch bản hiện đang giống với bản gốc.");
      return;
    }
    applyTransformedText(baselineText, "Đã khôi phục nguyên trạng bản gốc trước khi chỉnh sửa.");
  };

  // Global Ctrl+H inside Script Tab to open Find & Replace drawer cleanly
  useEffect(() => {
    const onGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "h") {
        e.preventDefault();
        const el = textareaRef.current;
        if (el && document.activeElement === el) {
          const selStart = el.selectionStart ?? 0;
          const selEnd = el.selectionEnd ?? 0;
          if (selEnd > selStart) {
            const selected = scriptText.slice(selStart, selEnd);
            if (!selected.includes("\n")) {
              setFindOptions((prev) => ({ ...prev, query: selected }));
            }
          }
        }
        setViewMode("raw");
        setShowToolkit(true);
        setToolkitTab("find_replace");
        setFindFocusSignal((n) => n + 1);
      }
    };
    window.addEventListener("keydown", onGlobalKeyDown);
    return () => window.removeEventListener("keydown", onGlobalKeyDown);
  }, [scriptText, textareaRef]);

  // Compute Find matches (#2, #3)
  const findResult = useMemo(() => {
    if (!showToolkit || toolkitTab !== "find_replace" || !findOptions.query) {
      return { matches: [], error: null };
    }
    return findMatches(scriptText, findOptions);
  }, [scriptText, findOptions, showToolkit, toolkitTab]);

  useEffect(() => {
    if (activeMatchIdx >= findResult.matches.length) {
      setActiveMatchIdx(0);
    }
  }, [findResult.matches.length, activeMatchIdx]);

  // Compute Multi-Cursor Ctrl+D matches (#14)
  const multiCursorMatches = useMemo(() => {
    if (!multiCursorState || !multiCursorState.currentWord) return [];
    return findMatches(scriptText, {
      query: multiCursorState.currentWord,
      useRegex: false,
      matchCase: multiCursorState.matchCase,
      wholeWord: multiCursorState.wholeWord,
    }).matches;
  }, [scriptText, multiCursorState]);

  // Compute Long Sentences (#16)
  const longSentences = useMemo(() => {
    if (!highlightLongSentences) return [];
    return findLongSentences(scriptText, longWordThreshold);
  }, [scriptText, highlightLongSentences, longWordThreshold]);

  // Synced backdrop highlight spans for Raw Textarea
  const backdropNodes = useMemo(() => {
    const spans: HighlightSpan[] = [];
    for (const ls of longSentences) {
      spans.push({ start: ls.start, end: ls.end, kind: "long" });
    }
    findResult.matches.forEach((m, idx) => {
      spans.push({
        start: m.start,
        end: m.end,
        kind: idx === activeMatchIdx ? "find_active" : "find",
      });
    });
    for (const mc of multiCursorMatches) {
      spans.push({ start: mc.start, end: mc.end, kind: "multicursor" });
    }
    return buildHighlightedNodes(scriptText, spans);
  }, [scriptText, longSentences, findResult.matches, activeMatchIdx, multiCursorMatches]);

  // Scroll & select a character range inside textarea
  const focusTextareaRange = (start: number, end: number) => {
    const el = textareaRef.current;
    if (!el) return;
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start, end);
      const beforeText = scriptText.slice(0, start);
      const lineApprox = beforeText.split("\n").length;
      const targetScroll = Math.max(0, (lineApprox - 4) * 22);
      el.scrollTop = targetScroll;
      if (backdropRef.current) {
        backdropRef.current.scrollTop = el.scrollTop;
      }
    });
  };

  const triggerCtrlDMultiCursor = () => {
    const el = textareaRef.current;
    const selStart = el?.selectionStart ?? 0;
    const selEnd = el?.selectionEnd ?? 0;
    const picked = getSelectionOrWordAtCursor(scriptText, selStart, selEnd);
    if (!picked.word.trim()) {
      showNotice("Hãy đặt con trỏ vào một từ hoặc bôi đen từ cần sửa đồng loạt trước khi bấm Ctrl+D.");
      return;
    }
    setViewMode("raw");
    setMultiCursorState({
      originalWord: picked.word,
      currentWord: picked.word,
      matchCase: true,
      wholeWord: !/\s/.test(picked.word),
      pushedUndo: false,
    });
    requestAnimationFrame(() => {
      multiCursorInputRef.current?.focus();
      multiCursorInputRef.current?.select();
    });
  };

  const handleMultiCursorLiveEdit = (nextWord: string) => {
    if (!multiCursorState) return;
    const prevWord = multiCursorState.currentWord;
    if (prevWord === nextWord) return;
    if (!prevWord) {
      setMultiCursorState({ ...multiCursorState, currentWord: nextWord });
      return;
    }
    const res = replaceAllMatches(scriptText, {
      query: prevWord,
      replacement: nextWord,
      useRegex: false,
      matchCase: multiCursorState.matchCase,
      wholeWord: multiCursorState.wholeWord,
    });
    if (!res.error) {
      if (!multiCursorState.pushedUndo) {
        setUndoStack((prev) => [...prev.slice(-59), scriptText]);
        setRedoStack([]);
      }
      lastTypingSnapshotRef.current = res.text;
      onChangeScriptText(res.text);
      setMultiCursorState({
        ...multiCursorState,
        currentWord: nextWord,
        pushedUndo: true,
      });
    }
  };

  // Accurate per-card timeline position mapping for Click-Card-to-Seek Audio!
  const trackTimeRanges = useMemo(() => {
    const map = new Map<string, { startSec: number; endSec: number; accurate: boolean }>();
    const totalEst = Math.max(0.1, parsed.estimatedTotalSec);

    if (hasMasterAudio && cues.length > 0 && masterDurationSec > 0) {
      const scaled = computeScaledCues(cues, baseDurationSec, masterDurationSec);
      const scaleRatio = baseDurationSec > 0 ? masterDurationSec / baseDurationSec : 1;
      let cueIdx = 0;
      let lastEndSec = 0;

      for (const item of parsed.tracks) {
        if (item.type === "silence") {
          const startSec = lastEndSec;
          const endSec = Math.min(masterDurationSec, startSec + item.seconds * scaleRatio);
          map.set(item.id, { startSec, endSec, accurate: true });
          lastEndSec = endSec;
          continue;
        }

        if (item.type === "sfx") {
          let foundIdx = -1;
          for (let j = cueIdx; j < Math.min(scaled.length, cueIdx + 5); j++) {
            if (scaled[j].isSfx) {
              foundIdx = j;
              break;
            }
          }
          if (foundIdx >= 0) {
            const c = scaled[foundIdx];
            map.set(item.id, { startSec: c.startSec, endSec: c.endSec, accurate: true });
            cueIdx = foundIdx + 1;
            lastEndSec = c.endSec;
          } else {
            const startSec = lastEndSec;
            const endSec = Math.min(masterDurationSec, startSec + item.durationSec * scaleRatio);
            map.set(item.id, { startSec, endSec, accurate: false });
            lastEndSec = endSec;
          }
          continue;
        }

        // Turn item
        const snippet = item.turn.cleanText.slice(0, 18).toLowerCase();
        let foundIdx = -1;
        for (let j = cueIdx; j < Math.min(scaled.length, cueIdx + 6); j++) {
          const c = scaled[j];
          if (c.isSfx) continue;
          if (
            c.characterKey === item.turn.characterKey ||
            (snippet && c.text.toLowerCase().includes(snippet)) ||
            item.turn.isTitle
          ) {
            foundIdx = j;
            break;
          }
        }
        if (foundIdx >= 0) {
          const firstCue = scaled[foundIdx];
          let endCue = firstCue;
          let scan = foundIdx + 1;
          // Consume split sub-chunks for an ultra-long single turn if they belong to the same un-paused turn
          while (
            scan < scaled.length &&
            !scaled[scan].isSfx &&
            scaled[scan].characterKey === firstCue.characterKey &&
            scaled[scan].text.length > 0 &&
            item.turn.cleanText.length > 900 &&
            item.turn.cleanText.toLowerCase().includes(scaled[scan].text.slice(0, 16).toLowerCase())
          ) {
            endCue = scaled[scan];
            scan++;
          }
          map.set(item.id, { startSec: firstCue.startSec, endSec: endCue.endSec, accurate: true });
          cueIdx = scan;
          lastEndSec = endCue.endSec;
        } else {
          const startSec = lastEndSec;
          const endSec = Math.min(masterDurationSec, startSec + item.estimatedDurationSec * scaleRatio);
          map.set(item.id, { startSec, endSec, accurate: false });
          lastEndSec = endSec;
        }
      }
      return map;
    }

    // Fallback proportional timeline when audio is not yet generated
    let estCursor = 0;
    const durationTarget = hasMasterAudio && masterDurationSec > 0 ? masterDurationSec : totalEst;
    for (const item of parsed.tracks) {
      const dur =
        item.type === "silence"
          ? item.seconds
          : item.type === "sfx"
          ? item.durationSec
          : item.estimatedDurationSec;
      const startSec = (estCursor / totalEst) * durationTarget;
      estCursor += dur;
      const endSec = (estCursor / totalEst) * durationTarget;
      map.set(item.id, { startSec, endSec, accurate: false });
    }
    return map;
  }, [parsed.tracks, parsed.estimatedTotalSec, hasMasterAudio, cues, baseDurationSec, masterDurationSec]);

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
        applyTransformedText(cleaned, `Đã nhập nội dung từ "${file.name}".`, true);
        setViewMode("raw");
      }
    } catch (err) {
      console.error("Import script error:", err);
    }
  };

  const handleQuickInsert = (snippet: string, placeAtStart = false) => {
    setUndoStack((prev) => [...prev.slice(-59), scriptText]);
    setRedoStack([]);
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

  const handleSeekTrackItem = (itemId: string) => {
    if (!hasMasterAudio) {
      showNotice("Chưa có âm thanh để tua. Hãy bấm nút Lồng tiếng ở dưới để tạo âm thanh trước.");
      return;
    }
    const range = trackTimeRanges.get(itemId);
    if (!range) return;
    onSeekAudio(range.startSec);
  };

  const estimatedCalls = parsed.estimatedApiCalls;
  const canUndo = undoStack.length > 0 || lastTypingSnapshotRef.current !== scriptText;
  const canRedo = redoStack.length > 0;
  const canResetOriginal = scriptText !== baselineText;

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

        {/* Secondary Control Row: View Mode Switcher + Find/Clean Toggle + Sample/Import */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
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

            {/* Find & Replace / Text Cleanup Studio Toggle */}
            <button
              type="button"
              onClick={() => {
                const nextOpen = !showToolkit;
                setShowToolkit(nextOpen);
                if (nextOpen) {
                  setViewMode("raw");
                  if (toolkitTab === "find_replace") setFindFocusSignal((n) => n + 1);
                }
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                showToolkit
                  ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-100"
                  : "bg-[#071825] hover:bg-[#0D2538] border-cyan-500/30 text-cyan-200"
              }`}
              title="Mở bộ Tìm & Thay thế (Ctrl+H), Dọn dẹp văn bản copy-paste và Định dạng giọng đọc"
            >
              <Search className="w-3.5 h-3.5 text-cyan-300" />
              Tìm &amp; Dọn văn bản (Ctrl+H)
            </button>
          </div>

          {/* Right tools: Sample Picker + File Import */}
          <div className="flex flex-wrap items-center gap-2">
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
                        setBaselineText(sample.content);
                        lastTypingSnapshotRef.current = sample.content;
                        setUndoStack([]);
                        setRedoStack([]);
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

      {/* Collapsible Find/Replace, Text Cleanup & Formatting Studio (#1 - #13) */}
      {showToolkit && (
        <ScriptEditorToolkit
          activeTab={toolkitTab}
          onChangeTab={setToolkitTab}
          onClose={() => setShowToolkit(false)}
          findOptions={findOptions}
          onChangeFindOptions={setFindOptions}
          matchCount={findResult.matches.length}
          activeMatchIndex={activeMatchIdx}
          regexError={findResult.error}
          onPrevMatch={() => {
            if (findResult.matches.length === 0) return;
            const prevIdx =
              (activeMatchIdx - 1 + findResult.matches.length) % findResult.matches.length;
            setActiveMatchIdx(prevIdx);
            const m = findResult.matches[prevIdx];
            if (m) focusTextareaRange(m.start, m.end);
          }}
          onNextMatch={() => {
            if (findResult.matches.length === 0) return;
            const nextIdx = (activeMatchIdx + 1) % findResult.matches.length;
            setActiveMatchIdx(nextIdx);
            const m = findResult.matches[nextIdx];
            if (m) focusTextareaRange(m.start, m.end);
          }}
          onReplaceOne={() => {
            const res = replaceSingleMatchAt(scriptText, activeMatchIdx, findOptions);
            if (res.replaced) {
              applyTransformedText(res.text, "Đã thay thế 1 vị trí.");
            }
          }}
          onReplaceAll={() => {
            const res = replaceAllMatches(scriptText, findOptions);
            if (res.count > 0) {
              applyTransformedText(res.text, `Đã thay thế toàn bộ ${res.count} vị trí khớp.`);
            } else {
              showNotice("Không tìm thấy vị trí nào phù hợp để thay thế.");
            }
          }}
          onApplyBatchRules={(rules: BatchReplaceRule[]) => {
            const res = applyBatchReplaceRules(scriptText, rules);
            if (res.totalReplaced > 0) {
              applyTransformedText(
                res.text,
                `Đã áp dụng ${res.appliedRules} quy tắc và thay thế ${res.totalReplaced} vị trí.`
              );
            } else {
              showNotice("Không có từ nào khớp với các quy tắc đang bật.");
            }
          }}
          onJoinBrokenLines={() =>
            applyTransformedText(
              joinBrokenLines(scriptText),
              "Đã gộp các dòng bị ngắt ngang lưng chừng."
            )
          }
          onNormalizeWhitespace={() =>
            applyTransformedText(
              normalizeWhitespaceAndBlankLines(scriptText),
              "Đã xóa khoảng trắng và dòng trống thừa."
            )
          }
          onStripUrlsEmojisMarkdown={() =>
            applyTransformedText(
              stripUrlsEmojisAndMarkdown(scriptText),
              "Đã lọc sạch link URL, emoji và ký hiệu Markdown."
            )
          }
          onStripBracketedNotes={(opts) =>
            applyTransformedText(
              stripBracketedNotes(scriptText, opts),
              opts.onlyCitations
                ? "Đã xóa các số chú thích [1], [2]."
                : "Đã xóa các chú thích nằm trong ngoặc."
            )
          }
          onRemoveDuplicateLines={() => {
            const res = removeDuplicateLines(scriptText);
            applyTransformedText(
              res.text,
              res.removedCount > 0
                ? `Đã lọc bỏ ${res.removedCount} dòng trùng lặp.`
                : "Không phát hiện dòng nào bị trùng lặp."
            );
          }}
          onAddPrefixSuffix={(prefix, suffix, skipTagOnly) =>
            applyTransformedText(
              addPrefixSuffixToLines(scriptText, prefix, suffix, skipTagOnly),
              "Đã gắn tiền tố / hậu tố vào các dòng."
            )
          }
          onNormalizePunctuation={() =>
            applyTransformedText(
              normalizePunctuationForTts(scriptText),
              "Đã chuẩn hóa dấu câu và bổ sung dấu chấm cuối câu cho giọng đọc."
            )
          }
          onConvertCase={(mode: CaseConversionMode) =>
            applyTransformedText(
              convertTextCase(scriptText, mode),
              "Đã chuyển đổi kiểu chữ toàn bộ kịch bản."
            )
          }
          onSplitBySentence={() =>
            applyTransformedText(
              splitBySentence(scriptText),
              "Đã tách từng câu dài thành mỗi câu một dòng riêng."
            )
          }
          onSplitOrJoinDelimiter={(delim, action) =>
            applyTransformedText(
              splitOrJoinByDelimiter(scriptText, delim, action),
              action === "split"
                ? `Đã tách các mục theo ký tự "${delim}".`
                : `Đã gộp các dòng bằng ký tự "${delim}".`
            )
          }
          findInputFocusSignal={findFocusSignal}
        />
      )}

      {/* Main Content Area: Visual Track Cards (Click to Seek!) OR Raw Script Editor */}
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
              const range = trackTimeRanges.get(item.id);
              const isPlayingHere =
                hasMasterAudio &&
                Boolean(range) &&
                playbackTimeSec >= range!.startSec &&
                playbackTimeSec < range!.endSec;

              if (item.type === "silence") {
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSeekTrackItem(item.id)}
                    title={
                      hasMasterAudio && range
                        ? `Bấm để tua âm thanh đến khoảng nghỉ tại ${formatTimecode(range.startSec)}`
                        : "Tạo âm thanh xong bấm để tua nhanh đến khoảng nghỉ này"
                    }
                    className={`w-full py-1.5 flex items-center justify-center gap-3 cursor-pointer group ${
                      isPlayingHere ? "opacity-100" : ""
                    }`}
                  >
                    <div
                      className={`flex-1 h-px border-t border-dashed ${
                        isPlayingHere
                          ? "border-cyan-300"
                          : "border-cyan-500/35 group-hover:border-cyan-400/75"
                      }`}
                    />
                    <span
                      className={`inline-flex items-center gap-1.5 px-3 py-0.5 rounded-lg border text-[11px] font-mono tabular-nums transition-colors ${
                        isPlayingHere
                          ? "bg-cyan-500/20 border-cyan-300 text-cyan-100"
                          : "bg-[#061522] border-cyan-500/30 group-hover:border-cyan-400 text-cyan-200/90"
                      }`}
                    >
                      <Clock className="w-3 h-3 text-cyan-300" />
                      [Nghỉ {item.seconds.toFixed(1)}s]
                      {hasMasterAudio && range && (
                        <span className="text-[10px] text-cyan-300/80">
                          · {formatTimecode(range.startSec)}
                        </span>
                      )}
                    </span>
                    <div
                      className={`flex-1 h-px border-t border-dashed ${
                        isPlayingHere
                          ? "border-cyan-300"
                          : "border-cyan-500/35 group-hover:border-cyan-400/75"
                      }`}
                    />
                  </button>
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
                      onClick={() =>
                        hasMasterAudio ? handleSeekTrackItem(item.id) : playSfxPreview(item.sfxId)
                      }
                      title={
                        hasMasterAudio && range
                          ? `Bấm để tua âm thanh đến hiệu ứng tại ${formatTimecode(range.startSec)}`
                          : "Bấm để nghe thử hiệu ứng (0 Token)"
                      }
                      className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-lg border text-[11px] font-mono tabular-nums cursor-pointer transition-colors ${
                        isPlayingHere
                          ? "bg-emerald-500/25 border-emerald-300 text-emerald-100"
                          : "bg-[#082423] hover:bg-[#0D3532] border-emerald-400/45 text-emerald-200"
                      }`}
                    >
                      <Music className="w-3 h-3 text-emerald-300" />
                      {item.rawTag} · {item.label} ({item.durationSec.toFixed(1)}s
                      {hasMasterAudio && range ? ` · ${formatTimecode(range.startSec)}` : " · 0 Token"})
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

              const longMatchesInTurn = highlightLongSentences
                ? findLongSentences(turn.cleanText, longWordThreshold)
                : [];
              const displayDur =
                hasMasterAudio && range
                  ? Math.max(0.2, range.endSec - range.startSec)
                  : estimatedDurationSec;

              return (
                <div
                  key={item.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => handleSeekTrackItem(item.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      handleSeekTrackItem(item.id);
                    }
                  }}
                  title={
                    hasMasterAudio && range
                      ? `Bấm để tua âm thanh đến đoạn này (${formatTimecode(range.startSec)})`
                      : "Tạo âm thanh xong bấm vào thẻ để tua nhanh tới đoạn này"
                  }
                  className={`rounded-xl border px-4 py-3 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300 ${cardClasses} ${
                    isMutedTurn ? "opacity-55 border-dashed" : ""
                  } ${
                    isPlayingHere
                      ? "ring-2 ring-cyan-300/80 shadow-[0_0_18px_rgba(34,211,238,0.18)]"
                      : ""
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
                        {longMatchesInTurn.length > 0 && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-300">
                            <AlertTriangle className="w-3 h-3" />
                            Câu dài {longMatchesInTurn[0].wordCount} từ chưa có dấu phẩy
                          </span>
                        )}
                        {hasMasterAudio && range && (
                          <span className="text-[10px] font-mono text-cyan-200/80 tabular-nums">
                            {isPlayingHere
                              ? `· Đang phát (${formatTimecode(range.startSec)})`
                              : `· Tua tới ${formatTimecode(range.startSec)}`}
                          </span>
                        )}
                        {isMutedTurn && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-200">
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

                    {!isTitle && (
                      <div className="hidden sm:flex items-center gap-3 shrink-0">
                        {!isNarrator && !isMutedTurn && (
                          <MiniSirenWave tone={tone} seed={idx + 3} wide />
                        )}
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-mono tabular-nums ${
                            isPlayingHere
                              ? "bg-cyan-500/20 border-cyan-300 text-cyan-100"
                              : "bg-[#05101A]/85 border-slate-600/50 text-slate-200"
                          }`}
                        >
                          {isNarrator ? (
                            <Volume2 className="w-3 h-3 text-cyan-300" />
                          ) : turn.muted ? (
                            <VolumeX className="w-3 h-3 text-amber-300" />
                          ) : null}
                          {formatTimecode(displayDur)}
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
          {/* Quick Editor Utility Bar: Undo / Redo / Reset / Multi-Cursor Ctrl+D / Long Sentence Warning (#14, #15, #16) */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-[#040E17] border border-cyan-500/20 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={!canUndo}
                onClick={handleUndo}
                title="Hoàn tác bước trước (Ctrl+Z)"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#071825] hover:bg-[#0D273A] border border-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <Undo2 className="w-3 h-3 text-cyan-300" />
                Hoàn tác
              </button>
              <button
                type="button"
                disabled={!canRedo}
                onClick={handleRedo}
                title="Làm lại bước vừa hoàn tác (Ctrl+Y)"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#071825] hover:bg-[#0D273A] border border-slate-700 text-slate-200 disabled:opacity-40 cursor-pointer"
              >
                <Redo2 className="w-3 h-3 text-cyan-300" />
                Làm lại
              </button>
              <button
                type="button"
                disabled={!canResetOriginal}
                onClick={handleResetOriginal}
                title="Khôi phục nguyên trạng kịch bản trước khi bấm dọn dẹp"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#071825] hover:bg-[#0D273A] border border-slate-700 text-amber-200 disabled:opacity-40 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Khôi phục gốc
              </button>
              <button
                type="button"
                onClick={() => {
                  setBaselineText(scriptText);
                  showNotice("Đã đặt văn bản hiện tại làm mốc gốc mới.");
                }}
                title="Đặt nội dung hiện tại làm bản gốc để dễ khôi phục sau khi dọn dẹp"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#071825] hover:bg-[#0D273A] border border-slate-700 text-slate-300 cursor-pointer"
              >
                <Pin className="w-3 h-3 text-emerald-300" />
                Đặt mốc gốc
              </button>
              <button
                type="button"
                onClick={triggerCtrlDMultiCursor}
                title="Bôi đen 1 từ hoặc đặt con trỏ vào từ rồi bấm Ctrl+D để sửa đồng loạt mọi vị trí"
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#14172E] hover:bg-[#1E2346] border border-purple-400/40 text-purple-200 cursor-pointer"
              >
                <CopyCheck className="w-3 h-3" />
                Sửa đồng loạt (Ctrl+D)
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={highlightLongSentences}
                  onChange={(e) => setHighlightLongSentences(e.target.checked)}
                  className="accent-amber-400 cursor-pointer"
                />
                <span>Cảnh báo câu dài</span>
              </label>
              {highlightLongSentences && (
                <select
                  aria-label="Ngưỡng từ cảnh báo câu dài"
                  value={longWordThreshold}
                  onChange={(e) => setLongWordThreshold(Number(e.target.value))}
                  className="px-1.5 py-0.5 rounded bg-[#071622] border border-slate-700 text-[11px] text-amber-200 font-mono cursor-pointer"
                >
                  <option value={35}>&ge; 35 từ</option>
                  <option value={45}>&ge; 45 từ</option>
                  <option value={60}>&ge; 60 từ</option>
                </select>
              )}
              {highlightLongSentences && longSentences.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    const idx = longJumpIdx % longSentences.length;
                    const target = longSentences[idx];
                    setLongJumpIdx(idx + 1);
                    if (target) focusTextareaRange(target.start, target.end);
                  }}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-amber-200 font-semibold cursor-pointer tabular-nums"
                  title="Bấm để nhảy tới câu dài chưa có dấu phẩy"
                >
                  <AlertTriangle className="w-3 h-3" />
                  {longSentences.length} câu quá dài
                </button>
              )}
            </div>
          </div>

          {/* Inline Multi-cursor Ctrl+D Live Sync Edit Bar (#14) */}
          {multiCursorState && (
            <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-[#16132E] border border-purple-400/50 text-xs">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[240px]">
                <CopyCheck className="w-4 h-4 text-purple-300 shrink-0" />
                <span className="font-semibold text-purple-200 whitespace-nowrap">
                  Đang chọn {multiCursorMatches.length} vị trí giống nhau:
                </span>
                <input
                  ref={multiCursorInputRef}
                  type="text"
                  value={multiCursorState.currentWord}
                  onChange={(e) => handleMultiCursorLiveEdit(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === "Escape") {
                      e.preventDefault();
                      setMultiCursorState(null);
                      requestAnimationFrame(() => textareaRef.current?.focus());
                    }
                  }}
                  placeholder="Gõ để sửa đồng loạt mọi vị trí..."
                  className="flex-1 min-w-[140px] max-w-xs px-2.5 py-1 rounded bg-[#070814] border border-purple-400/60 text-slate-100 text-xs focus:outline-none focus:border-purple-300"
                />
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    setMultiCursorState({
                      ...multiCursorState,
                      matchCase: !multiCursorState.matchCase,
                    })
                  }
                  className={`px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
                    multiCursorState.matchCase
                      ? "bg-purple-500/30 border-purple-300 text-purple-100"
                      : "bg-[#070814] border-slate-700 text-slate-400"
                  }`}
                >
                  Aa
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setMultiCursorState({
                      ...multiCursorState,
                      wholeWord: !multiCursorState.wholeWord,
                    })
                  }
                  className={`px-2 py-1 rounded text-[10px] font-mono border cursor-pointer ${
                    multiCursorState.wholeWord
                      ? "bg-purple-500/30 border-purple-300 text-purple-100"
                      : "bg-[#070814] border-slate-700 text-slate-400"
                  }`}
                >
                  W
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMultiCursorState(null);
                    requestAnimationFrame(() => textareaRef.current?.focus());
                  }}
                  className="px-2.5 py-1 rounded bg-purple-500/25 hover:bg-purple-500/35 border border-purple-300/50 text-[11px] font-semibold text-purple-100 cursor-pointer"
                >
                  Xong (Enter)
                </button>
              </div>
            </div>
          )}

          {/* Synchronized Highlight Backdrop + Raw Script Textarea */}
          <div className="relative rounded-xl bg-[#051019]/90 border border-cyan-500/30 focus-within:border-emerald-400/70 focus-within:ring-1 focus-within:ring-emerald-400/30 overflow-hidden">
            <div
              ref={backdropRef}
              aria-hidden="true"
              className="pointer-events-none select-none absolute inset-0 p-4 text-sm leading-relaxed font-sans whitespace-pre-wrap break-words text-transparent overflow-y-scroll"
            >
              {backdropNodes}
            </div>
            <textarea
              ref={textareaRef}
              value={scriptText}
              onChange={(e) => handleTextareaChange(e.target.value)}
              onScroll={(e) => {
                if (backdropRef.current) {
                  backdropRef.current.scrollTop = e.currentTarget.scrollTop;
                  backdropRef.current.scrollLeft = e.currentTarget.scrollLeft;
                }
              }}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "d") {
                  e.preventDefault();
                  triggerCtrlDMultiCursor();
                  return;
                }
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
                  e.preventDefault();
                  if (e.shiftKey) handleRedo();
                  else handleUndo();
                  return;
                }
                if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
                  e.preventDefault();
                  handleRedo();
                }
              }}
              rows={13}
              placeholder="Dán văn bản hoặc kịch bản hội thoại tiếng Việt, Anh, Trung...&#10;&#10;[Tựa đề] Chuyến Tàu Đêm Mùa Thu&#10;Đêm thu Hà Nội se lạnh...&#10;Minh (trầm ấm, xúc động): Em vẫn nhớ lời hứa năm ấy chứ, Lan?&#10;[Nghỉ 2s]&#10;Lan (nghẹn ngào): Sao em quên được hả anh."
              className="relative z-10 w-full h-[340px] bg-transparent p-4 text-sm leading-relaxed text-slate-100 caret-cyan-300 placeholder:text-slate-500 focus:outline-none resize-y font-sans overflow-y-scroll"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
            <p>
              Mẹo: Dùng <code className="text-amber-300">[Tựa đề]</code>,{" "}
              <code className="text-emerald-300">Tên nhân vật (cảm xúc):</code>,{" "}
              <code className="text-cyan-300">[Nghỉ 2s]</code> và{" "}
              <code className="text-emerald-300">[Vuốt chuyển cảnh] [Ting] [Lật sách] [Gõ cửa] [Sấm rền]...</code> (20 SFX · 0 Token).
            </p>
            {longSentences.length > 0 && highlightLongSentences && (
              <button
                type="button"
                onClick={() =>
                  applyTransformedText(
                    splitBySentence(scriptText),
                    "Đã tự động tách các câu dài xuống dòng để đọc mượt hơn."
                  )
                }
                className="text-amber-300 hover:text-amber-200 font-semibold cursor-pointer whitespace-nowrap"
              >
                Tách nhanh câu dài xuống dòng
              </button>
            )}
          </div>
        </div>
      )}

      {/* Alerts / Editing Feedback / Status Banner */}
      {toolNotice && !errorMessage && (
        <div className="rounded-xl bg-cyan-950/55 border border-cyan-400/40 px-3.5 py-2 text-xs text-cyan-100 flex items-center justify-between gap-2">
          <span>{toolNotice}</span>
          <button
            type="button"
            onClick={() => setToolNotice(null)}
            className="text-cyan-300/80 hover:text-cyan-100 text-[11px] cursor-pointer"
          >
            Đóng
          </button>
        </div>
      )}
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
