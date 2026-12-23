import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Layers,
  Repeat,
  Play,
  Pause,
  Download,
  Plus,
  Trash2,
  Scissors,
  Upload,
  Loader2,
  Wand2,
} from "lucide-react";
import {
  AmbientBgmId,
  BuiltinSfxCategory,
  BuiltinSfxId,
  HistoryRecordMeta,
  MultiTrackClip,
  SynthesizedChunk,
} from "../types/studio";
import {
  AMBIENT_BGM_LIBRARY,
  BUILTIN_SFX_LIBRARY,
  decodeUploadedAudioToMonoFloat,
  generateBuiltinAmbientLoop,
  getBuiltinSfxWavBuffer,
  SFX_CATEGORY_LABELS,
} from "../utils/ambientSfxEngine";
import {
  buildPassiveLoopWavBlob,
  decodeWavBufferToPcm,
  encodePcmToWavBuffer,
  renderMultiTrackMixdown,
} from "../utils/audioDspCore";
import {
  applyBackgroundMixToWav,
  convertWavBufferToExportAsync,
  formatFileSize,
  formatTimecode,
  triggerBlobDownload,
} from "../utils/audioEngine";
import { loadHistoryAudioBlob } from "../utils/historyStorage";
import { BronzeFiligreeCorners } from "./SirenChrome";

interface MultiTrackTimelineTabProps {
  initialSection?: "multitrack" | "passive_loop";
  rawChunks: SynthesizedChunk[];
  masterWavBuffer: ArrayBuffer | null;
  masterDurationSec: number;
  fileName: string;
  historyRecords: HistoryRecordMeta[];
}

