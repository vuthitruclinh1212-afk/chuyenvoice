import React, { useEffect, useRef, useState } from "react";
import {
  Users,
  Wand2,
  Subtitles,
  Download,
  Volume2,
  Play,
  Pause,
  Check,
  Sparkles,
  Pencil,
  Upload,
  AlertCircle,
} from "lucide-react";
import {
  ACOUSTIC_CATEGORY_LABELS,
  ACOUSTIC_PRESETS,
  AcousticPresetCategory,
  AcousticPresetId,
  DetectedCharacter,
  SubtitleCue,
  VOICE_CATALOG,
  VoiceId,
  VoiceSynthesisMode,
} from "../types/studio";
import {
  computeScaledCues,
  parseSrtToCues,
  scaleEditedCuesBackToBase,
} from "../utils/subtitleExporter";
import { formatTimecode } from "../utils/audioEngine";
import { BronzeFiligreeCorners, MiniSirenWave } from "./SirenChrome";
import { SrtSyncEditor } from "./SrtSyncEditor";

/**
 * TAB 2: Dàn Diễn Viên — Full Multi-Character Casting Desk (supports 3+ distinct roles!)
 */
export const CastDirectoryTab: React.FC<{
  characters: DetectedCharacter[];
  voiceMode: VoiceSynthesisMode;
  onChangeVoiceMode: (mode: VoiceSynthesisMode) => void;
  maleVoice: VoiceId;
  onChangeMaleVoice: (v: VoiceId) => void;
  femaleVoice: VoiceId;
  onChangeFemaleVoice: (v: VoiceId) => void;
  singleVoice: VoiceId;
  onChangeSingleVoice: (v: VoiceId) => void;
  onAssignCharacterVoice: (charKey: string, voice: VoiceId) => void;
  onToggleCharacterGender: (charKey: string, gender: "male" | "female") => void;
  estimatedApiCalls: number;
  onBackToScript: () => void;
}> = ({
  characters,
  voiceMode,
  onChangeVoiceMode,
  maleVoice,
  onChangeMaleVoice,
  femaleVoice,
  onChangeFemaleVoice,
  singleVoice,
  onChangeSingleVoice,
  onAssignCharacterVoice,
  onToggleCharacterGender,
  estimatedApiCalls,
  onBackToScript,
}) => {
  const distinctVoices = new Set(characters.map((c) => c.voiceName)).size;

  return (
    <section className="relative siren-bronze-panel rounded-2xl p-5 sm:p-6 space-y-6">
      <BronzeFiligreeCorners />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#C89246]/30">
        <div>
          <h2 className="font-crest text-base sm:text-lg font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase flex items-center gap-2">
            <Users className="w-5 h-5 text-emerald-300" />
            Phòng Phân Vai &amp; Ghép Giọng Đa Nhân Vật
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Hỗ trợ đối thoại cùng giới tính (2 Nam hoặc 2 Nữ khác giọng) và chế độ 3+ nhân vật tự động gom lô tối ưu số lượt gọi API.
          </p>
        </div>

        <button
          type="button"
          onClick={onBackToScript}
          className="px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-xs font-semibold text-emerald-100 cursor-pointer"
        >
          Quay lại Kịch Bản
        </button>
      </div>

      {/* Global Defaults & Token Strategy */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl bg-[#071622]/90 border border-cyan-500/25 p-4 space-y-2">
          <div className="text-xs font-semibold text-cyan-200">Chế độ tổng hợp</div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onChangeVoiceMode("auto_multi")}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                voiceMode === "auto_multi"
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                  : "bg-[#040D15] border-slate-700 text-slate-400"
              }`}
            >
              Đa vai thông minh
            </button>
            <button
              type="button"
              onClick={() => onChangeVoiceMode("single")}
              className={`flex-1 py-2 rounded-lg text-xs font-semibold border cursor-pointer ${
                voiceMode === "single"
                  ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                  : "bg-[#040D15] border-slate-700 text-slate-400"
              }`}
            >
              1 Giọng toàn bài
            </button>
          </div>
          <p className="text-[11px] text-slate-400">
            Dự kiến hiện tại: <strong className="text-emerald-300">{Math.max(1, estimatedApiCalls)} lượt gọi API</strong> cho {distinctVoices} giọng khác nhau.
          </p>
        </div>

        <div className="rounded-xl bg-[#071622]/90 border border-emerald-500/25 p-4 space-y-2">
          <div className="text-xs font-semibold text-emerald-200">
            {voiceMode === "single" ? "Giọng đọc chính toàn bài" : "Giọng Nam mặc định"}
          </div>
          <select
            value={voiceMode === "single" ? singleVoice : maleVoice}
            onChange={(e) =>
              voiceMode === "single"
                ? onChangeSingleVoice(e.target.value as VoiceId)
                : onChangeMaleVoice(e.target.value as VoiceId)
            }
            className="w-full px-3 py-2 rounded-lg bg-[#040D15] border border-slate-700 text-xs text-slate-100 cursor-pointer"
          >
            {VOICE_CATALOG.filter((v) => voiceMode === "single" || v.gender === "male").map((v) => (
              <option key={v.id} value={v.id} className="bg-[#081622]">
                {v.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-400">
            Khi có 2 nhân vật nam khác tên, hệ thống tự phân biệt giọng (VD: Charon &amp; Puck).
          </p>
        </div>

        <div className="rounded-xl bg-[#071622]/90 border border-purple-500/25 p-4 space-y-2">
          <div className="text-xs font-semibold text-purple-200">Giọng Nữ mặc định</div>
          <select
            disabled={voiceMode === "single"}
            value={femaleVoice}
            onChange={(e) => onChangeFemaleVoice(e.target.value as VoiceId)}
            className="w-full px-3 py-2 rounded-lg bg-[#040D15] border border-slate-700 text-xs text-slate-100 disabled:opacity-45 cursor-pointer"
          >
            {VOICE_CATALOG.filter((v) => v.gender === "female").map((v) => (
              <option key={v.id} value={v.id} className="bg-[#081622]">
                {v.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-slate-400">
            Khi có 2 nhân vật nữ khác tên, hệ thống tự ghép cặp Kore &amp; Zephyr trong cùng 1 lượt gọi.
          </p>
        </div>
      </div>

      {/* Per-Character Grid */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {characters.map((char, idx) => {
          const isNarrator = char.roleType === "narrator";
          const isFemale = char.gender === "female";
          const tone = isNarrator ? "teal" : isFemale ? "amethyst" : "emerald";
          return (
            <div
              key={char.key}
              className="rounded-xl bg-[#071724]/90 border border-cyan-500/25 p-4 space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-sm font-bold text-slate-100">{char.name}</div>
                  <div className="text-[11px] text-slate-400">
                    {char.lineCount} câu thoại · Sắc thái: {char.emotionHint}
                  </div>
                </div>
                <MiniSirenWave tone={tone} seed={idx + 2} />
              </div>

              <div className="flex items-center gap-2">
                <select
                  value={char.voiceName}
                  onChange={(e) => onAssignCharacterVoice(char.key, e.target.value as VoiceId)}
                  className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#040D15] border border-slate-700 text-xs text-slate-100 cursor-pointer"
                >
                  {VOICE_CATALOG.map((v) => (
                    <option key={v.id} value={v.id} className="bg-[#081622]">
                      {v.label}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => onToggleCharacterGender(char.key, isFemale ? "male" : "female")}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                    isFemale
                      ? "bg-purple-500/20 border-purple-400/40 text-purple-200"
                      : "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                  }`}
                >
                  {isFemale ? "Nữ" : "Nam"}
                </button>
              </div>

              <p className="text-xs text-slate-400 italic line-clamp-2">"{char.sampleText}"</p>
            </div>
          );
        })}
      </div>
    </section>
  );
};

