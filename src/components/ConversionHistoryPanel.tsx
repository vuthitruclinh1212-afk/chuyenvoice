import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Play,
  Pause,
  Download,
  Pencil,
  Check,
  X,
  Trash2,
  Search,
  History,
  Subtitles,
  Loader2,
  FileEdit,
  ArrowUpRight,
  Save,
  ListMusic,
  Moon,
  SkipBack,
  SkipForward,
  Repeat,
  Plus,
  ChevronUp,
  ChevronDown,
  Volume2,
  Upload,
  FileAudio,
} from "lucide-react";
import {
  ACOUSTIC_PRESETS,
  ExportQualityKey,
  HistoryRecordMeta,
  LANGUAGE_META,
  LanguageCode,
  SleepExternalTrackMeta,
} from "../types/studio";
import {
  convertWavBufferToExportAsync,
  formatFileSize,
  formatTimecode,
  triggerBlobDownload,
} from "../utils/audioEngine";
import {
  clearAllSleepUploadTracks,
  deleteSleepUploadTrack,
  loadHistoryAudioBlob,
  loadSleepUploadBlob,
  loadSleepUploadMetaList,
  saveSleepUploadTrack,
} from "../utils/historyStorage";
import { generateSrtContent } from "../utils/subtitleExporter";
import { BronzeFiligreeCorners } from "./SirenChrome";

const SLEEP_QUEUE_STORAGE_KEY = "voxstage_sleep_queue_ids_v1";

function readAudioFileDurationSec(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    const finish = (dur: number) => {
      audio.onloadedmetadata = null;
      audio.onerror = null;
      audio.src = "";
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };
    audio.preload = "metadata";
    audio.onloadedmetadata = () => finish(audio.duration);
    audio.onerror = () => finish(0);
    audio.src = url;
  });
}

const MAX_EDITABLE_RECENT_SCRIPTS = 10;

export function getEditableScriptFromHistory(record: HistoryRecordMeta): string {
  if (typeof record.scriptText === "string" && record.scriptText.trim().length > 0) {
    return record.scriptText;
  }
  if (record.cues && record.cues.length > 0) {
    const lines: string[] = [];
    for (const cue of record.cues) {
      const clean = cue.text.replace(/^\[Luyện nói\]\s*/i, "").trim();
      if (!clean) continue;
      if (cue.isTitle) {
        lines.push(`[Tựa đề] ${clean}`);
      } else if (cue.characterKey === "narrator") {
        lines.push(clean);
      } else {
        lines.push(`${cue.speakerName}: ${clean}`);
      }
      if (cue.postSilenceSec && cue.postSilenceSec > 0) {
        lines.push(`[Nghỉ ${cue.postSilenceSec}s]`);
      }
    }
    if (lines.length > 0) {
      return lines.join("\n");
    }
  }
  return record.scriptPreview || "";
}

interface ConversionHistoryPanelProps {
  records: HistoryRecordMeta[];
  onRename: (id: string, newName: string) => void;
  onUpdateScript: (id: string, newScriptText: string) => Promise<void> | void;
  onLoadScriptToEditor: (record: HistoryRecordMeta, scriptOverride?: string) => void;
  onDelete: (id: string) => void;
}

