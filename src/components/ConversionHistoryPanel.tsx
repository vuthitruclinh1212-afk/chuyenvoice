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
} from "lucide-react";
import {
  ACOUSTIC_PRESETS,
  ExportQualityKey,
  HistoryRecordMeta,
  LANGUAGE_META,
  LanguageCode,
} from "../types/studio";
import {
  convertWavBufferToExportAsync,
  formatFileSize,
  formatTimecode,
  triggerBlobDownload,
} from "../utils/audioEngine";
import { loadHistoryAudioBlob } from "../utils/historyStorage";
import { generateSrtContent } from "../utils/subtitleExporter";
import { BronzeFiligreeCorners } from "./SirenChrome";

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

  useEffect(() => {
    return () => revokeActiveAudio();
  }, []);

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

        {/* Search + Language Filter */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tên tệp hoặc câu thoại..."
              className="pl-8 pr-3 py-1.5 rounded-lg bg-[#05101A] border border-cyan-500/30 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400 w-56"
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
        </div>
      </div>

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
