import React, { useEffect, useState } from "react";
import {
  Play,
  Plus,
  Scissors,
  Merge,
  Trash2,
  ArrowUpDown,
  Undo2,
  Crosshair,
  FileCode2,
  ListChecks,
  Check,
  AlertCircle,
} from "lucide-react";
import type { SubtitleCue } from "../types/studio";
import {
  formatEditableTimestamp,
  generateRawSrtFromCues,
  mergeCueWithNext,
  parseCueTimeInput,
  parseSrtToCues,
  shiftCuesOffset,
  sortAndReindexCues,
  splitCueAtTime,
} from "../utils/subtitleExporter";

interface TimestampFieldProps {
  label: string;
  valueSec: number;
  playbackTimeSec: number;
  onCommit: (sec: number) => void;
  onStampPlayback: () => void;
}

const TimestampField: React.FC<TimestampFieldProps> = ({
  label,
  valueSec,
  playbackTimeSec,
  onCommit,
  onStampPlayback,
}) => {
  const [draft, setDraft] = useState<string>(() => formatEditableTimestamp(valueSec));
  const [isFocused, setIsFocused] = useState(false);

  useEffect(() => {
    if (!isFocused) {
      setDraft(formatEditableTimestamp(valueSec));
    }
  }, [valueSec, isFocused]);

  const commitDraft = () => {
    const parsed = parseCueTimeInput(draft);
    if (parsed !== null) {
      onCommit(parsed);
      setDraft(formatEditableTimestamp(parsed));
    } else {
      setDraft(formatEditableTimestamp(valueSec));
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-1">
      <span className="text-[10px] font-semibold text-slate-400 w-7 shrink-0">{label}</span>
      <input
        type="text"
        value={draft}
        onFocus={() => setIsFocused(true)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setIsFocused(false);
          commitDraft();
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.currentTarget as HTMLInputElement).blur();
          } else if (e.key === "Escape") {
            setDraft(formatEditableTimestamp(valueSec));
            setIsFocused(false);
            (e.currentTarget as HTMLInputElement).blur();
          }
        }}
        title="Nhập dạng 00:14.250 hoặc số giây (vd: 14.25)"
        className="w-[88px] px-1.5 py-1 rounded bg-[#030A11] border border-cyan-500/30 focus:border-emerald-400 text-[11px] font-mono text-cyan-200 tabular-nums focus:outline-none"
      />
      <button
        type="button"
        onClick={() => onCommit(Math.max(0, Math.round((valueSec - 0.2) * 1000) / 1000))}
        title="Lùi 0.2 giây"
        className="px-1.5 py-1 rounded bg-[#071826] hover:bg-[#0D2A42] border border-slate-700 text-[10px] font-mono text-slate-300 tabular-nums cursor-pointer"
      >
        -0.2
      </button>
      <button
        type="button"
        onClick={() => onCommit(Math.round((valueSec + 0.2) * 1000) / 1000)}
        title="Tăng 0.2 giây"
        className="px-1.5 py-1 rounded bg-[#071826] hover:bg-[#0D2A42] border border-slate-700 text-[10px] font-mono text-slate-300 tabular-nums cursor-pointer"
      >
        +0.2
      </button>
      <button
        type="button"
        onClick={onStampPlayback}
        title={`Gán đúng mốc đang phát (${formatEditableTimestamp(playbackTimeSec)})`}
        className="inline-flex items-center gap-1 px-1.5 py-1 rounded bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/40 text-[10px] font-semibold text-emerald-200 cursor-pointer whitespace-nowrap"
      >
        <Crosshair className="w-3 h-3" />
        Mốc phát
      </button>
    </div>
  );
};

interface SrtSyncEditorProps {
  cues: SubtitleCue[];
  playbackTimeSec: number;
  selectedIndex?: number;
  onSelectIndex?: (idx: number) => void;
  onSeekAudio: (timeSec: number) => void;
  onChangeCues: (nextCues: SubtitleCue[]) => void;
  compact?: boolean;
  maxListHeightClass?: string;
}

