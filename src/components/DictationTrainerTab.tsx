import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Headphones,
  RotateCcw,
  Play,
  Pause,
  Repeat,
  Eye,
  EyeOff,
  CheckCircle2,
  Upload,
  FileAudio,
  Subtitles,
  ChevronLeft,
  ChevronRight,
  AlertCircle,
  Pencil,
  Download,
} from "lucide-react";
import { HistoryRecordMeta, SubtitleCue } from "../types/studio";
import { formatTimecode, triggerBlobDownload } from "../utils/audioEngine";
import { loadHistoryAudioBlob } from "../utils/historyStorage";
import {
  computeScaledCues,
  generateRawSrtFromCues,
  parseSrtToCues,
  scaleEditedCuesBackToBase,
} from "../utils/subtitleExporter";
import { BronzeFiligreeCorners } from "./SirenChrome";
import { SrtSyncEditor } from "./SrtSyncEditor";

interface DictationTrainerTabProps {
  masterAudioUrl: string | null;
  masterDurationSec: number;
  baseCues: SubtitleCue[];
  baseDurationSec: number;
  historyRecords: HistoryRecordMeta[];
  onSyncMasterCues?: (nextBaseCues: SubtitleCue[]) => void;
  onUpdateHistoryCues?: (historyId: string, nextCues: SubtitleCue[]) => void;
}