/**
 * TAB 3: Bàn Trộn Master — Expanded Acoustic EQ Studio & Synchronized Subtitle Timeline (.SRT / .LRC)
 */
export const MasterAcousticSubtitleTab: React.FC<{
  acousticPreset: AcousticPresetId;
  onChangeAcousticPreset: (p: AcousticPresetId) => void;
  cues: SubtitleCue[];
  baseDurationSec: number;
  masterDurationSec: number;
  playbackTimeSec: number;
  onDownloadSrt: () => void;
  onDownloadLrc: () => void;
  onSeekAudio?: (timeSec: number) => void;
  onUpdateBaseCues?: (nextBaseCues: SubtitleCue[]) => void;
}> = ({
  acousticPreset,
  onChangeAcousticPreset,
  cues,
  baseDurationSec,
  masterDurationSec,
  playbackTimeSec,
  onDownloadSrt,
  onDownloadLrc,
  onSeekAudio,
  onUpdateBaseCues,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<"all" | AcousticPresetCategory>("all");
  const [isEditingSrt, setIsEditingSrt] = useState<boolean>(false);
  const [selectedCueIdx, setSelectedCueIdx] = useState<number>(0);
  const [srtImportError, setSrtImportError] = useState<string | null>(null);
  const srtImportInputRef = useRef<HTMLInputElement | null>(null);

  const scaledCues = computeScaledCues(cues, baseDurationSec, masterDurationSec);

  const handleScaledCuesChange = (nextScaledCues: SubtitleCue[]) => {
    if (!onUpdateBaseCues) return;
    const nextBase = scaleEditedCuesBackToBase(nextScaledCues, baseDurationSec, masterDurationSec);
    onUpdateBaseCues(nextBase);
  };

  const handleImportExternalSrt = async (file: File) => {
    setSrtImportError(null);
    try {
      const content = await file.text();
      const parsed = parseSrtToCues(content);
      if (parsed.length === 0) {
        setSrtImportError(`Không tìm thấy câu phụ đề hợp lệ trong "${file.name}".`);
        return;
      }
      handleScaledCuesChange(parsed);
      setIsEditingSrt(true);
    } catch {
      setSrtImportError(`Không thể đọc tệp "${file.name}".`);
    }
  };

  const visiblePresets = ACOUSTIC_PRESETS.filter(
    (p) => categoryFilter === "all" || p.category === categoryFilter
  );

  const categoryCounts: Record<AcousticPresetCategory, number> = {
    studio: ACOUSTIC_PRESETS.filter((p) => p.category === "studio").length,
    space: ACOUSTIC_PRESETS.filter((p) => p.category === "space").length,
    fx: ACOUSTIC_PRESETS.filter((p) => p.category === "fx").length,
  };

  const getCategoryAccent = (cat: AcousticPresetCategory, active: boolean) => {
    if (active) {
      return "bg-emerald-500/20 border-emerald-400/55 text-emerald-200";
    }
    if (cat === "space") return "bg-cyan-500/10 border-cyan-500/30 text-cyan-200/85";
    if (cat === "fx") return "bg-amber-500/10 border-amber-500/30 text-amber-200/85";
    return "bg-[#040D15] border-slate-700 text-slate-400";
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left: 14 Web Audio Studio Acoustic Theme Cards with Category Filter */}
      <section className="lg:col-span-6 relative siren-bronze-panel rounded-2xl p-5 space-y-4">
        <BronzeFiligreeCorners />
        <div className="relative z-10 pb-3 border-b border-[#C89246]/30 space-y-3">
          <div>
            <h2 className="font-crest text-sm sm:text-base font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase flex items-center gap-2">
              <Wand2 className="w-4 h-4 text-emerald-300" />
              Chủ Đề Âm Học Master ({ACOUSTIC_PRESETS.length} Chủ Đề · 0 Token)
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Hiệu ứng EQ, hồi âm không gian và giả lập thiết bị được kết xuất trực tiếp trên trình duyệt cho cả nghe thử lẫn file tải về.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setCategoryFilter("all")}
              className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                categoryFilter === "all"
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-100"
                  : "bg-[#05101A] border-slate-700/80 text-slate-400 hover:text-slate-200"
              }`}
            >
              Tất cả ({ACOUSTIC_PRESETS.length})
            </button>
            {(["studio", "space", "fx"] as AcousticPresetCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors ${
                  categoryFilter === cat
                    ? cat === "space"
                      ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-100"
                      : cat === "fx"
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-100"
                      : "bg-emerald-500/20 border-emerald-400/50 text-emerald-100"
                    : "bg-[#05101A] border-slate-700/80 text-slate-400 hover:text-slate-200"
                }`}
              >
                {ACOUSTIC_CATEGORY_LABELS[cat]} ({categoryCounts[cat]})
              </button>
            ))}
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[430px] overflow-y-auto pr-1">
          {visiblePresets.map((preset) => {
            const active = acousticPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChangeAcousticPreset(preset.id)}
                className={`w-full text-left rounded-xl border p-3 transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                  active
                    ? "bg-gradient-to-br from-emerald-950/80 to-cyan-950/70 border-emerald-400/65 shadow-[0_0_16px_rgba(16,185,129,0.16)]"
                    : "bg-[#061522]/85 border-cyan-500/20 hover:border-cyan-400/45"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-[13px] font-semibold text-slate-100 leading-snug">
                    {preset.name}
                  </span>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.5 rounded border whitespace-nowrap shrink-0 ${getCategoryAccent(
                      preset.category,
                      active
                    )}`}
                  >
                    {preset.shortLabel}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">{preset.description}</p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Right: Synchronized Subtitle Timeline (.SRT / .LRC) & Manual Sync Editor */}
      <section className="lg:col-span-6 relative siren-abyss-panel rounded-2xl p-5 flex flex-col justify-between gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-cyan-500/20">
          <div>
            <h2 className="font-crest text-sm sm:text-base font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase flex items-center gap-2">
              <Subtitles className="w-4 h-4 text-amber-300" />
              Phụ Đề Đồng Bộ Thời Gian (.SRT / .LRC)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Bấm vào từng câu để tua nhanh âm thanh, hoặc bật Chỉnh sửa .SRT để cân lại mốc thời gian và lời thoại.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {onUpdateBaseCues && (
              <>
                <button
                  type="button"
                  onClick={() => setIsEditingSrt((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                    isEditingSrt
                      ? "bg-emerald-500/25 border-emerald-400/55 text-emerald-100"
                      : "bg-[#082233] hover:bg-[#0E324B] border-cyan-400/45 text-cyan-100"
                  }`}
                >
                  <Pencil className="w-3.5 h-3.5" />
                  {isEditingSrt ? "Xong & Đồng bộ" : "Chỉnh sửa .SRT"}
                </button>

                <input
                  ref={srtImportInputRef}
                  type="file"
                  accept=".srt,.vtt,.lrc,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleImportExternalSrt(f);
                    e.target.value = "";
                  }}
                />
                <button
                  type="button"
                  onClick={() => srtImportInputRef.current?.click()}
                  title="Nạp file .SRT từ máy để thay thế và đồng bộ với âm thanh Master"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#051420] hover:bg-[#0B2336] border border-slate-700 text-xs font-semibold text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-cyan-300" />
                  Nạp .SRT
                </button>
              </>
            )}

            <button
              type="button"
              disabled={scaledCues.length === 0}
              onClick={onDownloadSrt}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/45 text-xs font-semibold text-amber-100 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Tải .SRT
            </button>
            <button
              type="button"
              disabled={scaledCues.length === 0}
              onClick={onDownloadLrc}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-xs font-semibold text-cyan-100 cursor-pointer disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              Tải .LRC
            </button>
          </div>
        </div>

        {srtImportError && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-400/45 px-3 py-2 flex items-start gap-2 text-xs text-rose-100">
            <AlertCircle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
            <span>{srtImportError}</span>
          </div>
        )}

        {isEditingSrt && onUpdateBaseCues ? (
          <SrtSyncEditor
            cues={scaledCues}
            playbackTimeSec={playbackTimeSec}
            selectedIndex={selectedCueIdx}
            onSelectIndex={setSelectedCueIdx}
            onSeekAudio={(sec) => onSeekAudio?.(sec)}
            onChangeCues={handleScaledCuesChange}
            maxListHeightClass="max-h-[380px]"
          />
        ) : (
          <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
            {scaledCues.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400 rounded-xl bg-[#05101A]/70 border border-dashed border-cyan-500/25">
                Hãy tạo bản thu ở tab Kịch Bản hoặc bấm "Nạp .SRT" để sinh mốc thời gian phụ đề đồng bộ (.SRT / .LRC).
              </div>
            ) : (
              scaledCues.map((cue, idx) => {
                const isActive =
                  playbackTimeSec > 0 &&
                  playbackTimeSec >= cue.startSec &&
                  playbackTimeSec <= cue.endSec + 0.15;
                return (
                  <button
                    key={`${cue.index}-${idx}`}
                    type="button"
                    onClick={() => {
                      setSelectedCueIdx(idx);
                      onSeekAudio?.(cue.startSec);
                    }}
                    title="Bấm để phát từ mốc thời gian câu này"
                    className={`w-full text-left rounded-xl border px-3.5 py-2.5 flex items-start gap-3 transition-colors cursor-pointer ${
                      isActive
                        ? "bg-emerald-950/60 border-emerald-400/60"
                        : "bg-[#061522]/80 border-slate-800 hover:border-cyan-500/45"
                    }`}
                  >
                    <div className="font-mono text-[11px] text-cyan-300 tabular-nums shrink-0 pt-0.5 flex items-center gap-1.5">
                      <Play className="w-3 h-3 text-cyan-300/80 shrink-0" />
                      <span>
                        {formatTimecode(cue.startSec)} → {formatTimecode(cue.endSec)}
                      </span>
                    </div>
                    <div className="min-w-0 flex-1 text-xs">
                      <span className="font-bold text-amber-200 mr-1.5">[{cue.speakerName}]</span>
                      <span className="text-slate-200">{cue.text}</span>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}
      </section>
    </div>
  );
};

/**
 * TAB 5: Kho Giọng Ca — 11 Curated Siren Voices with Pre-Recorded 0-Token Audition Samples
 */
export const VoiceVaultTab: React.FC<{
  maleVoice: VoiceId;
  femaleVoice: VoiceId;
  onAssignDefaultMale: (v: VoiceId) => void;
  onAssignDefaultFemale: (v: VoiceId) => void;
}> = ({ maleVoice, femaleVoice, onAssignDefaultMale, onAssignDefaultFemale }) => {
  const [genderFilter, setGenderFilter] = useState<"all" | "male" | "female">("all");
  const [playingVoice, setPlayingVoice] = useState<VoiceId | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const audioRef = useRef<HTMLAudioElement | null>(null);

  const stopAudition = () => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
      audioRef.current = null;
    }
    setPlayingVoice(null);
  };

  useEffect(() => {
    return () => stopAudition();
  }, []);

  const handlePlayPreRecorded = async (voiceId: VoiceId, sampleAudioUrl: string) => {
    if (playingVoice === voiceId) {
      stopAudition();
      return;
    }
    stopAudition();
    setErrorMsg(null);

    try {
      const audio = new Audio(sampleAudioUrl);
      audioRef.current = audio;
      audio.onended = () => stopAudition();
      audio.onerror = () => {
        stopAudition();
        setErrorMsg(`Không thể phát bản thu mẫu của giọng ${voiceId}.`);
      };
      await audio.play();
      setPlayingVoice(voiceId);
    } catch (err: any) {
      stopAudition();
      setErrorMsg(err?.message || "Trình duyệt chặn phát âm thanh, hãy bấm lại nút Nghe thử.");
    }
  };

  const maleCount = VOICE_CATALOG.filter((v) => v.gender === "male").length;
  const femaleCount = VOICE_CATALOG.filter((v) => v.gender === "female").length;
  const visibleVoices = VOICE_CATALOG.filter(
    (v) => genderFilter === "all" || v.gender === genderFilter
  );

  return (
    <section className="relative siren-bronze-panel rounded-2xl p-5 sm:p-6 space-y-5">
      <BronzeFiligreeCorners />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-[#C89246]/30">
        <div>
          <h2 className="font-crest text-base sm:text-lg font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-cyan-300" />
            Kho Giọng Ca Siren ({VOICE_CATALOG.length} Giọng · Thu Sẵn 0 Token)
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Toàn bộ {VOICE_CATALOG.length} giọng đọc ({maleCount} Nam · {femaleCount} Nữ) đều đã được thu sẵn bản mẫu chất lượng phòng thu — nghe thử tức thì, hoàn toàn không tốn Token API.
          </p>
        </div>

        <div className="inline-flex rounded-lg bg-[#05101A] border border-cyan-500/30 p-0.5">
          <button
            type="button"
            onClick={() => setGenderFilter("all")}
            className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
              genderFilter === "all"
                ? "bg-cyan-500/25 text-cyan-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Tất cả ({VOICE_CATALOG.length})
          </button>
          <button
            type="button"
            onClick={() => setGenderFilter("male")}
            className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
              genderFilter === "male"
                ? "bg-emerald-500/25 text-emerald-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Nam ({maleCount})
          </button>
          <button
            type="button"
            onClick={() => setGenderFilter("female")}
            className={`px-3 py-1 rounded-md text-xs font-semibold cursor-pointer ${
              genderFilter === "female"
                ? "bg-purple-500/25 text-purple-100"
                : "text-slate-400 hover:text-slate-200"
            }`}
          >
            Nữ ({femaleCount})
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="relative z-10 rounded-xl bg-rose-950/60 border border-rose-400/40 px-3.5 py-2 text-xs text-rose-100">
          {errorMsg}
        </div>
      )}

      <div className="relative z-10 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {visibleVoices.map((voice, idx) => {
          const isSelectedDefault =
            (voice.gender === "male" && maleVoice === voice.id) ||
            (voice.gender === "female" && femaleVoice === voice.id);
          const isPlaying = playingVoice === voice.id;

          const waveTone =
            voice.accentColor === "amethyst"
              ? "amethyst"
              : voice.accentColor === "amber"
              ? "amber"
              : voice.accentColor === "emerald"
              ? "emerald"
              : "teal";

          return (
            <div
              key={voice.id}
              className={`rounded-xl border p-4 flex flex-col justify-between gap-3.5 transition-colors ${
                isPlaying
                  ? "bg-gradient-to-br from-[#0D3245]/90 to-[#071D2C]/95 border-cyan-300/75"
                  : isSelectedDefault
                  ? "bg-gradient-to-br from-[#0B283A]/85 to-[#061824]/95 border-emerald-400/55"
                  : "bg-[#071622]/90 border-cyan-500/20 hover:border-cyan-400/45"
              }`}
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="font-display text-sm font-bold text-slate-100">
                        {voice.name}
                      </h3>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                          voice.gender === "female"
                            ? "bg-purple-500/20 text-purple-200 border border-purple-400/35"
                            : "bg-emerald-500/20 text-emerald-200 border border-emerald-400/35"
                        }`}
                      >
                        {voice.gender === "female" ? "Nữ" : "Nam"}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 border border-cyan-400/25 text-[10px] font-mono text-cyan-200">
                        0 Token
                      </span>
                    </div>
                    <div className="text-xs text-cyan-300 mt-0.5">{voice.sirenTitle}</div>
                  </div>
                  <MiniSirenWave tone={waveTone} seed={idx + 4} />
                </div>

                <p className="text-xs text-slate-300/90 leading-relaxed">{voice.description}</p>
                <div className="text-[11px] text-amber-200/80">Phù hợp: {voice.bestFor}</div>

                <div className="rounded-lg bg-[#040D15]/85 border border-slate-800 px-3 py-2 text-xs text-slate-300 italic">
                  "{voice.sampleLineVi}"
                </div>
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handlePlayPreRecorded(voice.id, voice.sampleAudioUrl)}
                  className={`inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold cursor-pointer transition-colors ${
                    isPlaying
                      ? "bg-cyan-500/25 border-cyan-300/60 text-cyan-100"
                      : "bg-[#0A2233] hover:bg-[#11334B] border-cyan-400/35 text-cyan-100"
                  }`}
                >
                  {isPlaying ? (
                    <Pause className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  {isPlaying ? "Dừng" : "Nghe thử"}
                </button>

                <button
                  type="button"
                  onClick={() =>
                    voice.gender === "male"
                      ? onAssignDefaultMale(voice.id)
                      : onAssignDefaultFemale(voice.id)
                  }
                  className={`flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    isSelectedDefault
                      ? "bg-emerald-500/25 border-emerald-400/50 text-emerald-100"
                      : "bg-[#061522] hover:bg-emerald-500/15 border-slate-700 text-slate-200"
                  }`}
                >
                  {isSelectedDefault ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      Đang chọn ({voice.gender === "male" ? "Nam" : "Nữ"})
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5" />
                      Đặt làm Giọng {voice.gender === "male" ? "Nam" : "Nữ"}
                    </>
                  )}
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