export const SrtSyncEditor: React.FC<SrtSyncEditorProps> = ({
  cues,
  playbackTimeSec,
  selectedIndex = 0,
  onSelectIndex,
  onSeekAudio,
  onChangeCues,
  compact = false,
  maxListHeightClass = "max-h-[420px]",
}) => {
  const [undoStack, setUndoStack] = useState<SubtitleCue[][]>([]);
  const [shiftScope, setShiftScope] = useState<"all" | "from_selected">("all");
  const [customShiftStr, setCustomShiftStr] = useState<string>("0.5");
  const [rawMode, setRawMode] = useState<boolean>(false);
  const [rawDraft, setRawDraft] = useState<string>("");
  const [rawError, setRawError] = useState<string | null>(null);
  const [syncBadge, setSyncBadge] = useState<string | null>(null);

  const commitWithHistory = (nextCues: SubtitleCue[], badgeText?: string) => {
    setUndoStack((prev) => [...prev.slice(-19), cues]);
    onChangeCues(nextCues);
    if (badgeText) {
      setSyncBadge(badgeText);
      setTimeout(() => setSyncBadge(null), 1800);
    }
  };

  const handleUndo = () => {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1];
    setUndoStack((s) => s.slice(0, -1));
    onChangeCues(prev);
    setSyncBadge("Đã hoàn tác 1 bước");
    setTimeout(() => setSyncBadge(null), 1500);
  };

  const handleShift = (deltaSec: number) => {
    if (!Number.isFinite(deltaSec) || deltaSec === 0 || cues.length === 0) return;
    const fromIdx = shiftScope === "from_selected" ? Math.max(0, Math.min(cues.length - 1, selectedIndex)) : 0;
    const next = shiftCuesOffset(cues, deltaSec, fromIdx);
    commitWithHistory(
      next,
      `Đã dịch ${deltaSec > 0 ? `+${deltaSec}` : deltaSec}s (${
        shiftScope === "all" ? "tất cả" : `từ câu #${fromIdx + 1}`
      })`
    );
  };

  const handleAddCueAtPlayhead = () => {
    const start = Math.max(0, Math.round(playbackTimeSec * 1000) / 1000);
    const end = Math.round((start + 3.0) * 1000) / 1000;
    const newCue: SubtitleCue = {
      index: cues.length + 1,
      speakerName: cues[selectedIndex]?.speakerName || "Người dẫn chuyện",
      characterKey: cues[selectedIndex]?.characterKey || "narrator",
      gender: cues[selectedIndex]?.gender || "male",
      text: "Nhập lời thoại mới tại đây...",
      startSec: start,
      endSec: end,
    };
    const sorted = sortAndReindexCues([...cues, newCue]);
    const insertedIdx = sorted.findIndex((c) => c.startSec === start && c.text === newCue.text);
    if (insertedIdx >= 0 && onSelectIndex) {
      onSelectIndex(insertedIdx);
    }
    commitWithHistory(sorted, `Đã thêm câu mới tại ${formatEditableTimestamp(start)}`);
  };

  const handleUpdateCueField = (
    idx: number,
    patch: Partial<Pick<SubtitleCue, "startSec" | "endSec" | "text" | "speakerName">>
  ) => {
    const next = cues.map((cue, i) => {
      if (i !== idx) return cue;
      let startSec = patch.startSec !== undefined ? Math.max(0, patch.startSec) : cue.startSec;
      let endSec = patch.endSec !== undefined ? Math.max(0.2, patch.endSec) : cue.endSec;
      if (patch.startSec !== undefined && endSec < startSec + 0.2) {
        endSec = Math.round((startSec + 0.4) * 1000) / 1000;
      }
      if (patch.endSec !== undefined && endSec < startSec + 0.2) {
        startSec = Math.max(0, Math.round((endSec - 0.2) * 1000) / 1000);
      }
      return {
        ...cue,
        ...patch,
        startSec: Math.round(startSec * 1000) / 1000,
        endSec: Math.round(endSec * 1000) / 1000,
      };
    });
    commitWithHistory(next);
  };

  const openRawMode = () => {
    setRawError(null);
    setRawDraft(generateRawSrtFromCues(cues, true));
    setRawMode(true);
  };

  const applyRawSrt = () => {
    setRawError(null);
    const parsed = parseSrtToCues(rawDraft);
    if (parsed.length === 0) {
      setRawError("Không đọc được câu thoại hợp lệ từ mã .SRT này. Hãy giữ đúng định dạng 00:00:01,000 --> 00:00:04,000.");
      return;
    }
    commitWithHistory(sortAndReindexCues(parsed), `Đã đồng bộ ${parsed.length} câu từ mã .SRT`);
    setRawMode(false);
  };

  return (
    <div className="space-y-3">
      {/* Top Bulk Timing & Mode Toolbar */}
      <div className="rounded-xl bg-[#05121D] border border-cyan-500/25 p-2.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-[11px] font-semibold text-amber-200 mr-1">Dịch mốc:</span>
            <select
              aria-label="Phạm vi dịch mốc thời gian"
              value={shiftScope}
              onChange={(e) => setShiftScope(e.target.value as "all" | "from_selected")}
              className="px-2 py-1 rounded bg-[#030A11] border border-slate-700 text-[11px] text-slate-200 cursor-pointer"
            >
              <option value="all">Tất cả câu</option>
              <option value="from_selected">Từ câu #{selectedIndex + 1} trở đi</option>
            </select>

            {[-1, -0.5, -0.2, 0.2, 0.5, 1].map((delta) => (
              <button
                key={delta}
                type="button"
                disabled={cues.length === 0}
                onClick={() => handleShift(delta)}
                className="px-2 py-1 rounded bg-[#082032] hover:bg-[#0E324D] border border-cyan-500/30 text-[11px] font-mono text-cyan-200 tabular-nums cursor-pointer disabled:opacity-40"
              >
                {delta > 0 ? `+${delta}s` : `${delta}s`}
              </button>
            ))}

            <div className="inline-flex items-center gap-1 ml-0.5">
              <input
                type="number"
                step="0.1"
                value={customShiftStr}
                onChange={(e) => setCustomShiftStr(e.target.value)}
                aria-label="Số giây dịch tùy chỉnh"
                className="w-14 px-1.5 py-1 rounded bg-[#030A11] border border-slate-700 text-[11px] font-mono text-slate-100 tabular-nums"
              />
              <button
                type="button"
                disabled={cues.length === 0}
                onClick={() => {
                  const val = parseFloat(customShiftStr);
                  if (Number.isFinite(val) && val !== 0) handleShift(val);
                }}
                className="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-[11px] font-semibold text-emerald-100 cursor-pointer disabled:opacity-40 whitespace-nowrap"
              >
                Dịch
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleAddCueAtPlayhead}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-[11px] font-semibold text-emerald-100 cursor-pointer whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm câu tại mốc phát
            </button>

            <button
              type="button"
              disabled={cues.length < 2}
              onClick={() => commitWithHistory(sortAndReindexCues(cues), "Đã sắp xếp theo thời gian")}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#071826] hover:bg-[#0D2A42] border border-slate-700 text-[11px] text-slate-200 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <ArrowUpDown className="w-3 h-3" />
              Xếp giờ
            </button>

            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#071826] hover:bg-[#0D2A42] border border-slate-700 text-[11px] text-slate-200 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Undo2 className="w-3 h-3" />
              Hoàn tác
            </button>

            <button
              type="button"
              onClick={() => (rawMode ? setRawMode(false) : openRawMode())}
              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-semibold cursor-pointer whitespace-nowrap ${
                rawMode
                  ? "bg-amber-500/20 border-amber-400/50 text-amber-100"
                  : "bg-[#071826] hover:bg-[#0D2A42] border-cyan-500/30 text-cyan-200"
              }`}
            >
              {rawMode ? <ListChecks className="w-3.5 h-3.5" /> : <FileCode2 className="w-3.5 h-3.5" />}
              {rawMode ? "Sửa từng câu" : "Mã .SRT thô"}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 tabular-nums">
          <span>
            Mốc phát hiện tại:{" "}
            <strong className="font-mono text-emerald-300">
              {formatEditableTimestamp(playbackTimeSec)}
            </strong>{" "}
            — Bấm <span className="text-emerald-300 font-semibold">Mốc phát</span> ở từng câu để khớp thẳng theo tiếng đang nghe.
          </span>
          {syncBadge && (
            <span className="inline-flex items-center gap-1 text-emerald-300 font-semibold">
              <Check className="w-3.5 h-3.5" />
              {syncBadge}
            </span>
          )}
        </div>
      </div>

      {rawMode ? (
        <div className="space-y-2.5">
          {rawError && (
            <div className="rounded-lg bg-rose-950/60 border border-rose-400/45 px-3 py-2 flex items-start gap-2 text-xs text-rose-100">
              <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <span>{rawError}</span>
            </div>
          )}
          <textarea
            rows={compact ? 11 : 14}
            value={rawDraft}
            onChange={(e) => setRawDraft(e.target.value)}
            spellCheck={false}
            placeholder={"1\n00:00:00,000 --> 00:00:03,200\nNội dung câu thoại..."}
            className="w-full rounded-xl bg-[#030A11] border border-cyan-500/35 p-3 font-mono text-xs text-slate-100 leading-relaxed focus:outline-none focus:border-emerald-400"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setRawMode(false)}
              className="px-3 py-1.5 rounded-lg bg-[#071826] border border-slate-700 text-xs text-slate-300 cursor-pointer"
            >
              Hủy
            </button>
            <button
              type="button"
              onClick={applyRawSrt}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/55 text-xs font-semibold text-emerald-100 cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              Áp dụng mã .SRT &amp; Đồng bộ
            </button>
          </div>
        </div>
      ) : cues.length === 0 ? (
        <div className="py-10 text-center text-xs text-slate-400 rounded-xl bg-[#05101A]/70 border border-dashed border-cyan-500/25 space-y-2">
          <p>Chưa có câu phụ đề nào. Bấm "Thêm câu tại mốc phát" hoặc chuyển sang "Mã .SRT thô" để dán nội dung.</p>
        </div>
      ) : (
        <div className={`space-y-2 ${maxListHeightClass} overflow-y-auto pr-1`}>
          {cues.map((cue, idx) => {
            const isPlayingHere =
              playbackTimeSec > 0 &&
              playbackTimeSec >= cue.startSec &&
              playbackTimeSec <= cue.endSec + 0.15;
            const isSelected = idx === selectedIndex;

            return (
              <div
                key={`${cue.index}-${idx}`}
                onClick={() => onSelectIndex?.(idx)}
                className={`rounded-xl border p-2.5 space-y-2 transition-colors ${
                  isPlayingHere
                    ? "bg-emerald-950/55 border-emerald-400/65"
                    : isSelected
                    ? "bg-[#081F30]/90 border-cyan-400/50"
                    : "bg-[#05111C]/90 border-slate-800 hover:border-cyan-500/35"
                }`}
              >
                {/* Row 1: Index + Play Seek + Speaker + Structural actions */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectIndex?.(idx);
                        onSeekAudio(cue.startSec);
                      }}
                      title={`Nghe từ câu #${idx + 1} (${formatEditableTimestamp(cue.startSec)})`}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/45 text-[11px] font-semibold text-cyan-100 cursor-pointer tabular-nums shrink-0"
                    >
                      <Play className="w-3 h-3 fill-current" />
                      #{idx + 1}
                    </button>

                    <input
                      type="text"
                      value={cue.speakerName}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => handleUpdateCueField(idx, { speakerName: e.target.value })}
                      aria-label={`Tên người nói câu ${idx + 1}`}
                      className="w-32 sm:w-36 px-2 py-1 rounded bg-[#030A11] border border-slate-700/80 focus:border-amber-400 text-[11px] font-semibold text-amber-200 focus:outline-none truncate"
                    />
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const splitPoint =
                          playbackTimeSec > cue.startSec + 0.15 &&
                          playbackTimeSec < cue.endSec - 0.15
                            ? playbackTimeSec
                            : undefined;
                        commitWithHistory(
                          splitCueAtTime(cues, idx, splitPoint),
                          `Đã tách đôi câu #${idx + 1}`
                        );
                      }}
                      title="Tách câu thành 2 đoạn (ưu tiên tại mốc phát nếu nằm giữa câu)"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#071826] hover:bg-[#0D2A42] border border-slate-700 text-[10px] text-slate-200 cursor-pointer"
                    >
                      <Scissors className="w-3 h-3 text-cyan-300" />
                      {!compact && <span>Tách</span>}
                    </button>

                    <button
                      type="button"
                      disabled={idx >= cues.length - 1}
                      onClick={(e) => {
                        e.stopPropagation();
                        commitWithHistory(
                          mergeCueWithNext(cues, idx),
                          `Đã gộp câu #${idx + 1} và #${idx + 2}`
                        );
                      }}
                      title="Gộp với câu kế tiếp bên dưới"
                      className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#071826] hover:bg-[#0D2A42] border border-slate-700 text-[10px] text-slate-200 cursor-pointer disabled:opacity-35"
                    >
                      <Merge className="w-3 h-3 text-emerald-300" />
                      {!compact && <span>Gộp</span>}
                    </button>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        const next = cues
                          .filter((_, i) => i !== idx)
                          .map((c, i2) => ({ ...c, index: i2 + 1 }));
                        commitWithHistory(next, `Đã xóa câu #${idx + 1}`);
                      }}
                      title="Xóa câu này"
                      className="inline-flex items-center justify-center p-1 rounded bg-[#071826] hover:bg-rose-950/70 border border-slate-700 hover:border-rose-400/50 text-slate-300 hover:text-rose-200 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                </div>

                {/* Row 2: Start & End timestamps */}
                <div
                  className="flex flex-wrap items-center gap-x-4 gap-y-1.5"
                  onClick={(e) => e.stopPropagation()}
                >
                  <TimestampField
                    label="Đầu"
                    valueSec={cue.startSec}
                    playbackTimeSec={playbackTimeSec}
                    onCommit={(sec) => handleUpdateCueField(idx, { startSec: sec })}
                    onStampPlayback={() => {
                      const stamped = Math.max(0, Math.round(playbackTimeSec * 1000) / 1000);
                      handleUpdateCueField(idx, { startSec: stamped });
                    }}
                  />
                  <TimestampField
                    label="Cuối"
                    valueSec={cue.endSec}
                    playbackTimeSec={playbackTimeSec}
                    onCommit={(sec) => handleUpdateCueField(idx, { endSec: sec })}
                    onStampPlayback={() => {
                      const stamped = Math.max(0.2, Math.round(playbackTimeSec * 1000) / 1000);
                      handleUpdateCueField(idx, { endSec: stamped });
                    }}
                  />
                </div>

                {/* Row 3: Editable Subtitle Text */}
                <textarea
                  rows={compact ? 2 : 2}
                  value={cue.text}
                  onClick={(e) => e.stopPropagation()}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChangeCues(
                      cues.map((c, i) => (i === idx ? { ...c, text: val } : c))
                    );
                  }}
                  aria-label={`Nội dung phụ đề câu ${idx + 1}`}
                  className="w-full rounded-lg bg-[#030A11] border border-slate-700/80 focus:border-cyan-400 px-2.5 py-1.5 text-xs text-slate-100 leading-relaxed focus:outline-none resize-y"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
