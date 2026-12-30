import React from "react";
import { Users } from "lucide-react";
import {
  AcousticFineTune,
  AcousticPresetId,
  DetectedCharacter,
  SubtitleCue,
  VOICE_CATALOG,
  VoiceId,
  VoiceSynthesisMode,
} from "../types/studio";
import { BronzeFiligreeCorners, MiniSirenWave } from "./SirenChrome";
import { MasterConsoleStage } from "./MasterConsoleStage";
import { VoiceVaultStage } from "./VoiceVaultStage";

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
 * TAB 3: Bàn Trộn Master — Acoustic Resonance Arch, Pearl Core & Synced Subtitle/SRT Editor
 */
export const MasterAcousticSubtitleTab: React.FC<{
  acousticPreset: AcousticPresetId;
  onChangeAcousticPreset: (p: AcousticPresetId) => void;
  fineTune: AcousticFineTune;
  onChangeFineTune: (next: AcousticFineTune) => void;
  onResetFineTune: () => void;
  cues: SubtitleCue[];
  baseDurationSec: number;
  masterDurationSec: number;
  playbackTimeSec: number;
  waveformPeaks: number[];
  hasMasterAudio: boolean;
  isPlaying?: boolean;
  isProcessingDsp?: boolean;
  onTogglePlay?: () => void;
  onDownloadSrt: () => void;
  onDownloadLrc: () => void;
  onSeekAudio?: (timeSec: number) => void;
  onUpdateBaseCues?: (nextBaseCues: SubtitleCue[]) => void;
}> = (props) => {
  return <MasterConsoleStage {...props} />;
};

/**
 * TAB 5: Kho Giọng Ca — 3D Pearl Bubble Carousel, Mirror-Water Reflections & Audition Deck
 */
export const VoiceVaultTab: React.FC<{
  maleVoice: VoiceId;
  femaleVoice: VoiceId;
  characters?: DetectedCharacter[];
  onAssignCharacterVoice?: (charKey: string, voice: VoiceId) => void;
  onAssignDefaultMale: (v: VoiceId) => void;
  onAssignDefaultFemale: (v: VoiceId) => void;
  onOpenCastTab?: () => void;
}> = (props) => {
  return <VoiceVaultStage {...props} />;
};