export const DictationTrainerTab: React.FC<DictationTrainerTabProps> = ({
  masterAudioUrl,
  masterDurationSec,
  baseCues,
  baseDurationSec,
  historyRecords,
  onSyncMasterCues,
  onUpdateHistoryCues,
}) => {
  const [sourceId, setSourceId] = useState<string>("current_master");
  const [audioUrl, setAudioUrl] = useState<string | null>(masterAudioUrl);
  const [durationSec, setDurationSec] = useState<number>(masterDurationSec);
  const [cues, setCues] = useState<SubtitleCue[]>(() =>
    computeScaledCues(baseCues, baseDurationSec, masterDurationSec)
  );
  const [isEditingSrt, setIsEditingSrt] = useState<boolean>(false);

  // External Audio + .SRT state (0 Token completely local!)
  const [customAudioUrl, setCustomAudioUrl] = useState<string | null>(null);
  const [customAudioName, setCustomAudioName] = useState<string | null>(null);
  const [customAudioDurationSec, setCustomAudioDurationSec] = useState<number>(0);
  const [customSrtCues, setCustomSrtCues] = useState<SubtitleCue[]>([]);
  const [customSrtName, setCustomSrtName] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDraggingFiles, setIsDraggingFiles] = useState<boolean>(false);

  const [selectedCueIdx, setSelectedCueIdx] = useState<number>(0);
  const [loopSentence, setLoopSentence] = useState<boolean>(true);
  const [hideScript, setHideScript] = useState<boolean>(true);
  const [playbackRate, setPlaybackRate] = useState<number>(1.0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [currentTime, setCurrentTime] = useState<number>(0);
  const [userDraft, setUserDraft] = useState<string>("");
  const [checkedResult, setCheckedResult] = useState<{
    accuracyPct: number;
    tokens: { word: string; match: boolean }[];
  } | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ownedBlobUrlRef = useRef<string | null>(null);
  const customAudioUrlRef = useRef<string | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const srtInputRef = useRef<HTMLInputElement | null>(null);

  // Load audio blob/URL ONLY when the selected source or audio file changes (never interrupt playback on cue edits)
  useEffect(() => {
    let cancelled = false;
    const loadAudioSource = async () => {
      if (ownedBlobUrlRef.current) {
        URL.revokeObjectURL(ownedBlobUrlRef.current);
        ownedBlobUrlRef.current = null;
      }

      if (sourceId === "custom_files") {
        setAudioUrl(customAudioUrl);
        setDurationSec(
          customAudioDurationSec ||
            customSrtCues[customSrtCues.length - 1]?.endSec ||
            0
        );
      } else if (sourceId === "current_master") {
        setAudioUrl(masterAudioUrl);
        setDurationSec(masterDurationSec);
      } else {
        const rec = historyRecords.find((r) => r.id === sourceId);
        const blob = await loadHistoryAudioBlob(sourceId);
        if (cancelled || !blob || !rec) return;
        const url = URL.createObjectURL(blob);
        ownedBlobUrlRef.current = url;
        setAudioUrl(url);
        setDurationSec(rec.durationSec);
        const recBaseEnd = rec.cues?.[rec.cues.length - 1]?.endSec || rec.durationSec;
        setCues(computeScaledCues(rec.cues || [], recBaseEnd, rec.durationSec));
      }
      setSelectedCueIdx(0);
      setIsPlaying(false);
      setCurrentTime(0);
      setCheckedResult(null);
    };
    loadAudioSource();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId, masterAudioUrl, customAudioUrl]);

  // Keep cues synced cleanly without interrupting playback when master or custom SRT updates
  useEffect(() => {
    if (sourceId === "current_master") {
      setDurationSec(masterDurationSec);
      setCues(computeScaledCues(baseCues, baseDurationSec, masterDurationSec));
    } else if (sourceId === "custom_files") {
      setCues(customSrtCues);
      if (customAudioDurationSec > 0) {
        setDurationSec(customAudioDurationSec);
      } else if (customSrtCues.length > 0) {
        setDurationSec(customSrtCues[customSrtCues.length - 1].endSec);
      }
    }
  }, [
    sourceId,
    baseCues,
    baseDurationSec,
    masterDurationSec,
    customSrtCues,
    customAudioDurationSec,
  ]);

  useEffect(() => {
    return () => {
      if (ownedBlobUrlRef.current) URL.revokeObjectURL(ownedBlobUrlRef.current);
      if (customAudioUrlRef.current) URL.revokeObjectURL(customAudioUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const handleLoadExternalAudio = (file: File) => {
    setUploadError(null);
    if (customAudioUrlRef.current) {
      URL.revokeObjectURL(customAudioUrlRef.current);
    }
    const url = URL.createObjectURL(file);
    customAudioUrlRef.current = url;
    setCustomAudioUrl(url);
    setCustomAudioName(file.name);
    setCustomAudioDurationSec(0);
    setSourceId("custom_files");
  };

  const handleLoadExternalSrt = async (file: File) => {
    setUploadError(null);
    try {
      const text = await file.text();
      const parsed = parseSrtToCues(text);
      if (parsed.length === 0) {
        setUploadError(
          `Không tìm thấy câu thoại hợp lệ trong "${file.name}". Hãy kiểm tra đúng định dạng .SRT (00:00:01,000 --> 00:00:04,000).`
        );
        return;
      }
      setCustomSrtCues(parsed);
      setCustomSrtName(file.name);
      setSourceId("custom_files");
    } catch {
      setUploadError(`Không thể đọc tệp phụ đề "${file.name}".`);
    }
  };

  const handleMixedFileList = async (files: FileList | File[]) => {
    const arr = Array.from(files);
    for (const file of arr) {
      const lower = file.name.toLowerCase();
      if (lower.endsWith(".srt") || lower.endsWith(".vtt") || lower.endsWith(".lrc")) {
        await handleLoadExternalSrt(file);
      } else if (
        file.type.startsWith("audio/") ||
        /\.(mp3|wav|m4a|ogg|aac|flac|webm|opus)$/i.test(lower)
      ) {
        handleLoadExternalAudio(file);
      } else {
        setUploadError(
          `Định dạng "${file.name}" không được hỗ trợ. Vui lòng chọn file âm thanh (.mp3, .wav, .m4a...) và file phụ đề (.srt, .vtt, .lrc).`
        );
      }
    }
  };

  const activeCue = useMemo(() => cues[selectedCueIdx] || null, [cues, selectedCueIdx]);

  const jumpToCue = (idx: number, autoPlay = true) => {
    if (cues.length === 0) return;
    const clampedIdx = Math.max(0, Math.min(cues.length - 1, idx));
    const target = cues[clampedIdx];
    setSelectedCueIdx(clampedIdx);
    setCheckedResult(null);
    if (!target || !audioRef.current) return;
    audioRef.current.currentTime = target.startSec;
    setCurrentTime(target.startSec);
    if (autoPlay) {
      audioRef.current.play().catch(() => {});
    }
  };

  const rewindSec = (sec: number) => {
    const el = audioRef.current;
    if (!el) return;
    const minBound = loopSentence && activeCue ? activeCue.startSec : 0;
    const next = Math.max(minBound, el.currentTime - sec);
    el.currentTime = next;
    setCurrentTime(next);
  };

  const handleCheckDictation = () => {
    if (!activeCue) return;
    const normalize = (s: string) =>
      s
        .toLowerCase()
        .replace(/[.,!?;:"'()\[\]{}…—–。！？，；：]/g, " ")
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    const expected = normalize(activeCue.text);
    const typed = normalize(userDraft);
    const typedSet = new Set(typed);

    let hits = 0;
    const tokens = expected.map((word, idx) => {
      const ok = typed[idx] === word || typedSet.has(word);
      if (ok) hits++;
      return { word, match: ok };
    });
    const pct = expected.length > 0 ? Math.round((hits / expected.length) * 100) : 0;
    setCheckedResult({ accuracyPct: pct, tokens });
  };

  const handleEditedCuesChange = (nextCues: SubtitleCue[]) => {
    setCues(nextCues);
    if (nextCues.length > 0 && selectedCueIdx >= nextCues.length) {
      setSelectedCueIdx(nextCues.length - 1);
    }
    if (sourceId === "custom_files") {
      setCustomSrtCues(nextCues);
    } else if (sourceId === "current_master") {
      if (onSyncMasterCues) {
        onSyncMasterCues(
          scaleEditedCuesBackToBase(nextCues, baseDurationSec, masterDurationSec)
        );
      }
    } else if (onUpdateHistoryCues) {
      const rec = historyRecords.find((r) => r.id === sourceId);
      const recBaseEnd = rec?.cues?.[rec.cues.length - 1]?.endSec || rec?.durationSec || 0;
      const recDur = rec?.durationSec || 0;
      onUpdateHistoryCues(
        sourceId,
        scaleEditedCuesBackToBase(nextCues, recBaseEnd, recDur)
      );
    }
  };

  const handleDownloadFixedSrt = () => {
    if (cues.length === 0) return;
    const rawSrt = generateRawSrtFromCues(cues, true);
    const baseName =
      sourceId === "custom_files"
        ? (customSrtName || customAudioName || "phu-de-da-sua").replace(/\.[^.]+$/, "")
        : "luyen-nghe-phu-de";
    const blob = new Blob([rawSrt], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, baseName, "srt");
  };

  const hasCustomMedia = Boolean(customAudioUrl || customSrtCues.length > 0);

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setIsDraggingFiles(true);
      }}
      onDragLeave={() => setIsDraggingFiles(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDraggingFiles(false);
        if (e.dataTransfer.files?.length) {
          handleMixedFileList(e.dataTransfer.files);
        }
      }}
      className={`relative siren-bronze-panel rounded-2xl p-5 sm:p-6 space-y-5 transition-all ${
        isDraggingFiles ? "ring-2 ring-emerald-400/80" : ""
      }`}
    >
      <BronzeFiligreeCorners />

      {/* Header + Source Switcher */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C89246]/30">
        <div>
          <h2 className="font-crest text-base sm:text-lg font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase flex items-center gap-2">
            <Headphones className="w-5 h-5 text-cyan-300" />
            Phòng Luyện Nghe Chép Chính Tả
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Nạp trực tiếp file âm thanh + file phụ đề .SRT từ máy của bạn hoặc dùng bản thu có sẵn để luyện nghe chép (0 Token).
          </p>
        </div>

        <select
          aria-label="Chọn nguồn âm thanh luyện nghe chép"
          value={sourceId}
          onChange={(e) => setSourceId(e.target.value)}
          className="px-3 py-1.5 rounded-lg bg-[#05101A] border border-cyan-500/35 text-xs text-slate-100 max-w-xs cursor-pointer"
        >
          <option value="current_master" className="bg-[#081622]">
            Bản thu Master hiện tại ({masterDurationSec > 0 ? formatTimecode(masterDurationSec) : "Trống"})
          </option>
          {hasCustomMedia && (
            <option value="custom_files" className="bg-[#081622]">
              File ngoài ({customAudioName || "Chưa có audio"} + {customSrtCues.length} câu SRT)
            </option>
          )}
          {historyRecords.map((r) => (
            <option key={r.id} value={r.id} className="bg-[#081622]">
              {r.fileName} ({formatTimecode(r.durationSec)})
            </option>
          ))}
        </select>
      </div>

      {/* Zero-Token External Audio + .SRT Importer Bar */}
      <div className="relative z-10 rounded-xl bg-[#05121D]/90 border border-cyan-500/25 p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <input
            ref={audioInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleLoadExternalAudio(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => audioInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#082233] hover:bg-[#0D324A] border border-cyan-400/45 text-xs font-semibold text-cyan-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            <FileAudio className="w-3.5 h-3.5 text-cyan-300" />
            {customAudioName ? `Audio: ${customAudioName.slice(0, 22)}` : "Chọn file âm thanh (.MP3 / .WAV...)"}
          </button>

          <input
            ref={srtInputRef}
            type="file"
            accept=".srt,.vtt,.lrc,text/plain"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleLoadExternalSrt(f);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            onClick={() => srtInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#082423] hover:bg-[#0D3835] border border-emerald-400/45 text-xs font-semibold text-emerald-100 cursor-pointer whitespace-nowrap shrink-0"
          >
            <Subtitles className="w-3.5 h-3.5 text-emerald-300" />
            {customSrtName
              ? `SRT: ${customSrtName.slice(0, 20)} (${customSrtCues.length} câu)`
              : "Chọn file phụ đề (.SRT / .VTT)"}
          </button>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <Upload className="w-3.5 h-3.5 text-cyan-300/80 shrink-0" />
          <span>Hoặc kéo thả cả 2 file Audio + .SRT vào đây (xử lý trực tiếp, 0 Token)</span>
        </div>
      </div>

      {uploadError && (
        <div className="relative z-10 rounded-xl bg-rose-950/60 border border-rose-400/45 px-3.5 py-2.5 flex items-start gap-2 text-xs text-rose-100">
          <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
          <span>{uploadError}</span>
        </div>
      )}

      {!audioUrl ? (
        <div className="relative z-10 py-12 px-4 text-center rounded-xl bg-[#05101A]/70 border border-dashed border-cyan-500/30 text-xs text-slate-300 space-y-2">
          <p className="font-semibold text-slate-200">
            {customSrtCues.length > 0 && sourceId === "custom_files"
              ? `Đã nạp xong ${customSrtCues.length} câu phụ đề từ "${customSrtName}". Hãy chọn tiếp file âm thanh để bắt đầu nghe!`
              : "Chưa có âm thanh để luyện nghe."}
          </p>
          <p className="text-slate-400">
            Hãy bấm chọn cặp file Audio + .SRT ở thanh phía trên, hoặc chọn bản thu có sẵn ở góc phải.
          </p>
        </div>
      ) : (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Player + Rewind 3s/5s + Dictation Pad */}
          <div className="lg:col-span-7 space-y-4">
            <audio
              ref={audioRef}
              src={audioUrl}
              onLoadedMetadata={(e) => {
                const dur = e.currentTarget.duration;
                if (Number.isFinite(dur) && dur > 0) {
                  setDurationSec(dur);
                  if (sourceId === "custom_files") {
                    setCustomAudioDurationSec(dur);
                  }
                }
                e.currentTarget.playbackRate = playbackRate;
              }}
              onPlay={() => setIsPlaying(true)}
              onPause={() => setIsPlaying(false)}
              onEnded={() => setIsPlaying(false)}
              onTimeUpdate={(e) => {
                const t = e.currentTarget.currentTime;
                setCurrentTime(t);
                if (loopSentence && activeCue && t >= activeCue.endSec) {
                  e.currentTarget.currentTime = activeCue.startSec;
                }
              }}
              className="hidden"
            />

            {/* Transport Controls */}
            <div className="rounded-xl bg-[#071622]/90 border border-cyan-500/25 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => rewindSec(5)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#091F30] hover:bg-[#103048] border border-cyan-500/35 text-xs font-semibold text-cyan-200 cursor-pointer tabular-nums"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    -5s
                  </button>
                  <button
                    type="button"
                    onClick={() => rewindSec(3)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#091F30] hover:bg-[#103048] border border-cyan-500/35 text-xs font-semibold text-cyan-200 cursor-pointer tabular-nums"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    -3s
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const el = audioRef.current;
                      if (!el) return;
                      if (el.paused) {
                        if (
                          loopSentence &&
                          activeCue &&
                          (el.currentTime < activeCue.startSec || el.currentTime > activeCue.endSec)
                        ) {
                          el.currentTime = activeCue.startSec;
                        }
                        el.play().catch(() => {});
                      } else {
                        el.pause();
                      }
                    }}
                    className="siren-play-orb w-11 h-11 rounded-full flex items-center justify-center text-cyan-100 cursor-pointer"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <span className="font-mono text-xs text-cyan-200 tabular-nums">
                    {formatTimecode(currentTime)} / {formatTimecode(durationSec)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    aria-label="Tốc độ phát luyện nghe"
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                    className="px-2 py-1 rounded-lg bg-[#040D15] border border-slate-700 text-xs font-mono text-slate-200 cursor-pointer"
                  >
                    <option value={0.7}>0.70x</option>
                    <option value={0.85}>0.85x</option>
                    <option value={1}>1.00x</option>
                    <option value={1.15}>1.15x</option>
                  </select>

                  <button
                    type="button"
                    onClick={() => setLoopSentence((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      loopSentence
                        ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-100"
                        : "bg-[#040D15] border-slate-700 text-slate-400"
                    }`}
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    Lặp câu chọn
                  </button>

                  <button
                    type="button"
                    onClick={() => setHideScript((v) => !v)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                      hideScript
                        ? "bg-amber-500/20 border-amber-400/50 text-amber-100"
                        : "bg-[#040D15] border-slate-700 text-slate-300"
                    }`}
                  >
                    {hideScript ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    {hideScript ? "Đang ẩn chữ" : "Hiện chữ gốc"}
                  </button>
                </div>
              </div>

              {activeCue && (
                <div className="p-3 rounded-lg bg-[#040D15] border border-slate-800 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                    <span className="font-semibold text-cyan-300">
                      Câu #{selectedCueIdx + 1}/{cues.length} · {activeCue.speakerName}
                    </span>
                    <div className="flex items-center gap-2">
                      <span>
                        {formatTimecode(activeCue.startSec)} → {formatTimecode(activeCue.endSec)}
                      </span>
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          disabled={selectedCueIdx <= 0}
                          onClick={() => jumpToCue(selectedCueIdx - 1, true)}
                          title="Câu trước"
                          className="p-1 rounded bg-[#071622] border border-slate-700 text-slate-200 hover:border-cyan-400 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={selectedCueIdx >= cues.length - 1}
                          onClick={() => jumpToCue(selectedCueIdx + 1, true)}
                          title="Câu tiếp theo"
                          className="p-1 rounded bg-[#071622] border border-slate-700 text-slate-200 hover:border-cyan-400 disabled:opacity-40 cursor-pointer"
                        >
                          <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                  <p
                    className={`text-sm leading-relaxed transition-all ${
                      hideScript ? "blur-sm select-none text-slate-500" : "text-slate-100"
                    }`}
                  >
                    {activeCue.text}
                  </p>
                </div>
              )}
            </div>

            {/* Dictation Input & Accuracy Diff */}
            <div className="rounded-xl bg-[#071622]/90 border border-cyan-500/25 p-4 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-200">Gõ lại câu bạn nghe được</span>
                <button
                  type="button"
                  disabled={!activeCue || !userDraft.trim()}
                  onClick={handleCheckDictation}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-xs font-semibold text-emerald-100 cursor-pointer disabled:opacity-45"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Kiểm tra chính tả
                </button>
              </div>
              <textarea
                rows={3}
                value={userDraft}
                onChange={(e) => setUserDraft(e.target.value)}
                placeholder="Nghe đoạn lặp lại bên trên và chép lại nguyên văn vào đây..."
                className="w-full rounded-lg bg-[#040D15] border border-slate-700 p-3 text-sm text-slate-100 focus:outline-none focus:border-emerald-400"
              />
              {checkedResult && (
                <div className="p-3 rounded-lg bg-[#040D15] border border-cyan-500/30 space-y-2">
                  <div className="text-xs font-bold text-cyan-200 tabular-nums">
                    Độ chính xác: {checkedResult.accuracyPct}%
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {checkedResult.tokens.map((tok, i) => (
                      <span
                        key={i}
                        className={tok.match ? "text-emerald-300 font-medium" : "text-rose-300 underline"}
                      >
                        {tok.word}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Right: Selectable Cue Segments List & Manual SRT Editor */}
          <div className="lg:col-span-5 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-amber-200">
                Chọn Câu Để Lặp ({cues.length} câu)
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setIsEditingSrt((v) => !v)}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    isEditingSrt
                      ? "bg-emerald-500/25 border-emerald-400/55 text-emerald-100"
                      : "bg-[#082233] hover:bg-[#0D324A] border-cyan-400/45 text-cyan-100"
                  }`}
                >
                  <Pencil className="w-3 h-3" />
                  {isEditingSrt ? "Xong & Đồng bộ" : "Chỉnh sửa .SRT"}
                </button>
                <button
                  type="button"
                  disabled={cues.length === 0}
                  onClick={handleDownloadFixedSrt}
                  title="Tải file .SRT sau khi đã chỉnh sửa mốc thời gian"
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-[11px] font-semibold text-amber-100 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
                >
                  <Download className="w-3 h-3" />
                  Tải .SRT
                </button>
              </div>
            </div>

            {isEditingSrt ? (
              <SrtSyncEditor
                compact
                cues={cues}
                playbackTimeSec={currentTime}
                selectedIndex={selectedCueIdx}
                onSelectIndex={(idx) => setSelectedCueIdx(idx)}
                onSeekAudio={(sec) => {
                  if (audioRef.current) {
                    audioRef.current.currentTime = sec;
                    setCurrentTime(sec);
                    audioRef.current.play().catch(() => {});
                  }
                }}
                onChangeCues={handleEditedCuesChange}
                maxListHeightClass="max-h-[360px]"
              />
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {cues.length === 0 ? (
                  <div className="p-4 text-xs text-slate-400 text-center space-y-2">
                    <p>Âm thanh này chưa có danh sách phân đoạn câu (.SRT).</p>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => srtInputRef.current?.click()}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-xs font-semibold text-emerald-100 cursor-pointer"
                      >
                        <Subtitles className="w-3.5 h-3.5" />
                        Nạp file .SRT ngay (0 Token)
                      </button>
                      <button
                        type="button"
                        onClick={() => setIsEditingSrt(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#082233] hover:bg-[#0D324A] border border-cyan-400/45 text-xs font-semibold text-cyan-100 cursor-pointer"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        Tạo .SRT thủ công
                      </button>
                    </div>
                  </div>
                ) : (
                  cues.map((cue, idx) => {
                    const active = idx === selectedCueIdx;
                    return (
                      <button
                        key={`${cue.index}-${idx}`}
                        type="button"
                        onClick={() => jumpToCue(idx, true)}
                        className={`w-full text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? "bg-emerald-500/15 border-emerald-400/55"
                            : "bg-[#040D15] border-slate-800 hover:border-cyan-500/35"
                        }`}
                      >
                        <div className="flex items-center justify-between text-[10px] text-slate-400 tabular-nums">
                          <span className="font-semibold text-cyan-300">
                            #{idx + 1} · {cue.speakerName}
                          </span>
                          <span className="font-mono">
                            {formatTimecode(cue.startSec)} – {formatTimecode(cue.endSec)}
                          </span>
                        </div>
                        <div
                          className={`text-xs mt-1 ${
                            hideScript && !active
                              ? "blur-sm select-none text-slate-500"
                              : hideScript
                              ? "blur-sm select-none text-slate-400"
                              : "text-slate-200"
                          }`}
                        >
                          {cue.text}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