export const ConversionHistoryPanel: React.FC<ConversionHistoryPanelProps> = ({
  records,
  onRename,
  onUpdateScript,
  onLoadScriptToEditor,
  onDelete,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [langFilter, setLangFilter] = useState<LanguageCode | "all">("all");
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [loadingPlayId, setLoadingPlayId] = useState<string | null>(null);
  const [exportingId, setExportingId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [editingScriptId, setEditingScriptId] = useState<string | null>(null);
  const [draftScript, setDraftScript] = useState("");
  const [savingScriptId, setSavingScriptId] = useState<string | null>(null);
  const [rowQualityMap, setRowQualityMap] = useState<Record<string, ExportQualityKey>>({});
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  const audioElRef = useRef<HTMLAudioElement | null>(null);
  const activeUrlRef = useRef<string | null>(null);

  // --- #10 Sequential Playlist Queue + Progressive Sleep Fade-Out Timer ---
  const [showQueuePanel, setShowQueuePanel] = useState<boolean>(false);
  const [queueIds, setQueueIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem(SLEEP_QUEUE_STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
    } catch {
      return [];
    }
  });
  const [externalSleepTracks, setExternalSleepTracks] = useState<SleepExternalTrackMeta[]>([]);
  const [externalTracksLoaded, setExternalTracksLoaded] = useState<boolean>(false);
  const [isDraggingSleepFiles, setIsDraggingSleepFiles] = useState<boolean>(false);
  const [isUploadingSleepFiles, setIsUploadingSleepFiles] = useState<boolean>(false);
  const [sleepUploadNotice, setSleepUploadNotice] = useState<string | null>(null);
  const [queueIndex, setQueueIndex] = useState<number>(0);
  const [queueIsPlaying, setQueueIsPlaying] = useState<boolean>(false);
  const [queueLoading, setQueueLoading] = useState<boolean>(false);
  const [queueLoop, setQueueLoop] = useState<boolean>(false);
  const [sleepMinutesPreset, setSleepMinutesPreset] = useState<number>(0); // 0 = off
  const [customSleepMinutes, setCustomSleepMinutes] = useState<string>("20");
  const [sleepRemainingSec, setSleepRemainingSec] = useState<number>(0);
  const [fadeOutWindowSec, setFadeOutWindowSec] = useState<number>(30);
  const [currentFadeGain, setCurrentFadeGain] = useState<number>(1);

  const queueAudioRef = useRef<HTMLAudioElement | null>(null);
  const queueBlobUrlRef = useRef<string | null>(null);
  const sleepUploadInputRef = useRef<HTMLInputElement | null>(null);
  const webAudioCtxRef = useRef<AudioContext | null>(null);
  const webAudioGainRef = useRef<GainNode | null>(null);
  const webAudioSourceAttachedRef = useRef<boolean>(false);

  // Safely revoke any active Blob URL on unmount or track switch (fixes memory leak!)
  const revokeActiveAudio = () => {
    if (audioElRef.current) {
      audioElRef.current.pause();
      audioElRef.current.src = "";
      audioElRef.current = null;
    }
    if (activeUrlRef.current) {
      URL.revokeObjectURL(activeUrlRef.current);
      activeUrlRef.current = null;
    }
  };

  const ensureQueueGainGraph = () => {
    const audioEl = queueAudioRef.current;
    if (!audioEl) return;
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      if (!webAudioCtxRef.current && AudioCtx) {
        webAudioCtxRef.current = new AudioCtx();
      }
      const ctx = webAudioCtxRef.current;
      if (!ctx) return;
      if (ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
      if (!webAudioSourceAttachedRef.current) {
        const source = ctx.createMediaElementSource(audioEl);
        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(1, ctx.currentTime);
        source.connect(gainNode);
        gainNode.connect(ctx.destination);
        webAudioGainRef.current = gainNode;
        webAudioSourceAttachedRef.current = true;
      }
    } catch {
      // Fallback safely to HTMLAudioElement.volume fading if AudioContext blocked
    }
  };

  const applyQueueGainImmediate = (gainVal: number) => {
    const clamped = Math.max(0, Math.min(1, gainVal));
    setCurrentFadeGain(clamped);
    if (webAudioGainRef.current && webAudioCtxRef.current) {
      try {
        webAudioGainRef.current.gain.setTargetAtTime(
          clamped,
          webAudioCtxRef.current.currentTime,
          0.08
        );
      } catch {
        // ignore
      }
    }
    if (queueAudioRef.current) {
      queueAudioRef.current.volume = clamped;
    }
  };

  const stopQueueAudio = () => {
    if (queueAudioRef.current) {
      queueAudioRef.current.pause();
    }
    setQueueIsPlaying(false);
    applyQueueGainImmediate(1);
  };

  useEffect(() => {
    return () => {
      revokeActiveAudio();
      if (queueBlobUrlRef.current) {
        URL.revokeObjectURL(queueBlobUrlRef.current);
      }
      if (webAudioCtxRef.current) {
        webAudioCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Load persisted external sleep uploads from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    loadSleepUploadMetaList().then((list) => {
      if (cancelled) return;
      setExternalSleepTracks(list);
      setExternalTracksLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist sleep queue IDs in localStorage
  useEffect(() => {
    try {
      localStorage.setItem(SLEEP_QUEUE_STORAGE_KEY, JSON.stringify(queueIds));
    } catch {
      // ignore storage quota
    }
  }, [queueIds]);

  // Keep queueIds pruned if records or external tracks get deleted
  useEffect(() => {
    if (!externalTracksLoaded) return;
    const existing = new Set([
      ...records.map((r) => r.id),
      ...externalSleepTracks.map((t) => t.id),
    ]);
    setQueueIds((prev) => {
      const next = prev.filter((id) => existing.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [records, externalSleepTracks, externalTracksLoaded]);

  const recentEditableIds = useMemo(() => {
    const sortedRecent = [...records]
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, MAX_EDITABLE_RECENT_SCRIPTS);
    return new Set(sortedRecent.map((r) => r.id));
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((rec) => {
      if (langFilter !== "all" && !rec.languages.includes(langFilter)) return false;
      if (!q) return true;
      return (
        rec.fileName.toLowerCase().includes(q) ||
        rec.scriptPreview.toLowerCase().includes(q) ||
        (rec.scriptText && rec.scriptText.toLowerCase().includes(q)) ||
        rec.charactersSummary.some((c) => c.toLowerCase().includes(q))
      );
    });
  }, [records, searchQuery, langFilter]);

  const handleTogglePlay = async (record: HistoryRecordMeta) => {
    if (playingId === record.id) {
      revokeActiveAudio();
      setPlayingId(null);
      return;
    }

    revokeActiveAudio();
    setPlayingId(null);
    setLoadingPlayId(record.id);

    try {
      const blob = await loadHistoryAudioBlob(record.id);
      if (!blob) {
        setLoadingPlayId(null);
        return;
      }
      stopQueueAudio();
      const url = URL.createObjectURL(blob);
      activeUrlRef.current = url;
      const audio = new Audio(url);
      audioElRef.current = audio;
      audio.onended = () => {
        setPlayingId(null);
        revokeActiveAudio();
      };
      audio.onerror = () => {
        setPlayingId(null);
        revokeActiveAudio();
      };
      await audio.play();
      setPlayingId(record.id);
    } catch (err) {
      console.warn("History playback error:", err);
      revokeActiveAudio();
    } finally {
      setLoadingPlayId(null);
    }
  };

  const queuedTracks = useMemo(() => {
    const recMap = new Map(records.map((r) => [r.id, r]));
    const extMap = new Map(externalSleepTracks.map((t) => [t.id, t]));
    const list: {
      id: string;
      fileName: string;
      durationSec: number;
      sourceType: "history" | "uploaded";
      byteSize?: number;
    }[] = [];
    for (const id of queueIds) {
      const rec = recMap.get(id);
      if (rec) {
        list.push({
          id: rec.id,
          fileName: rec.fileName,
          durationSec: rec.durationSec,
          sourceType: "history",
          byteSize: rec.byteSize,
        });
        continue;
      }
      const ext = extMap.get(id);
      if (ext) {
        list.push({
          id: ext.id,
          fileName: ext.fileName,
          durationSec: ext.durationSec,
          sourceType: "uploaded",
          byteSize: ext.byteSize,
        });
      }
    }
    return list;
  }, [records, externalSleepTracks, queueIds]);

  const activeQueueTrack = queuedTracks[queueIndex] || null;

  const handleAddExternalSleepFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setSleepUploadNotice(null);
    setIsUploadingSleepFiles(true);
    setShowQueuePanel(true);

    const addedMetas: SleepExternalTrackMeta[] = [];
    const errors: string[] = [];

    try {
      for (const file of files) {
        const isAudio =
          file.type.startsWith("audio/") ||
          /\.(mp3|wav|m4a|ogg|aac|flac|webm|opus)$/i.test(file.name);
        if (!isAudio) {
          errors.push(`"${file.name}" không phải file âm thanh hợp lệ.`);
          continue;
        }
        const durationSec = await readAudioFileDurationSec(file);
        const id = `sleep_ext_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
        const meta: SleepExternalTrackMeta = {
          id,
          fileName: file.name,
          durationSec,
          byteSize: file.size,
          mimeType: file.type || "audio/mpeg",
          createdAt: new Date().toISOString(),
        };
        const res = await saveSleepUploadTrack(meta, file);
        if (res.ok) {
          addedMetas.push(meta);
        } else if (res.error) {
          errors.push(res.error);
          break;
        }
      }

      if (addedMetas.length > 0) {
        setExternalSleepTracks((prev) => [...prev, ...addedMetas]);
        setQueueIds((prev) => [...prev, ...addedMetas.map((m) => m.id)]);
      }

      if (errors.length > 0) {
        setSleepUploadNotice(errors[0]);
      } else if (addedMetas.length > 0) {
        setSleepUploadNotice(
          `Đã thêm ${addedMetas.length} file âm thanh ngoài vào danh sách phát khi ngủ.`
        );
      }
    } finally {
      setIsUploadingSleepFiles(false);
    }
  };

  const playQueueAtIndex = async (idx: number) => {
    if (queuedTracks.length === 0) return;
    const bounded = Math.max(0, Math.min(queuedTracks.length - 1, idx));
    const track = queuedTracks[bounded];
    if (!track) return;

    revokeActiveAudio();
    setPlayingId(null);
    setQueueIndex(bounded);
    setQueueLoading(true);
    try {
      const blob =
        track.sourceType === "uploaded"
          ? await loadSleepUploadBlob(track.id)
          : await loadHistoryAudioBlob(track.id);
      if (!blob || !queueAudioRef.current) return;
      if (queueBlobUrlRef.current) {
        URL.revokeObjectURL(queueBlobUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      queueBlobUrlRef.current = url;
      ensureQueueGainGraph();
      const audioEl = queueAudioRef.current;
      audioEl.src = url;
      audioEl.currentTime = 0;
      await audioEl.play();
      setQueueIsPlaying(true);
    } catch (err) {
      console.warn("Queue play error:", err);
      setQueueIsPlaying(false);
    } finally {
      setQueueLoading(false);
    }
  };

  const toggleQueuePlayPause = async () => {
    if (queuedTracks.length === 0) return;
    const el = queueAudioRef.current;
    if (!el) return;
    if (queueIsPlaying) {
      el.pause();
      setQueueIsPlaying(false);
      return;
    }
    if (el.src && el.paused && el.currentTime > 0) {
      ensureQueueGainGraph();
      await el.play().catch(() => {});
      setQueueIsPlaying(true);
      return;
    }
    await playQueueAtIndex(queueIndex < queuedTracks.length ? queueIndex : 0);
  };

  const handleQueueEnded = () => {
    if (queuedTracks.length === 0) {
      setQueueIsPlaying(false);
      return;
    }
    if (queueIndex + 1 < queuedTracks.length) {
      void playQueueAtIndex(queueIndex + 1);
    } else if (queueLoop) {
      void playQueueAtIndex(0);
    } else {
      setQueueIsPlaying(false);
    }
  };

  const addRecordToQueue = (recordId: string) => {
    setQueueIds((prev) => (prev.includes(recordId) ? prev : [...prev, recordId]));
    setShowQueuePanel(true);
  };

  const addAllFilteredToQueue = () => {
    const ids = filteredRecords.map((r) => r.id);
    if (ids.length === 0) return;
    setQueueIds((prev) => {
      const merged = [...prev];
      for (const id of ids) {
        if (!merged.includes(id)) merged.push(id);
      }
      return merged;
    });
    setShowQueuePanel(true);
  };

  const moveQueueItem = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= queueIds.length) return;
    setQueueIds((prev) => {
      const next = [...prev];
      const [item] = next.splice(idx, 1);
      next.splice(target, 0, item);
      return next;
    });
    if (queueIndex === idx) setQueueIndex(target);
    else if (queueIndex === target) setQueueIndex(idx);
  };

  const activateSleepTimer = (minutes: number) => {
    if (minutes <= 0) {
      setSleepMinutesPreset(0);
      setSleepRemainingSec(0);
      applyQueueGainImmediate(1);
      return;
    }
    setSleepMinutesPreset(minutes);
    setSleepRemainingSec(Math.round(minutes * 60));
    applyQueueGainImmediate(1);
  };

  // Sleep countdown tick + smooth progressive fade-out over `fadeOutWindowSec`
  useEffect(() => {
    if (sleepMinutesPreset <= 0 || sleepRemainingSec <= 0) return;
    const timer = window.setInterval(() => {
      setSleepRemainingSec((prev) => {
        const next = Math.max(0, prev - 1);
        const effFade = Math.max(5, Math.min(fadeOutWindowSec, sleepMinutesPreset * 60));
        if (next <= 0) {
          if (queueAudioRef.current) {
            queueAudioRef.current.pause();
          }
          setQueueIsPlaying(false);
          setSleepMinutesPreset(0);
          window.setTimeout(() => applyQueueGainImmediate(1), 250);
          return 0;
        }
        if (next <= effFade) {
          applyQueueGainImmediate(next / effFade);
        } else {
          applyQueueGainImmediate(1);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sleepMinutesPreset, fadeOutWindowSec, sleepRemainingSec > 0]);

  const formatSleepCountdown = (totalSec: number) => {
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = Math.floor(totalSec % 60);
    if (hrs > 0) {
      return `${hrs}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
    }
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  };

  const handleDownload = async (record: HistoryRecordMeta) => {
    const quality: ExportQualityKey = rowQualityMap[record.id] || "mp3_320";
    setExportingId(record.id);
    setFallbackNotice(null);

    try {
      const wavBlob = await loadHistoryAudioBlob(record.id);
      if (!wavBlob) return;

      if (quality === "wav_lossless") {
        triggerBlobDownload(wavBlob, record.fileName, "wav");
        return;
      }

      const wavBuffer = await wavBlob.arrayBuffer();
      const kbps = quality === "mp3_192" ? 192 : 320;
      const result = await convertWavBufferToExportAsync(wavBuffer, "mp3", kbps);
      triggerBlobDownload(result.blob, record.fileName, result.actualFormat);
      if (result.didFallback) {
        setFallbackNotice(
          "Trình duyệt gặp lỗi bộ mã hóa MP3 nên đã tự động xuất đúng định dạng WAV nguyên bản (.wav)."
        );
      }
    } finally {
      setExportingId(null);
    }
  };

  const handleDownloadSrt = (record: HistoryRecordMeta) => {
    if (!record.cues || record.cues.length === 0) return;
    const baseEnd = record.cues[record.cues.length - 1]?.endSec || record.durationSec;
    const srt = generateSrtContent(record.cues, baseEnd, record.durationSec, true);
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, record.fileName, "srt");
  };

  const startEditing = (record: HistoryRecordMeta) => {
    setEditingId(record.id);
    setDraftName(record.fileName);
  };

  const commitRename = (id: string) => {
    const clean = draftName.trim();
    if (clean) {
      onRename(id, clean);
    }
    setEditingId(null);
  };

  const toggleScriptEditor = (record: HistoryRecordMeta) => {
    if (editingScriptId === record.id) {
      setEditingScriptId(null);
      return;
    }
    setEditingScriptId(record.id);
    setDraftScript(getEditableScriptFromHistory(record));
  };

  const commitScriptEdit = async (id: string) => {
    const cleaned = draftScript.trim();
    if (!cleaned) return;
    setSavingScriptId(id);
    try {
      await onUpdateScript(id, draftScript);
      setEditingScriptId(null);
    } finally {
      setSavingScriptId(null);
    }
  };

  const handleOpenInMainEditor = async (record: HistoryRecordMeta) => {
    const finalScript =
      editingScriptId === record.id ? draftScript : getEditableScriptFromHistory(record);
    if (editingScriptId === record.id && draftScript.trim()) {
      await onUpdateScript(record.id, draftScript);
    }
    setEditingScriptId(null);
    onLoadScriptToEditor(record, finalScript);
  };

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat("vi-VN", {
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <section className="relative siren-bronze-panel rounded-2xl p-5 sm:p-6 space-y-5">
      <BronzeFiligreeCorners />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#C89246]/30">
        <div>
          <h2 className="font-crest text-base sm:text-lg font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase flex items-center gap-2">
            <History className="w-5 h-5 text-cyan-300" />
            Thư Viện Lịch Sử Chuyển Đổi ({records.length})
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Lưu trữ nhị phân tối ưu dung lượng ngay trên trình duyệt — nghe lại, đổi tên, chỉnh sửa kịch bản của {MAX_EDITABLE_RECENT_SCRIPTS} lần gần nhất và tải MP3 / WAV / SRT bất cứ lúc nào (0 Token).
          </p>
        </div>

        {/* Search + Language Filter + Queue Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên tệp hoặc câu thoại..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#05101A] border border-cyan-500/30 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400 w-52"
            />
          </div>

          <div className="inline-flex rounded-lg bg-[#05101A] border border-slate-700/80 p-0.5">
            {(["all", "vi", "en", "zh"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLangFilter(code)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                  langFilter === code
                    ? "bg-cyan-500/25 text-cyan-200"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {code === "all" ? "Tất cả" : LANGUAGE_META[code].codeLabel}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setShowQueuePanel((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              showQueuePanel || queueIds.length > 0
                ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-100"
                : "bg-[#091D2C] border-cyan-500/35 text-cyan-200"
            }`}
          >
            <Moon className="w-3.5 h-3.5 text-amber-300" />
            Hàng đợi ngủ ({queuedTracks.length})
          </button>

          <input
            ref={sleepUploadInputRef}
            type="file"
            multiple
            accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm,.opus"
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) {
                void handleAddExternalSleepFiles(e.target.files);
              }
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={isUploadingSleepFiles}
            onClick={() => sleepUploadInputRef.current?.click()}
            title="Chọn một hoặc nhiều file âm thanh từ máy (.MP3, .WAV, .M4A...) để thêm vào danh sách phát khi ngủ"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#082233] hover:bg-[#0D324A] border border-cyan-400/45 text-xs font-semibold text-cyan-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
          >
            {isUploadingSleepFiles ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-cyan-300" />
            ) : (
              <Upload className="w-3.5 h-3.5 text-cyan-300" />
            )}
            Nạp audio vào ngủ
          </button>

          {filteredRecords.length > 0 && (
            <button
              type="button"
              onClick={addAllFilteredToQueue}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#081926] hover:bg-[#0D2537] border border-slate-700 text-xs font-semibold text-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5 text-cyan-300" />
              Xếp tất cả
            </button>
          )}
        </div>
      </div>

      {/* Persistent hidden audio element wired to Web Audio GainNode for smooth Sleep Fade-Out */}
      <audio
        ref={queueAudioRef}
        onEnded={handleQueueEnded}
        onPause={() => setQueueIsPlaying(false)}
        onPlay={() => setQueueIsPlaying(true)}
        className="hidden"
      />

      {/* #10 SEQUENTIAL PLAYLIST QUEUE + SLEEP TIMER (FADE-OUT) PANEL */}
      {showQueuePanel && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDraggingSleepFiles(true);
          }}
          onDragLeave={() => setIsDraggingSleepFiles(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDraggingSleepFiles(false);
            if (e.dataTransfer.files?.length) {
              void handleAddExternalSleepFiles(e.dataTransfer.files);
            }
          }}
          className={`relative z-10 rounded-xl bg-[#05121E]/95 border p-4 space-y-4 transition-all ${
            isDraggingSleepFiles ? "border-emerald-400 ring-2 ring-emerald-400/50" : "border-cyan-400/40"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-cyan-500/20">
            <div>
              <h3 className="text-sm font-bold text-cyan-100 flex items-center gap-2">
                <ListMusic className="w-4 h-4 text-emerald-300" />
                Hàng Đợi Phát Nối Tiếp &amp; Hẹn Giờ Ngủ Fade-Out ({queuedTracks.length} bài)
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Phát nối tiếp cả bản thu phòng thu lẫn file âm thanh bạn tự gửi (.MP3, .WAV, .M4A...), có lặp danh sách và nhỏ dần âm lượng khi ngủ.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isUploadingSleepFiles}
                onClick={() => sleepUploadInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 border border-cyan-400/45 text-xs font-semibold text-cyan-100 cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                <FileAudio className="w-3.5 h-3.5 text-cyan-300" />
                + Thêm file âm thanh ngoài
              </button>

              <button
                type="button"
                disabled={queuedTracks.length === 0 || queueLoading}
                onClick={() => void playQueueAtIndex(Math.max(0, queueIndex - 1))}
                className="p-2 rounded-lg bg-[#081C2B] border border-slate-700 text-slate-200 hover:border-cyan-400/50 cursor-pointer disabled:opacity-40"
                title="Bài trước"
              >
                <SkipBack className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                disabled={queuedTracks.length === 0 || queueLoading}
                onClick={toggleQueuePlayPause}
                className="siren-cta-glow inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold text-[#03131A] cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                {queueLoading ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : queueIsPlaying ? (
                  <Pause className="w-3.5 h-3.5 fill-current" />
                ) : (
                  <Play className="w-3.5 h-3.5 fill-current" />
                )}
                {queueIsPlaying ? "Tạm dừng" : "Phát hàng đợi"}
              </button>

              <button
                type="button"
                disabled={queuedTracks.length === 0 || queueLoading}
                onClick={() => void playQueueAtIndex((queueIndex + 1) % Math.max(1, queuedTracks.length))}
                className="p-2 rounded-lg bg-[#081C2B] border border-slate-700 text-slate-200 hover:border-cyan-400/50 cursor-pointer disabled:opacity-40"
                title="Bài tiếp theo"
              >
                <SkipForward className="w-3.5 h-3.5" />
              </button>

              <button
                type="button"
                onClick={() => setQueueLoop((v) => !v)}
                className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                  queueLoop
                    ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-100"
                    : "bg-[#081C2B] border-slate-700 text-slate-400"
                }`}
              >
                <Repeat className="w-3.5 h-3.5" />
                Lặp danh sách
              </button>

              {queuedTracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    stopQueueAudio();
                    setQueueIds([]);
                    setExternalSleepTracks([]);
                    void clearAllSleepUploadTracks();
                    setQueueIndex(0);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-[#1A1219] border border-rose-400/35 text-xs font-semibold text-rose-200 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Xóa hết
                </button>
              )}
            </div>
          </div>

          {sleepUploadNotice && (
            <div className="rounded-lg bg-[#071D29] border border-cyan-500/35 px-3 py-2 text-xs text-cyan-100 flex items-center justify-between gap-2">
              <span>{sleepUploadNotice}</span>
              <button
                type="button"
                onClick={() => setSleepUploadNotice(null)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
                aria-label="Đóng thông báo"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Left: Queue Tracklist */}
            <div className="lg:col-span-7 space-y-2 max-h-[240px] overflow-y-auto pr-1">
              {queuedTracks.length === 0 ? (
                <div className="p-5 rounded-lg bg-[#040D15] border border-dashed border-cyan-500/35 text-xs text-slate-400 text-center space-y-2.5">
                  <p>
                    Bấm <span className="text-cyan-300 font-semibold">+ Hàng đợi</span> ở bản thu bên dưới, hoặc kéo thả / chọn file âm thanh (.MP3, .WAV, .M4A...) từ máy vào đây.
                  </p>
                  <button
                    type="button"
                    disabled={isUploadingSleepFiles}
                    onClick={() => sleepUploadInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-xs font-semibold text-cyan-100 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    Chọn file âm thanh từ máy (nhiều file)
                  </button>
                </div>
              ) : (
                queuedTracks.map((track, idx) => {
                  const isCurrent = idx === queueIndex;
                  return (
                    <div
                      key={track.id}
                      className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border text-xs ${
                        isCurrent
                          ? "bg-emerald-500/15 border-emerald-400/50 text-emerald-100"
                          : "bg-[#040D15] border-slate-800 text-slate-200"
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => void playQueueAtIndex(idx)}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
                      >
                        <span className="font-mono text-[11px] text-cyan-300 tabular-nums shrink-0">
                          #{idx + 1}
                        </span>
                        <span className="font-semibold truncate">{track.fileName}</span>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          · {track.sourceType === "uploaded" ? "File gửi lên" : "Phòng thu"} ·{" "}
                          <span className="font-mono">
                            {track.durationSec > 0 ? formatTimecode(track.durationSec) : "--:--"}
                          </span>
                        </span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => moveQueueItem(idx, -1)}
                          className="p-1 text-slate-400 hover:text-cyan-200 disabled:opacity-30 cursor-pointer"
                          title="Đưa lên"
                        >
                          <ChevronUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === queuedTracks.length - 1}
                          onClick={() => moveQueueItem(idx, 1)}
                          className="p-1 text-slate-400 hover:text-cyan-200 disabled:opacity-30 cursor-pointer"
                          title="Đưa xuống"
                        >
                          <ChevronDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            if (isCurrent && queueIsPlaying) stopQueueAudio();
                            setQueueIds((prev) => prev.filter((id) => id !== track.id));
                            if (track.sourceType === "uploaded") {
                              setExternalSleepTracks((prev) =>
                                prev.filter((t) => t.id !== track.id)
                              );
                              void deleteSleepUploadTrack(track.id);
                            }
                          }}
                          className="p-1 text-slate-400 hover:text-rose-300 cursor-pointer"
                          title="Gỡ khỏi hàng đợi"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Right: Sleep Fade-Out Timer Controls */}
            <div className="lg:col-span-5 rounded-lg bg-[#040D15] border border-cyan-500/20 p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-amber-200 flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5" />
                  Hẹn giờ tự tắt (Fade-out)
                </span>
                {sleepRemainingSec > 0 ? (
                  <span className="font-mono text-xs font-bold text-emerald-300 tabular-nums">
                    Còn {formatSleepCountdown(sleepRemainingSec)}
                  </span>
                ) : (
                  <span className="text-[11px] text-slate-400">Đang tắt</span>
                )}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {[0, 5, 15, 30, 45, 60].map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => activateSleepTimer(mins)}
                    className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold tabular-nums cursor-pointer ${
                      sleepMinutesPreset === mins
                        ? "bg-amber-500/25 border-amber-400 text-amber-100"
                        : "bg-[#081622] border-slate-700 text-slate-300 hover:border-cyan-400/50"
                    }`}
                  >
                    {mins === 0 ? "Tắt hẹn giờ" : `${mins} phút`}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-400 shrink-0">Tùy chỉnh (phút):</span>
                <input
                  type="number"
                  min={1}
                  max={240}
                  value={customSleepMinutes}
                  onChange={(e) => setCustomSleepMinutes(e.target.value)}
                  className="w-16 px-2 py-1 rounded bg-[#071622] border border-slate-700 font-mono text-slate-100 tabular-nums"
                />
                <button
                  type="button"
                  onClick={() => {
                    const mins = Math.max(1, Math.min(240, parseInt(customSleepMinutes, 10) || 20));
                    activateSleepTimer(mins);
                  }}
                  className="px-2.5 py-1 rounded bg-cyan-500/20 border border-cyan-400/40 text-cyan-100 font-semibold cursor-pointer"
                >
                  Đặt
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 text-[11px] pt-1 border-t border-slate-800">
                <span className="text-slate-400">Thời gian nhỏ dần âm:</span>
                <div className="inline-flex rounded bg-[#071622] border border-slate-700 p-0.5">
                  {[15, 30, 60].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setFadeOutWindowSec(sec)}
                      className={`px-2 py-0.5 rounded font-mono text-[10px] cursor-pointer ${
                        fadeOutWindowSec === sec
                          ? "bg-emerald-500/25 text-emerald-200"
                          : "text-slate-400"
                      }`}
                    >
                      {sec}s
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <Volume2 className="w-3.5 h-3.5 text-cyan-300" />
                  Độ lớn đầu ra hiện tại:
                </span>
                <span className="font-mono text-cyan-200 font-semibold">
                  {Math.round(currentFadeGain * 100)}%
                </span>
              </div>

              {activeQueueTrack && (
                <div className="text-[11px] text-slate-300 truncate">
                  Đang nạp: <span className="text-emerald-200 font-semibold">{activeQueueTrack.fileName}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {fallbackNotice && (
        <div className="relative z-10 rounded-xl bg-amber-950/60 border border-amber-400/40 px-3.5 py-2 text-xs text-amber-200">
          {fallbackNotice}
        </div>
      )}

      {filteredRecords.length === 0 ? (
        <div className="relative z-10 py-14 text-center rounded-xl bg-[#05101A]/70 border border-dashed border-cyan-500/25 space-y-2">
          <History className="w-9 h-9 text-cyan-400/50 mx-auto" />
          <p className="text-sm font-semibold text-slate-200">
            {records.length === 0
              ? "Chưa có bản thu nào trong Lịch Sử"
              : "Không tìm thấy bản thu phù hợp với bộ lọc"}
          </p>
          <p className="text-xs text-slate-400">
            Sau khi tạo giọng nói ở tab Kịch Bản, bản thu sẽ tự động được lưu tại đây hoặc khi bạn bấm nút Lưu.
          </p>
        </div>
      ) : (
        <div className="relative z-10 space-y-3">
          {filteredRecords.map((record) => {
            const isPlaying = playingId === record.id;
            const isLoadingPlay = loadingPlayId === record.id;
            const isExporting = exportingId === record.id;
            const quality = rowQualityMap[record.id] || "mp3_320";
            const canEditScript = recentEditableIds.has(record.id);
            const isEditingScript = editingScriptId === record.id;
            const acousticLabel =
              ACOUSTIC_PRESETS.find((a) => a.id === record.acousticPreset)?.name || "Phòng thu chuẩn";

            return (
              <div
                key={record.id}
                className={`rounded-xl border p-4 transition-colors ${
                  isPlaying
                    ? "bg-[#082534]/85 border-emerald-400/55"
                    : "bg-[#071622]/85 border-cyan-500/20 hover:border-cyan-400/40"
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Play Button + Name & Metadata */}
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => handleTogglePlay(record)}
                      disabled={isLoadingPlay}
                      className="siren-play-orb w-11 h-11 rounded-full flex items-center justify-center text-cyan-100 shrink-0 cursor-pointer"
                      title={isPlaying ? "Dừng nghe lại" : "Nghe lại bản thu"}
                    >
                      {isLoadingPlay ? (
                        <Loader2 className="w-4 h-4 animate-spin" />
                      ) : isPlaying ? (
                        <Pause className="w-4 h-4 fill-current" />
                      ) : (
                        <Play className="w-4 h-4 fill-current ml-0.5" />
                      )}
                    </button>

                    <div className="min-w-0 flex-1 space-y-1">
                      {editingId === record.id ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRename(record.id);
                              if (e.key === "Escape") setEditingId(null);
                            }}
                            className="px-2.5 py-1 rounded-md bg-[#040D15] border border-emerald-400/60 text-xs font-mono text-white focus:outline-none w-64"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => commitRename(record.id)}
                            className="p-1.5 rounded-md bg-emerald-500/25 text-emerald-200 hover:bg-emerald-500/35 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="p-1.5 rounded-md bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-sm font-semibold text-slate-100 truncate">
                            {record.fileName}
                          </h3>
                          <button
                            type="button"
                            onClick={() => startEditing(record)}
                            title="Đổi tên tệp"
                            className="p-1 rounded-md text-slate-400 hover:text-cyan-200 hover:bg-cyan-500/15 cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          {record.languages.map((lang) => (
                            <span
                              key={lang}
                              className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/30 text-[10px] font-mono font-semibold text-cyan-200"
                            >
                              {LANGUAGE_META[lang].codeLabel}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="text-xs text-slate-400 line-clamp-1">{record.scriptPreview}</p>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-400 tabular-nums">
                        <span className="text-cyan-200 font-mono">{formatTimecode(record.durationSec)}</span>
                        <span>{formatFileSize(record.byteSize)}</span>
                        <span>{record.globalSpeed.toFixed(2)}x · {record.globalPitch > 0 ? `+${record.globalPitch}` : record.globalPitch} st</span>
                        <span>{acousticLabel}</span>
                        <span>{formatDate(record.createdAt)}</span>
                      </div>
                    </div>
                  </div>

                  {/* Right: Format Selector + Download + SRT + Delete */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <select
                      aria-label="Định dạng tải xuống"
                      value={quality}
                      onChange={(e) =>
                        setRowQualityMap((prev) => ({
                          ...prev,
                          [record.id]: e.target.value as ExportQualityKey,
                        }))
                      }
                      className="px-2.5 py-1.5 rounded-lg bg-[#05101A] border border-cyan-500/30 text-xs text-slate-200 focus:outline-none cursor-pointer"
                    >
                      <option value="mp3_320" className="bg-[#081622]">
                        MP3 · 320 kbps
                      </option>
                      <option value="mp3_192" className="bg-[#081622]">
                        MP3 · 192 kbps
                      </option>
                      <option value="wav_lossless" className="bg-[#081622]">
                        WAV · Lossless
                      </option>
                    </select>

                    <button
                      type="button"
                      disabled={isExporting}
                      onClick={() => handleDownload(record)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-semibold text-emerald-100 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {isExporting ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Download className="w-3.5 h-3.5" />
                      )}
                      Tải về
                    </button>

                    {record.cues && record.cues.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleDownloadSrt(record)}
                        title="Tải phụ đề .SRT"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#091D2C] hover:bg-[#102C42] border border-amber-400/35 text-xs font-semibold text-amber-200 cursor-pointer"
                      >
                        <Subtitles className="w-3.5 h-3.5" />
                        SRT
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => addRecordToQueue(record.id)}
                      title="Thêm vào hàng đợi phát nối tiếp & hẹn giờ ngủ"
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer ${
                        queueIds.includes(record.id)
                          ? "bg-emerald-500/20 border-emerald-400/45 text-emerald-100"
                          : "bg-[#091D2C] hover:bg-[#102C42] border-cyan-500/35 text-cyan-200"
                      }`}
                    >
                      <ListMusic className="w-3.5 h-3.5" />
                      {queueIds.includes(record.id) ? "Đã xếp hàng" : "+ Hàng đợi"}
                    </button>

                    {canEditScript && (
                      <button
                        type="button"
                        onClick={() => toggleScriptEditor(record)}
                        title="Chỉnh sửa hoặc mở lại kịch bản này"
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                          isEditingScript
                            ? "bg-cyan-500/25 border-cyan-300/60 text-cyan-100"
                            : "bg-[#091D2C] hover:bg-[#102C42] border-cyan-400/35 text-cyan-200"
                        }`}
                      >
                        <FileEdit className="w-3.5 h-3.5" />
                        Sửa kịch bản
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (playingId === record.id) {
                          revokeActiveAudio();
                          setPlayingId(null);
                        }
                        if (editingScriptId === record.id) {
                          setEditingScriptId(null);
                        }
                        onDelete(record.id);
                      }}
                      title="Xóa bản thu"
                      className="p-2 rounded-lg text-slate-400 hover:text-rose-300 hover:bg-rose-500/15 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {canEditScript && isEditingScript && (
                  <div className="mt-4 pt-3.5 border-t border-cyan-500/20 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-cyan-200">
                        Chỉnh sửa kịch bản đã lưu
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {draftScript.length.toLocaleString()} ký tự · Lưu trực tiếp hoặc mở vào trình soạn để tạo lại giọng nói
                      </span>
                    </div>

                    <textarea
                      value={draftScript}
                      onChange={(e) => setDraftScript(e.target.value)}
                      rows={6}
                      spellCheck={false}
                      placeholder="Nhập nội dung kịch bản..."
                      className="w-full rounded-xl bg-[#040D15] border border-cyan-500/35 focus:border-emerald-400 p-3 text-xs sm:text-[13px] leading-relaxed text-slate-100 placeholder:text-slate-500 focus:outline-none resize-y font-sans"
                    />

                    <div className="flex flex-wrap items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingScriptId(null)}
                        className="px-3 py-1.5 rounded-lg bg-slate-800/90 hover:bg-slate-700 text-xs font-semibold text-slate-300 cursor-pointer"
                      >
                        Đóng
                      </button>
                      <button
                        type="button"
                        disabled={!draftScript.trim() || savingScriptId === record.id}
                        onClick={() => commitScriptEdit(record.id)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-xs font-semibold text-cyan-100 cursor-pointer disabled:opacity-50"
                      >
                        {savingScriptId === record.id ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Save className="w-3.5 h-3.5" />
                        )}
                        Lưu kịch bản
                      </button>
                      <button
                        type="button"
                        disabled={!draftScript.trim()}
                        onClick={() => handleOpenInMainEditor(record)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/50 text-xs font-semibold text-emerald-100 cursor-pointer disabled:opacity-50"
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                        Mở vào Kịch Bản để tạo lại
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