export const MultiTrackTimelineTab: React.FC<MultiTrackTimelineTabProps> = ({
  initialSection = "multitrack",
  rawChunks,
  masterWavBuffer,
  masterDurationSec,
  fileName,
  historyRecords,
}) => {
  const [section, setSection] = useState<"multitrack" | "passive_loop">(initialSection);
  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // --- #7 MULTI-TRACK TIMELINE STATE ---
  const [clips, setClips] = useState<MultiTrackClip[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string | null>(null);
  const [pxPerSec, setPxPerSec] = useState<number>(48);
  const [autoDuckBgm, setAutoDuckBgm] = useState<boolean>(true);
  const [mixUrl, setMixUrl] = useState<string | null>(null);
  const [mixDurationSec, setMixDurationSec] = useState<number>(0);
  const [isRenderingMix, setIsRenderingMix] = useState<boolean>(false);
  const [isPlayingMix, setIsPlayingMix] = useState<boolean>(false);
  const mixAudioRef = useRef<HTMLAudioElement | null>(null);
  const customClipInputRef = useRef<HTMLInputElement | null>(null);
  const draggingRef = useRef<{
    clipId: string;
    startClientX: number;
    originStartSec: number;
  } | null>(null);

  // --- #3 PASSIVE LISTENING LOOP STATE ---
  const [loopSourceId, setLoopSourceId] = useState<string>("current_master");
  const [loopCustomWavBuffer, setLoopCustomWavBuffer] = useState<ArrayBuffer | null>(null);
  const [loopCustomFileName, setLoopCustomFileName] = useState<string | null>(null);
  const [loopCustomDurationSec, setLoopCustomDurationSec] = useState<number>(0);
  const loopCustomInputRef = useRef<HTMLInputElement | null>(null);
  const [loopTargetMinutes, setLoopTargetMinutes] = useState<15 | 30 | 60>(15);
  const [loopGapSec, setLoopGapSec] = useState<number>(2.5);
  const [loopBgmId, setLoopBgmId] = useState<AmbientBgmId>("none");
  const [loopBgmVolume, setLoopBgmVolume] = useState<number>(0.22);
  const [isBuildingLoop, setIsBuildingLoop] = useState<boolean>(false);
  const [loopResult, setLoopResult] = useState<{
    wavBlob: Blob;
    url: string;
    actualDurationSec: number;
    repeatCount: number;
  } | null>(null);
  const [loopError, setLoopError] = useState<string | null>(null);

  // Auto-import current synthesized chunks when clips list is empty
  const handleImportCurrentChunks = () => {
    const built: MultiTrackClip[] = [];
    let cursor = 0;
    for (const chunk of rawChunks) {
      if (chunk.kind === "silence") {
        cursor += chunk.durationSec;
        continue;
      }
      if (!chunk.wavBuffer) continue;
      const decoded = decodeWavBufferToPcm(chunk.wavBuffer);
      const rawDur = decoded.durationSec || chunk.durationSec;
      const label =
        chunk.kind === "sfx"
          ? BUILTIN_SFX_LIBRARY.find((s) => s.id === chunk.sfxId)?.label || "Hiệu ứng SFX"
          : chunk.cues[0]?.speakerName
          ? `${chunk.cues[0].speakerName}: ${chunk.cues[0].text.slice(0, 28)}`
          : "Đoạn thoại";

      built.push({
        id: `clip-${Date.now()}-${built.length}`,
        lane: chunk.kind === "sfx" ? "sfx" : "dialogue",
        label,
        speakerName: chunk.cues[0]?.speakerName,
        startSec: Math.round(cursor * 100) / 100,
        trimStartSec: 0,
        trimEndSec: 0,
        rawDurationSec: rawDur,
        crossfadeSec: 0.03,
        gain: 1.0,
        wavBuffer: chunk.wavBuffer.slice(0),
      });
      cursor += rawDur;
    }

    if (built.length === 0 && masterWavBuffer) {
      const decoded = decodeWavBufferToPcm(masterWavBuffer);
      built.push({
        id: `clip-master-${Date.now()}`,
        lane: "dialogue",
        label: fileName || "Bản thu Master",
        startSec: 0,
        trimStartSec: 0,
        trimEndSec: 0,
        rawDurationSec: decoded.durationSec || masterDurationSec,
        crossfadeSec: 0.03,
        gain: 1.0,
        wavBuffer: masterWavBuffer.slice(0),
      });
    }

    setClips(built);
    setSelectedClipId(built[0]?.id || null);
  };

  useEffect(() => {
    if (clips.length === 0 && (rawChunks.length > 0 || masterWavBuffer)) {
      handleImportCurrentChunks();
    }
  }, [rawChunks.length, masterWavBuffer]);

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const d = draggingRef.current;
      if (!d) return;
      const dx = e.clientX - d.startClientX;
      const nextStart = Math.max(0, Math.round((d.originStartSec + dx / pxPerSec) * 20) / 20);
      setClips((prev) =>
        prev.map((c) => (c.id === d.clipId ? { ...c, startSec: nextStart } : c))
      );
    };
    const onUp = () => {
      draggingRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  }, [pxPerSec]);

  useEffect(() => {
    return () => {
      if (mixUrl) URL.revokeObjectURL(mixUrl);
      if (loopResult?.url) URL.revokeObjectURL(loopResult.url);
    };
  }, []);

  const totalTimelineSec = useMemo(() => {
    let maxEnd = 15;
    for (const c of clips) {
      const usable = Math.max(0.2, c.rawDurationSec - c.trimStartSec - c.trimEndSec);
      maxEnd = Math.max(maxEnd, c.startSec + usable + 2);
    }
    return Math.ceil(maxEnd);
  }, [clips]);

  const selectedClip = useMemo(
    () => clips.find((c) => c.id === selectedClipId) || null,
    [clips, selectedClipId]
  );

  const handleAddBuiltinSfxClip = (sfxId: BuiltinSfxId) => {
    const meta = BUILTIN_SFX_LIBRARY.find((s) => s.id === sfxId)!;
    const wav = getBuiltinSfxWavBuffer(sfxId, 24000);
    const clip: MultiTrackClip = {
      id: `clip-sfx-${Date.now()}`,
      lane: "sfx",
      label: `[${meta.label}]`,
      startSec: 0,
      trimStartSec: 0,
      trimEndSec: 0,
      rawDurationSec: meta.durationSec,
      crossfadeSec: 0.02,
      gain: 0.9,
      wavBuffer: wav,
    };
    setClips((prev) => [...prev, clip]);
    setSelectedClipId(clip.id);
  };

  const handleAddBuiltinBgmClip = (bgmId: Exclude<AmbientBgmId, "none" | "custom">) => {
    const floatBuf = generateBuiltinAmbientLoop(bgmId, 24000);
    const int16 = new Int16Array(floatBuf.length);
    for (let i = 0; i < floatBuf.length; i++) {
      const v = Math.max(-1, Math.min(1, floatBuf[i]));
      int16[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
    }
    const wav = encodePcmToWavBuffer(int16, 24000);
    const label = AMBIENT_BGM_LIBRARY.find((b) => b.id === bgmId)?.label || bgmId;
    const clip: MultiTrackClip = {
      id: `clip-bgm-${Date.now()}`,
      lane: "bgm",
      label,
      startSec: 0,
      trimStartSec: 0,
      trimEndSec: 0,
      rawDurationSec: int16.length / 24000,
      crossfadeSec: 0.4,
      gain: 0.35,
      wavBuffer: wav,
    };
    setClips((prev) => [...prev, clip]);
    setSelectedClipId(clip.id);
  };

  const handleUploadTrackAudio = async (file: File) => {
    try {
      const decoded = await decodeUploadedAudioToMonoFloat(file, 24000);
      const int16 = new Int16Array(decoded.samples.length);
      for (let i = 0; i < decoded.samples.length; i++) {
        const v = Math.max(-1, Math.min(1, decoded.samples[i]));
        int16[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
      }
      const wav = encodePcmToWavBuffer(int16, 24000);
      const clip: MultiTrackClip = {
        id: `clip-up-${Date.now()}`,
        lane: "bgm",
        label: file.name.slice(0, 26),
        startSec: 0,
        trimStartSec: 0,
        trimEndSec: 0,
        rawDurationSec: decoded.durationSec,
        crossfadeSec: 0.2,
        gain: 0.4,
        wavBuffer: wav,
      };
      setClips((prev) => [...prev, clip]);
      setSelectedClipId(clip.id);
    } catch {
      // ignore invalid audio
    }
  };

  const handleRenderMultiTrack = async (downloadFormat?: "wav" | "mp3") => {
    if (clips.length === 0) return;
    setIsRenderingMix(true);
    try {
      const out = renderMultiTrackMixdown(
        clips.map((c) => ({
          lane: c.lane,
          startSec: c.startSec,
          trimStartSec: c.trimStartSec,
          trimEndSec: c.trimEndSec,
          crossfadeSec: c.crossfadeSec,
          gain: c.gain,
          wavBuffer: c.wavBuffer,
        })),
        24000,
        autoDuckBgm
      );
      if (mixUrl) URL.revokeObjectURL(mixUrl);
      const blob = new Blob([out.wavBuffer], { type: "audio/wav" });
      const nextUrl = URL.createObjectURL(blob);
      setMixUrl(nextUrl);
      setMixDurationSec(out.durationSec);

      if (downloadFormat === "wav") {
        triggerBlobDownload(blob, `${fileName || "voxstage"}-multitrack`, "wav");
      } else if (downloadFormat === "mp3") {
        const mp3Res = await convertWavBufferToExportAsync(out.wavBuffer, "mp3", 320);
        triggerBlobDownload(mp3Res.blob, `${fileName || "voxstage"}-multitrack`, mp3Res.actualFormat);
      }
    } finally {
      setIsRenderingMix(false);
    }
  };

  const handleUploadPassiveLoopFile = async (file: File) => {
    setLoopError(null);
    try {
      const decoded = await decodeUploadedAudioToMonoFloat(file, 24000);
      const int16 = new Int16Array(decoded.samples.length);
      for (let i = 0; i < decoded.samples.length; i++) {
        const v = Math.max(-1, Math.min(1, decoded.samples[i]));
        int16[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
      }
      const wavBuf = encodePcmToWavBuffer(int16, 24000);
      setLoopCustomWavBuffer(wavBuf);
      setLoopCustomFileName(file.name);
      setLoopCustomDurationSec(decoded.durationSec);
      setLoopSourceId("custom_file");
    } catch {
      setLoopError(
        `Không thể đọc file "${file.name}". Hãy chọn định dạng âm thanh hợp lệ (.MP3, .WAV, .M4A, .OGG...).`
      );
    }
  };

  const handleGeneratePassiveLoop = async () => {
    setLoopError(null);
    setIsBuildingLoop(true);
    try {
      let sourceBuf: ArrayBuffer | null = null;
      if (loopSourceId === "custom_file") {
        sourceBuf = loopCustomWavBuffer;
      } else if (loopSourceId === "current_master") {
        sourceBuf = masterWavBuffer;
      } else {
        const blob = await loadHistoryAudioBlob(loopSourceId);
        if (blob) sourceBuf = await blob.arrayBuffer();
      }

      if (!sourceBuf) {
        setLoopError(
          "Chưa có file âm thanh nguồn. Hãy tải file từ máy, tạo giọng ở tab Kịch Bản hoặc chọn bản thu từ Lịch Sử."
        );
        return;
      }

      // Optionally mix built-in BGM cleanly once before repeating across 15m/30m/1h!
      if (loopBgmId !== "none") {
        const mixed = applyBackgroundMixToWav(sourceBuf, {
          bgmId: loopBgmId,
          bgmVolume: loopBgmVolume,
          autoDucking: true,
        });
        sourceBuf = mixed.wavBuffer;
      }

      const built = buildPassiveLoopWavBlob(sourceBuf, loopTargetMinutes * 60, loopGapSec);
      if (loopResult?.url) URL.revokeObjectURL(loopResult.url);
      setLoopResult({
        wavBlob: built.wavBlob,
        url: URL.createObjectURL(built.wavBlob),
        actualDurationSec: built.actualDurationSec,
        repeatCount: built.repeatCount,
      });
    } catch (err: any) {
      setLoopError(err?.message || "Không thể ghép file nghe thụ động.");
    } finally {
      setIsBuildingLoop(false);
    }
  };

  return (
    <section className="relative siren-bronze-panel rounded-2xl p-5 sm:p-6 space-y-5">
      <BronzeFiligreeCorners />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C89246]/30">
        <div>
          <h2 className="font-crest text-base sm:text-lg font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase">
            Biên Tập Đa Tầng &amp; Nghe Thụ Động Dài Hạn
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Kéo thả vị trí từng đoạn thoại, cắt bỏ phần thừa, căn độ chồng âm hoặc nhân bản âm thanh thành file 15–60 phút (0 Token).
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[#05101A] border border-cyan-500/25 p-0.5">
          <button
            type="button"
            onClick={() => setSection("multitrack")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              section === "multitrack"
                ? "bg-gradient-to-r from-cyan-500/25 to-emerald-500/25 text-cyan-100 border border-cyan-400/35"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Biên Tập Đa Tầng
          </button>
          <button
            type="button"
            onClick={() => setSection("passive_loop")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer ${
              section === "passive_loop"
                ? "bg-gradient-to-r from-cyan-500/25 to-emerald-500/25 text-cyan-100 border border-cyan-400/35"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            <Repeat className="w-3.5 h-3.5" />
            Nghe Thụ Động (15m / 30m / 1h)
          </button>
        </div>
      </div>

      {/* SECTION 1: MULTI-TRACK VISUAL TIMELINE (#7) */}
      {section === "multitrack" && (
        <div className="relative z-10 space-y-4">
          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleImportCurrentChunks}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#091F30] hover:bg-[#103048] border border-cyan-400/40 text-xs font-semibold text-cyan-100 cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                Nạp lại từ Kịch Bản
              </button>

              <select
                aria-label="Chọn hiệu ứng SFX tích hợp để chèn vào track"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value as BuiltinSfxId;
                  if (val) {
                    handleAddBuiltinSfxClip(val);
                    e.target.value = "";
                  }
                }}
                className="px-2 py-1.5 rounded-lg bg-[#071D1E] hover:bg-[#0C3031] border border-emerald-400/40 text-[11px] font-semibold text-emerald-200 cursor-pointer max-w-[220px]"
              >
                <option value="" disabled className="bg-[#081622]">
                  + Chèn SFX sẵn (20 hiệu ứng)...
                </option>
                {(Object.keys(SFX_CATEGORY_LABELS) as BuiltinSfxCategory[]).map((cat) => (
                  <optgroup key={cat} label={SFX_CATEGORY_LABELS[cat]} className="bg-[#081622] text-amber-200">
                    {BUILTIN_SFX_LIBRARY.filter((sfx) => sfx.category === cat).map((sfx) => (
                      <option key={sfx.id} value={sfx.id} className="bg-[#081622] text-slate-100">
                        {sfx.label} ({sfx.durationSec.toFixed(1)}s)
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              <select
                aria-label="Chọn nhạc nền tích hợp để chèn vào track"
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value as Exclude<AmbientBgmId, "none" | "custom">;
                  if (val) {
                    handleAddBuiltinBgmClip(val);
                    e.target.value = "";
                  }
                }}
                className="px-2 py-1.5 rounded-lg bg-[#111936] hover:bg-[#1B2752] border border-purple-400/40 text-[11px] font-semibold text-purple-200 cursor-pointer max-w-[210px]"
              >
                <option value="" disabled className="bg-[#081622]">
                  + Chèn nhạc nền sẵn (13 loại)...
                </option>
                {AMBIENT_BGM_LIBRARY.filter((b) => b.id !== "none" && b.id !== "custom").map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#081622] text-slate-100">
                    {b.label}
                  </option>
                ))}
              </select>

              <input
                ref={customClipInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadTrackAudio(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => customClipInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#081926] border border-slate-600 text-[11px] font-semibold text-slate-200 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                Thêm file audio
              </button>
            </div>

            <div className="flex items-center gap-3 text-xs">
              <label className="inline-flex items-center gap-1.5 text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={autoDuckBgm}
                  onChange={(e) => setAutoDuckBgm(e.target.checked)}
                  className="accent-emerald-400 cursor-pointer"
                />
                <span>Giảm âm nhạc nền tự động</span>
              </label>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-400">Zoom:</span>
                <input
                  type="range"
                  min={20}
                  max={100}
                  step={4}
                  value={pxPerSec}
                  onChange={(e) => setPxPerSec(parseInt(e.target.value, 10))}
                  className="siren-slider w-20"
                />
              </div>
            </div>
          </div>

          {/* 3-Lane Horizontal Drag-and-Drop Timeline Canvas */}
          <div className="rounded-xl bg-[#040C14] border border-cyan-500/30 overflow-x-auto select-none">
            <div style={{ width: `${Math.max(820, totalTimelineSec * pxPerSec + 140)}px` }}>
              {/* Time Ruler */}
              <div className="flex border-b border-slate-800 bg-[#071420] h-7 items-center text-[10px] font-mono text-slate-400 tabular-nums">
                <div className="w-28 shrink-0 px-3 font-semibold text-cyan-300 border-r border-slate-800">
                  Lớp Track
                </div>
                <div className="relative flex-1 h-full">
                  {Array.from({ length: Math.ceil(totalTimelineSec / 2) + 1 }, (_, i) => i * 2).map(
                    (sec) => (
                      <div
                        key={sec}
                        style={{ left: `${sec * pxPerSec}px` }}
                        className="absolute top-0 bottom-0 border-l border-slate-700/70 pl-1 flex items-center"
                      >
                        {sec}s
                      </div>
                    )
                  )}
                </div>
              </div>

              {(
                [
                  { id: "dialogue" as const, title: "Lớp Thoại", color: "bg-cyan-500/25 border-cyan-400/60 text-cyan-100" },
                  { id: "sfx" as const, title: "Hiệu Ứng SFX", color: "bg-emerald-500/25 border-emerald-400/60 text-emerald-100" },
                  { id: "bgm" as const, title: "Nhạc Nền", color: "bg-purple-500/25 border-purple-400/60 text-purple-100" },
                ] as const
              ).map((lane) => {
                const laneClips = clips.filter((c) => c.lane === lane.id);
                return (
                  <div
                    key={lane.id}
                    className="flex border-b border-slate-800/80 last:border-b-0 min-h-[58px]"
                  >
                    <div className="w-28 shrink-0 px-3 py-2 bg-[#06121C] border-r border-slate-800 flex items-center text-[11px] font-semibold text-slate-300">
                      {lane.title}
                    </div>
                    <div className="relative flex-1 py-2">
                      {laneClips.map((clip) => {
                        const usableDur = Math.max(
                          0.2,
                          clip.rawDurationSec - clip.trimStartSec - clip.trimEndSec
                        );
                        const widthPx = Math.max(38, usableDur * pxPerSec);
                        const isSel = clip.id === selectedClipId;
                        return (
                          <div
                            key={clip.id}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              setSelectedClipId(clip.id);
                              draggingRef.current = {
                                clipId: clip.id,
                                startClientX: e.clientX,
                                originStartSec: clip.startSec,
                              };
                            }}
                            style={{
                              left: `${clip.startSec * pxPerSec}px`,
                              width: `${widthPx}px`,
                            }}
                            title="Kéo trái/phải để đặt vị trí, bấm để cắt bỏ phần thừa & chỉnh chồng âm"
                            className={`absolute top-2 bottom-2 rounded-lg border px-2 flex flex-col justify-center cursor-grab active:cursor-grabbing overflow-hidden transition-shadow ${
                              lane.color
                            } ${isSel ? "ring-2 ring-amber-300 shadow-lg z-10" : "opacity-90 hover:opacity-100"}`}
                          >
                            <div className="text-[11px] font-semibold truncate">{clip.label}</div>
                            <div className="text-[9px] opacity-80 font-mono tabular-nums truncate">
                              {clip.startSec.toFixed(2)}s · dài {usableDur.toFixed(2)}s
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Selected Clip Trimming & Overlap Controls */}
          {selectedClip && (
            <div className="rounded-xl bg-[#071622]/90 border border-amber-400/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-200">
                  <Scissors className="w-4 h-4" />
                  <span>Đang chọn: {selectedClip.label}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setClips((prev) => prev.filter((c) => c.id !== selectedClip.id));
                    setSelectedClipId(null);
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-rose-500/20 hover:bg-rose-500/30 text-xs font-semibold text-rose-200 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Xóa đoạn này
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-[11px]">
                <div>
                  <div className="flex justify-between text-slate-300 mb-1 tabular-nums">
                    <span>Vị trí (s):</span>
                    <span className="font-mono text-cyan-200">{selectedClip.startSec.toFixed(2)}s</span>
                  </div>
                  <input
                    type="number"
                    min={0}
                    step={0.05}
                    value={selectedClip.startSec}
                    onChange={(e) => {
                      const val = Math.max(0, parseFloat(e.target.value) || 0);
                      setClips((prev) =>
                        prev.map((c) => (c.id === selectedClip.id ? { ...c, startSec: val } : c))
                      );
                    }}
                    className="w-full px-2 py-1 rounded bg-[#040D15] border border-slate-700 font-mono text-slate-100"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1 tabular-nums">
                    <span>Cắt đầu:</span>
                    <span className="font-mono text-cyan-200">{selectedClip.trimStartSec.toFixed(2)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, selectedClip.rawDurationSec - selectedClip.trimEndSec - 0.25)}
                    step={0.05}
                    value={selectedClip.trimStartSec}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setClips((prev) =>
                        prev.map((c) => (c.id === selectedClip.id ? { ...c, trimStartSec: val } : c))
                      );
                    }}
                    className="siren-slider w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1 tabular-nums">
                    <span>Cắt cuối:</span>
                    <span className="font-mono text-cyan-200">{selectedClip.trimEndSec.toFixed(2)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={Math.max(0, selectedClip.rawDurationSec - selectedClip.trimStartSec - 0.25)}
                    step={0.05}
                    value={selectedClip.trimEndSec}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setClips((prev) =>
                        prev.map((c) => (c.id === selectedClip.id ? { ...c, trimEndSec: val } : c))
                      );
                    }}
                    className="siren-slider w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1 tabular-nums">
                    <span>Chồng âm (Fade):</span>
                    <span className="font-mono text-emerald-200">{selectedClip.crossfadeSec.toFixed(2)}s</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={2.0}
                    step={0.05}
                    value={selectedClip.crossfadeSec}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setClips((prev) =>
                        prev.map((c) => (c.id === selectedClip.id ? { ...c, crossfadeSec: val } : c))
                      );
                    }}
                    className="siren-slider w-full"
                  />
                </div>

                <div>
                  <div className="flex justify-between text-slate-300 mb-1 tabular-nums">
                    <span>Âm lượng:</span>
                    <span className="font-mono text-cyan-200">{Math.round(selectedClip.gain * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={0.1}
                    max={1.5}
                    step={0.05}
                    value={selectedClip.gain}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      setClips((prev) =>
                        prev.map((c) => (c.id === selectedClip.id ? { ...c, gain: val } : c))
                      );
                    }}
                    className="siren-slider w-full"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Render & Preview Row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-cyan-500/20">
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={clips.length === 0 || isRenderingMix}
                onClick={() => handleRenderMultiTrack()}
                className="siren-cta-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-[#03131A] cursor-pointer disabled:opacity-45"
              >
                {isRenderingMix ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Kết Xuất &amp; Nghe Bản Trộn
              </button>

              {mixUrl && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const el = mixAudioRef.current;
                      if (!el) return;
                      if (el.paused) el.play().catch(() => {});
                      else el.pause();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#082233] border border-cyan-400/40 text-xs font-semibold text-cyan-100 cursor-pointer"
                  >
                    {isPlayingMix ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    {isPlayingMix ? "Dừng" : `Phát (${formatTimecode(mixDurationSec)})`}
                  </button>
                  <audio
                    ref={mixAudioRef}
                    src={mixUrl}
                    onPlay={() => setIsPlayingMix(true)}
                    onPause={() => setIsPlayingMix(false)}
                    onEnded={() => setIsPlayingMix(false)}
                    className="hidden"
                  />
                </>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={clips.length === 0 || isRenderingMix}
                onClick={() => handleRenderMultiTrack("mp3")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-xs font-semibold text-emerald-100 cursor-pointer disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" />
                Xuất MP3
              </button>
              <button
                type="button"
                disabled={clips.length === 0 || isRenderingMix}
                onClick={() => handleRenderMultiTrack("wav")}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#091D2C] hover:bg-[#102C42] border border-cyan-400/40 text-xs font-semibold text-cyan-100 cursor-pointer disabled:opacity-45"
              >
                <Download className="w-3.5 h-3.5" />
                Xuất WAV
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: PASSIVE LISTENING LOOP GENERATOR (#3) */}
      {section === "passive_loop" && (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-4">
            <h3 className="text-sm font-semibold text-cyan-200 flex items-center gap-2">
              <Repeat className="w-4 h-4 text-emerald-300" />
              Nhân Bản Thành File Nghe Thụ Động Liên Tục (0 Token)
            </h3>

            <div className="space-y-2">
              <label className="block text-[11px] text-slate-400">Chọn bản thu nguồn</label>
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={loopSourceId}
                  onChange={(e) => setLoopSourceId(e.target.value)}
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg bg-[#040D15] border border-cyan-500/35 text-xs text-slate-100"
                >
                  <option value="current_master" className="bg-[#081622]">
                    Bản thu Master hiện tại ({masterDurationSec > 0 ? formatTimecode(masterDurationSec) : "Chưa có"})
                  </option>
                  {loopCustomFileName && (
                    <option value="custom_file" className="bg-[#081622]">
                      File từ máy: {loopCustomFileName} ({formatTimecode(loopCustomDurationSec)})
                    </option>
                  )}
                  {historyRecords.map((rec) => (
                    <option key={rec.id} value={rec.id} className="bg-[#081622]">
                      {rec.fileName} ({formatTimecode(rec.durationSec)})
                    </option>
                  ))}
                </select>

                <input
                  ref={loopCustomInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.m4a,.ogg,.aac,.flac,.webm,.opus"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadPassiveLoopFile(f);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => loopCustomInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#082233] hover:bg-[#0D324A] border border-cyan-400/45 text-xs font-semibold text-cyan-100 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-cyan-300" />
                  Nạp file từ máy
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1.5">Thời lượng mục tiêu</label>
              <div className="grid grid-cols-3 gap-2">
                {([15, 30, 60] as const).map((mins) => (
                  <button
                    key={mins}
                    type="button"
                    onClick={() => setLoopTargetMinutes(mins)}
                    className={`py-2 rounded-lg border text-xs font-bold tabular-nums cursor-pointer ${
                      loopTargetMinutes === mins
                        ? "bg-emerald-500/25 border-emerald-400 text-emerald-100"
                        : "bg-[#040D15] border-slate-700 text-slate-300 hover:border-cyan-400/50"
                    }`}
                  >
                    {mins === 60 ? "1 Giờ (60 phút)" : `${mins} Phút`}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="flex justify-between text-[11px] text-slate-300 mb-1 tabular-nums">
                  <span>Nghỉ giữa mỗi vòng lặp:</span>
                  <span className="font-mono text-cyan-200">{loopGapSec.toFixed(1)}s</span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={10}
                  step={0.5}
                  value={loopGapSec}
                  onChange={(e) => setLoopGapSec(parseFloat(e.target.value))}
                  className="siren-slider w-full"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Kèm âm thanh nền</label>
                <select
                  value={loopBgmId}
                  onChange={(e) => setLoopBgmId(e.target.value as AmbientBgmId)}
                  className="w-full px-2.5 py-1.5 rounded-lg bg-[#040D15] border border-slate-700 text-xs text-slate-100"
                >
                  {AMBIENT_BGM_LIBRARY.filter((b) => b.id !== "custom").map((b) => (
                    <option key={b.id} value={b.id} className="bg-[#081622]">
                      {b.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loopBgmId !== "none" && (
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-400">Âm lượng nhạc nền:</span>
                <input
                  type="range"
                  min={0.05}
                  max={0.5}
                  step={0.05}
                  value={loopBgmVolume}
                  onChange={(e) => setLoopBgmVolume(parseFloat(e.target.value))}
                  className="siren-slider flex-1"
                />
                <span className="font-mono text-cyan-200 tabular-nums">
                  {Math.round(loopBgmVolume * 100)}%
                </span>
              </div>
            )}

            {loopError && (
              <div className="rounded-lg bg-rose-950/60 border border-rose-400/45 px-3 py-2 text-xs text-rose-100">
                {loopError}
              </div>
            )}

            <button
              type="button"
              disabled={isBuildingLoop}
              onClick={handleGeneratePassiveLoop}
              className="w-full siren-cta-glow inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-[#03131A] cursor-pointer disabled:opacity-45"
            >
              {isBuildingLoop ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Đang nhân bản ghép nối liên tục...
                </>
              ) : (
                <>
                  <Repeat className="w-4 h-4" />
                  Ghép File Nghe Thụ Động {loopTargetMinutes === 60 ? "1 Giờ" : `${loopTargetMinutes} Phút`}
                </>
              )}
            </button>
          </div>

          <div className="lg:col-span-6 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 flex flex-col justify-between space-y-4">
            <h3 className="text-sm font-semibold text-amber-200">Kết Quả File Nghe Thụ Động</h3>
            {!loopResult ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 rounded-lg bg-[#040D15]/70 border border-dashed border-slate-700 text-xs text-slate-400 text-center space-y-1">
                <Repeat className="w-8 h-8 text-cyan-400/50 mb-1" />
                <p>Chọn thời lượng 15 phút, 30 phút hoặc 1 giờ bên trái rồi bấm ghép file.</p>
                <p className="text-[11px] text-slate-500">
                  Ghép nhị phân không tốn RAM và hoàn toàn không gọi API hay tốn Token.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2.5 rounded-lg bg-[#05101A] border border-cyan-500/20">
                    <div className="text-[10px] text-slate-400">Tổng thời lượng</div>
                    <div className="text-sm font-mono font-bold text-cyan-200 tabular-nums mt-0.5">
                      {Math.round(loopResult.actualDurationSec / 60)} phút
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#05101A] border border-cyan-500/20">
                    <div className="text-[10px] text-slate-400">Số lần lặp lại</div>
                    <div className="text-sm font-mono font-bold text-emerald-200 tabular-nums mt-0.5">
                      {loopResult.repeatCount} lần
                    </div>
                  </div>
                  <div className="p-2.5 rounded-lg bg-[#05101A] border border-cyan-500/20">
                    <div className="text-[10px] text-slate-400">Dung lượng</div>
                    <div className="text-sm font-mono font-bold text-amber-200 tabular-nums mt-0.5">
                      {formatFileSize(loopResult.wavBlob.size)}
                    </div>
                  </div>
                </div>

                <audio controls src={loopResult.url} className="w-full" />

                <button
                  type="button"
                  onClick={() =>
                    triggerBlobDownload(
                      loopResult.wavBlob,
                      `${fileName || "voxstage"}-nghe-thu-dong-${loopTargetMinutes}m`,
                      "wav"
                    )
                  }
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/50 text-xs font-bold text-emerald-100 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Tải Xuống File Nghe Thụ Động (.WAV)
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
