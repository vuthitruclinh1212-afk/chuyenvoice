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
} from "lucide-react";
import { HistoryRecordMeta, SubtitleCue } from "../types/studio";
import { formatTimecode } from "../utils/audioEngine";
import { loadHistoryAudioBlob } from "../utils/historyStorage";
import { computeScaledCues } from "../utils/subtitleExporter";
import { BronzeFiligreeCorners } from "./SirenChrome";

interface DictationTrainerTabProps {
  masterAudioUrl: string | null;
  masterDurationSec: number;
  baseCues: SubtitleCue[];
  baseDurationSec: number;
  historyRecords: HistoryRecordMeta[];
}

export const DictationTrainerTab: React.FC<DictationTrainerTabProps> = ({
  masterAudioUrl,
  masterDurationSec,
  baseCues,
  baseDurationSec,
  historyRecords,
}) => {
  const [sourceId, setSourceId] = useState<string>("current_master");
  const [audioUrl, setAudioUrl] = useState<string | null>(masterAudioUrl);
  const [durationSec, setDurationSec] = useState<number>(masterDurationSec);
  const [cues, setCues] = useState<SubtitleCue[]>(() =>
    computeScaledCues(baseCues, baseDurationSec, masterDurationSec)
  );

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

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (ownedBlobUrlRef.current) {
        URL.revokeObjectURL(ownedBlobUrlRef.current);
        ownedBlobUrlRef.current = null;
      }
      if (sourceId === "current_master") {
        setAudioUrl(masterAudioUrl);
        setDurationSec(masterDurationSec);
        setCues(computeScaledCues(baseCues, baseDurationSec, masterDurationSec));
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
    load();
    return () => {
      cancelled = true;
    };
  }, [sourceId, masterAudioUrl, masterDurationSec, baseCues, baseDurationSec, historyRecords]);

  useEffect(() => {
    return () => {
      if (ownedBlobUrlRef.current) URL.revokeObjectURL(ownedBlobUrlRef.current);
    };
  }, []);

  useEffect(() => {
    if (audioRef.current) {
      audioRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  const activeCue = useMemo(() => cues[selectedCueIdx] || null, [cues, selectedCueIdx]);

  const jumpToCue = (idx: number, autoPlay = true) => {
    const target = cues[idx];
    setSelectedCueIdx(idx);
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

  return (
    <section className="relative siren-bronze-panel rounded-2xl p-5 sm:p-6 space-y-5">
      <BronzeFiligreeCorners />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C89246]/30">
        <div>
          <h2 className="font-crest text-base sm:text-lg font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase flex items-center gap-2">
            <Headphones className="w-5 h-5 text-cyan-300" />
            Phòng Luyện Nghe Chép Chính Tả
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Lùi nhanh 3–5 giây, lặp lại chính xác từng câu chọn sẵn và ẩn/hiện văn bản gốc để luyện nghe chép (0 Token).
          </p>
        </div>

        <select
          value={sourceId}
          onChange={(e) => setSourceId(e.target.value)}
          className="px-3 py-1.5 rounded-lg bg-[#05101A] border border-cyan-500/35 text-xs text-slate-100 max-w-xs"
        >
          <option value="current_master" className="bg-[#081622]">
            Bản thu Master hiện tại ({masterDurationSec > 0 ? formatTimecode(masterDurationSec) : "Trống"})
          </option>
          {historyRecords.map((r) => (
            <option key={r.id} value={r.id} className="bg-[#081622]">
              {r.fileName} ({formatTimecode(r.durationSec)})
            </option>
          ))}
        </select>
      </div>

      {!audioUrl ? (
        <div className="relative z-10 py-14 text-center rounded-xl bg-[#05101A]/70 border border-dashed border-cyan-500/30 text-xs text-slate-400">
          Chưa có bản thu nào để luyện nghe. Hãy tạo giọng nói ở tab Kịch Bản hoặc chọn một bản thu trong Lịch Sử.
        </div>
      ) : (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Left: Player + Rewind 3s/5s + Dictation Pad */}
          <div className="lg:col-span-7 space-y-4">
            <audio
              ref={audioRef}
              src={audioUrl}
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
                        if (loopSentence && activeCue && (el.currentTime < activeCue.startSec || el.currentTime > activeCue.endSec)) {
                          el.currentTime = activeCue.startSec;
                        }
                        el.play().catch(() => {});
                      } else {
                        el.pause();
                      }
                    }}
                    className="siren-play-orb w-11 h-11 rounded-full flex items-center justify-center text-cyan-100 cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
                  </button>

                  <span className="font-mono text-xs text-cyan-200 tabular-nums">
                    {formatTimecode(currentTime)} / {formatTimecode(durationSec)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={playbackRate}
                    onChange={(e) => setPlaybackRate(parseFloat(e.target.value))}
                    className="px-2 py-1 rounded-lg bg-[#040D15] border border-slate-700 text-xs font-mono text-slate-200"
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
                <div className="p-3 rounded-lg bg-[#040D15] border border-slate-800 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 tabular-nums">
                    <span className="font-semibold text-cyan-300">
                      Câu #{selectedCueIdx + 1} · {activeCue.speakerName}
                    </span>
                    <span>
                      {formatTimecode(activeCue.startSec)} → {formatTimecode(activeCue.endSec)}
                    </span>
                  </div>
                  <p className={`text-sm leading-relaxed transition-all ${hideScript ? "blur-sm select-none text-slate-500" : "text-slate-100"}`}>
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

          {/* Right: Selectable Cue Segments List */}
          <div className="lg:col-span-5 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-amber-200">
              Chọn Câu Để Lặp ({cues.length} câu)
            </h3>
            <div className="space-y-2 max-h-[360px] overflow-y-auto pr-1">
              {cues.length === 0 ? (
                <div className="p-4 text-xs text-slate-400 text-center">
                  Bản thu này chưa có danh sách phân đoạn câu thoại.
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
                      <div className={`text-xs mt-1 ${hideScript && !active ? "blur-sm select-none text-slate-500" : hideScript ? "blur-sm select-none text-slate-400" : "text-slate-200"}`}>
                        {cue.text}
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
