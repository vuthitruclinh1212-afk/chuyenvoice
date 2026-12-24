import React, { useEffect, useRef, useState } from "react";
import {
  Check,
  Mic,
  Pause,
  Play,
  Plus,
  Settings2,
  Sparkles,
  Upload,
  UserPlus,
  Users,
  Volume2,
  Wand2,
  Waves,
} from "lucide-react";
import { SIREN_ASSETS } from "../assets/sirenAssets";
import {
  ACOUSTIC_CATEGORY_LABELS,
  ACOUSTIC_PRESETS,
  AcousticPresetCategory,
  AcousticPresetId,
  AmbientBgmId,
  DetectedCharacter,
  EMOTION_PRESETS,
  ShadowingMuteMode,
  VOICE_CATALOG,
  VoiceId,
  VoiceSynthesisMode,
} from "../types/studio";
import { AMBIENT_BGM_LIBRARY, getBuiltinBgmWavBuffer } from "../utils/ambientSfxEngine";
import { MiniSirenWave } from "./SirenChrome";

interface TidalHarpWorkspaceProps {
  // Cast & Director
  characters: DetectedCharacter[];
  voiceMode: VoiceSynthesisMode;
  onChangeVoiceMode: (mode: VoiceSynthesisMode) => void;
  maleVoice: VoiceId;
  onChangeMaleVoice: (v: VoiceId) => void;
  femaleVoice: VoiceId;
  onChangeFemaleVoice: (v: VoiceId) => void;
  singleVoice: VoiceId;
  onChangeSingleVoice: (v: VoiceId) => void;
  selectedEmotionIdx: number;
  onChangeEmotionIdx: (idx: number) => void;
  detectTitle: boolean;
  onChangeDetectTitle: (v: boolean) => void;
  titleGender: "male" | "female";
  onChangeTitleGender: (g: "male" | "female") => void;
  titlePauseSec: number;
  onChangeTitlePauseSec: (sec: number) => void;
  defaultNarratorGender: "male" | "female";
  onChangeDefaultNarratorGender: (g: "male" | "female") => void;
  onAssignCharacterVoice: (charKey: string, voice: VoiceId) => void;
  onToggleCharacterGender: (charKey: string, gender: "male" | "female") => void;
  onAddRoleTemplate: (name: string, gender: "male" | "female") => void;
  estimatedApiCalls: number;
  // Left Harp Arc DSP
  globalSpeed: number;
  onChangeGlobalSpeed: (val: number) => void;
  globalPitch: number;
  onChangeGlobalPitch: (val: number) => void;
  pauseBetweenMs: number;
  onChangePauseBetweenMs: (val: number) => void;
  shadowingMute: ShadowingMuteMode;
  onChangeShadowingMute: (mode: ShadowingMuteMode) => void;
  // Right Harp Arc Ambience & Reverb
  acousticPreset: AcousticPresetId;
  onChangeAcousticPreset: (preset: AcousticPresetId) => void;
  bgmId: AmbientBgmId;
  onChangeBgmId: (id: AmbientBgmId) => void;
  bgmVolume: number;
  onChangeBgmVolume: (vol: number) => void;
  autoDucking: boolean;
  onChangeAutoDucking: (v: boolean) => void;
  customBgmName: string | null;
  onUploadCustomBgm: (file: File) => void;
  // Center state
  isGenerating: boolean;
  children: React.ReactNode;
}

const SHADOWING_CYCLE: { mode: ShadowingMuteMode; label: string }[] = [
  { mode: "off", label: "Tắt" },
  { mode: "mute_male", label: "Tắt Nam" },
  { mode: "mute_female", label: "Tắt Nữ" },
];

export const TidalHarpWorkspace: React.FC<TidalHarpWorkspaceProps> = ({
  characters,
  voiceMode,
  onChangeVoiceMode,
  maleVoice,
  onChangeMaleVoice,
  femaleVoice,
  onChangeFemaleVoice,
  singleVoice,
  onChangeSingleVoice,
  selectedEmotionIdx,
  onChangeEmotionIdx,
  detectTitle,
  onChangeDetectTitle,
  titleGender,
  onChangeTitleGender,
  titlePauseSec,
  onChangeTitlePauseSec,
  defaultNarratorGender,
  onChangeDefaultNarratorGender,
  onAssignCharacterVoice,
  onToggleCharacterGender,
  onAddRoleTemplate,
  estimatedApiCalls,
  globalSpeed,
  onChangeGlobalSpeed,
  globalPitch,
  onChangeGlobalPitch,
  pauseBetweenMs,
  onChangePauseBetweenMs,
  shadowingMute,
  onChangeShadowingMute,
  acousticPreset,
  onChangeAcousticPreset,
  bgmId,
  onChangeBgmId,
  bgmVolume,
  onChangeBgmVolume,
  autoDucking,
  onChangeAutoDucking,
  customBgmName,
  onUploadCustomBgm,
  isGenerating,
  children,
}) => {
  const [openDrawer, setOpenDrawer] = useState<
    "male" | "female" | "cast" | "director" | "add_role" | null
  >(null);
  const [selectedCharKey, setSelectedCharKey] = useState<string | null>(null);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleGender, setNewRoleGender] = useState<"male" | "female">("female");

  // BGM preview audio
  const [isPreviewingBgm, setIsPreviewingBgm] = useState(false);
  const bgmPreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const bgmPreviewUrlRef = useRef<string | null>(null);
  const bgmFileInputRef = useRef<HTMLInputElement | null>(null);

  const stopBgmPreview = () => {
    if (bgmPreviewAudioRef.current) {
      bgmPreviewAudioRef.current.pause();
      bgmPreviewAudioRef.current.src = "";
      bgmPreviewAudioRef.current = null;
    }
    if (bgmPreviewUrlRef.current) {
      URL.revokeObjectURL(bgmPreviewUrlRef.current);
      bgmPreviewUrlRef.current = null;
    }
    setIsPreviewingBgm(false);
  };

  const toggleBgmPreview = () => {
    if (bgmId === "none" || bgmId === "custom") return;
    if (isPreviewingBgm) {
      stopBgmPreview();
      return;
    }
    stopBgmPreview();
    const wav = getBuiltinBgmWavBuffer(bgmId, 24000);
    const blob = new Blob([wav], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    bgmPreviewUrlRef.current = url;
    const audio = new Audio(url);
    audio.loop = true;
    audio.volume = Math.min(1, Math.max(0.2, bgmVolume * 2.2));
    bgmPreviewAudioRef.current = audio;
    audio.onended = () => stopBgmPreview();
    audio.play().then(() => setIsPreviewingBgm(true)).catch(() => stopBgmPreview());
  };

  useEffect(() => {
    return () => stopBgmPreview();
  }, [bgmId]);

  const handleConfirmAddRole = () => {
    const clean = newRoleName.trim();
    if (!clean) return;
    onAddRoleTemplate(clean, newRoleGender);
    setNewRoleName("");
    setOpenDrawer(null);
  };

  const activeAcoustic = ACOUSTIC_PRESETS.find((p) => p.id === acousticPreset);
  const activeBgmInfo = AMBIENT_BGM_LIBRARY.find((b) => b.id === bgmId);
  const activeCharacter = characters.find((c) => c.key === selectedCharKey) || null;
  const currentShadowLabel =
    SHADOWING_CYCLE.find((s) => s.mode === shadowingMute)?.label || "Tắt";

  const cycleShadowing = () => {
    const idx = SHADOWING_CYCLE.findIndex((s) => s.mode === shadowingMute);
    const next = SHADOWING_CYCLE[(idx + 1) % SHADOWING_CYCLE.length];
    onChangeShadowingMute(next.mode);
  };

  return (
    <div className="relative flex-1 flex flex-col gap-4">
      {/* 3-COLUMN SYMMETRICAL TIDAL HARP STAGE */}
      <div className="grid grid-cols-1 lg:grid-cols-[210px_1fr_210px] xl:grid-cols-[248px_1fr_248px] gap-2 xl:gap-4 items-center">
        {/* ================= LEFT CURVED AQUA HARP ARC ================= */}
        <div className="hidden lg:flex flex-col justify-between relative min-h-[490px] py-6 select-none">
          {/* Luminous Aqua Curved Double Arcs SVG */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 500"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full"
          >
            <defs>
              <linearGradient id="leftArcGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.1" />
                <stop offset="22%" stopColor="#67e8f9" stopOpacity="0.88" />
                <stop offset="50%" stopColor="#e0f7ff" stopOpacity="0.95" />
                <stop offset="78%" stopColor="#67e8f9" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.1" />
              </linearGradient>
              <filter id="aquaGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {/* Outer subtle scale arc */}
            <path
              d="M 135 28 Q 218 250 135 472"
              fill="none"
              stroke="url(#leftArcGrad)"
              strokeWidth="1.2"
              strokeDasharray="2 7"
              opacity="0.7"
            />
            {/* Primary inner glowing harp string */}
            <path
              d="M 162 18 Q 238 250 162 482"
              fill="none"
              stroke="url(#leftArcGrad)"
              strokeWidth="2.2"
              filter="url(#aquaGlow)"
            />
            {/* Secondary inner filament */}
            <path
              d="M 184 48 Q 246 250 184 452"
              fill="none"
              stroke="#a5f3fc"
              strokeWidth="0.9"
              opacity="0.52"
            />
            {/* Ripple rings around top node */}
            <circle cx="195" cy="108" r="22" fill="none" stroke="#67e8f9" strokeWidth="0.9" opacity="0.45" />
            <circle cx="195" cy="108" r="32" fill="none" stroke="#67e8f9" strokeWidth="0.6" opacity="0.25" />
            {/* Frequency pulse near middle node */}
            <path
              d="M 140 250 L 154 250 L 160 236 L 166 264 L 172 230 L 178 268 L 184 242 L 190 256 L 196 250 L 210 250"
              fill="none"
              stroke="#a5f3fc"
              strokeWidth="1.3"
              opacity="0.65"
            />
          </svg>

          {/* Node 1: TỐC ĐỘ (Speed) */}
          <div className="relative z-10 pr-8 pl-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold tracking-[0.18em] text-[#a5f3fc] uppercase">
                  Tốc độ
                </div>
                <div className="font-mono text-base font-bold text-[#f4fbff] tabular-nums drop-shadow-[0_0_8px_rgba(103,232,249,0.5)]">
                  {globalSpeed.toFixed(2)}x
                </div>
              </div>
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#dff7ff_55%,#67e8f9_100%)] border border-white/80 shadow-[0_0_16px_#67e8f9]"
              />
            </div>
            <input
              type="range"
              aria-label="Tốc độ đọc Master"
              min={0.5}
              max={2.0}
              step={0.05}
              value={globalSpeed}
              onChange={(e) => onChangeGlobalSpeed(parseFloat(e.target.value))}
              className="siren-slider"
            />
            <div className="text-[10px] text-[#bfe3f2]/85">Nhịp lồng tiếng</div>
          </div>

          {/* Node 2: CAO ĐỘ (Pitch) */}
          <div className="relative z-10 pr-4 pl-4 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold tracking-[0.18em] text-[#a5f3fc] uppercase">
                  Cao độ
                </div>
                <div className="font-mono text-base font-bold text-[#f4fbff] tabular-nums drop-shadow-[0_0_8px_rgba(103,232,249,0.5)]">
                  {globalPitch > 0 ? `+${globalPitch}` : globalPitch} st
                </div>
              </div>
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#dff7ff_55%,#67e8f9_100%)] border border-white/80 shadow-[0_0_16px_#67e8f9]"
              />
            </div>
            <input
              type="range"
              aria-label="Cao độ giọng Master"
              min={-6}
              max={6}
              step={1}
              value={globalPitch}
              onChange={(e) => onChangeGlobalPitch(parseInt(e.target.value, 10))}
              className="siren-slider"
            />
            <div className="text-[10px] text-[#bfe3f2]/85">Độ trầm bổng</div>
          </div>

          {/* Node 3: NGHỈ CÂU & LUYỆN NÓI (Pause + Shadowing) */}
          <div className="relative z-10 pr-8 pl-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] font-semibold tracking-[0.18em] text-[#a5f3fc] uppercase">
                  Nghỉ câu
                </div>
                <div className="font-mono text-sm font-bold text-[#f4fbff] tabular-nums drop-shadow-[0_0_8px_rgba(103,232,249,0.5)]">
                  {pauseBetweenMs === 0 ? "Tự nhiên" : `+${pauseBetweenMs}ms`}
                </div>
              </div>
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#dff7ff_55%,#67e8f9_100%)] border border-white/80 shadow-[0_0_16px_#67e8f9]"
              />
            </div>
            <input
              type="range"
              aria-label="Nghỉ giữa câu Master"
              min={0}
              max={1200}
              step={50}
              value={pauseBetweenMs}
              onChange={(e) => onChangePauseBetweenMs(parseInt(e.target.value, 10))}
              className="siren-slider"
            />
            <div className="flex items-center justify-between gap-1 pt-0.5">
              <span className="text-[10px] text-[#bfe3f2]/85">Luyện nói:</span>
              <button
                type="button"
                onClick={cycleShadowing}
                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border cursor-pointer transition-colors ${
                  shadowingMute === "off"
                    ? "bg-[#09253b]/70 border-[rgba(165,243,252,0.3)] text-[#bfe3f2]"
                    : "bg-[#67e8f9]/25 border-[#67e8f9] text-[#f4fbff]"
                }`}
              >
                {currentShadowLabel}
              </button>
            </div>
          </div>
        </div>

        {/* ================= CENTERPIECE: CRYSTAL ARCH + ORBS + SCRIPT GLASS BOX ================= */}
        <div className="flex flex-col items-stretch min-w-0 relative">
          {/* TOP RESONANCE ARCH & CRYSTAL CORE */}
          <div className="relative flex flex-col items-center pt-1 pb-2.5">
            {/* Soft Volumetric Sunbeam Aura behind Crystal */}
            <div
              aria-hidden="true"
              className="tidal-ray-pulse pointer-events-none absolute -top-6 left-1/2 -translate-x-1/2 w-[360px] h-[220px] rounded-full blur-2xl"
              style={{
                background:
                  "radial-gradient(circle, rgba(165,243,252,0.42) 0%, rgba(196,181,253,0.22) 45%, transparent 72%)",
              }}
            />

            {/* Connecting Glowing Arch Line */}
            <svg
              aria-hidden="true"
              viewBox="0 0 520 150"
              className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 w-full max-w-[500px] h-[130px]"
            >
              <path
                d="M 85 112 A 195 145 0 0 1 435 112"
                fill="none"
                stroke="rgba(186, 230, 253, 0.52)"
                strokeWidth="1.5"
              />
              <path
                d="M 110 120 A 170 125 0 0 1 410 120"
                fill="none"
                stroke="rgba(196, 181, 253, 0.35)"
                strokeWidth="1"
              />
            </svg>

            {/* 3 Interactive Floating Role Orbs + Center Iridescent Crystal Core */}
            <div className="relative z-10 w-full max-w-[520px] flex flex-col items-center">
              <div className="w-full grid grid-cols-3 items-start gap-2 pt-1">
                {/* LEFT ORB: Giọng Nam mặc định */}
                <div className="flex flex-col items-center text-center pt-5">
                  <button
                    type="button"
                    onClick={() => setOpenDrawer((d) => (d === "male" ? null : "male"))}
                    className={`tidal-orb-btn w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-108 ${
                      openDrawer === "male" ? "ring-2 ring-[#67e8f9]" : ""
                    }`}
                    title="Chọn giọng Nam mặc định"
                  >
                    <Mic className="w-5 h-5 text-[#f4fbff] drop-shadow-[0_0_8px_rgba(103,232,249,0.9)]" />
                  </button>
                  <span className="mt-1.5 text-[11px] font-semibold tracking-wider text-[#f4fbff] uppercase">
                    {voiceMode === "single" ? singleVoice : maleVoice}
                  </span>
                  <span className="text-[10px] text-[#bfe3f2]/90">
                    {voiceMode === "single" ? "Giọng chính" : "Nam mặc định"}
                  </span>
                </div>

                {/* CENTER ELEVATED ORB + CRYSTAL CORE: Phân Vai & Đạo Diễn */}
                <div className="flex flex-col items-center text-center relative">
                  <button
                    type="button"
                    onClick={() => setOpenDrawer((d) => (d === "cast" ? null : "cast"))}
                    className={`tidal-orb-btn w-14 h-14 sm:w-16 sm:h-16 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-108 ${
                      openDrawer === "cast" ? "ring-2 ring-[#faf0d7]" : ""
                    }`}
                    title="Mở bảng Phân Vai & Đạo Diễn đầy đủ"
                  >
                    <Users className="w-6 h-6 text-[#f4fbff] drop-shadow-[0_0_10px_rgba(255,255,255,0.95)]" />
                  </button>
                  <span className="mt-1 text-[11px] font-bold tracking-wider text-[#faf0d7] uppercase whitespace-nowrap">
                    {voiceMode === "auto_multi" ? "Đa Vai Thông Minh" : "1 Giọng Toàn Bài"}
                  </span>
                  <span className="text-[10px] text-[#a5f3fc] font-mono tabular-nums whitespace-nowrap">
                    {characters.length} vai · {EMOTION_PRESETS[selectedEmotionIdx]?.shortLabel}
                  </span>

                  {/* AI-Generated Luminous Iridescent Crystal Core floating directly below center orb */}
                  <div className="relative -mt-1 -mb-4 pointer-events-none select-none">
                    <img
                      src={SIREN_ASSETS.crystalCore}
                      alt="Lõi pha lê cộng hưởng âm thanh"
                      referrerPolicy="no-referrer"
                      className={`w-28 h-28 sm:w-36 sm:h-36 object-contain tidal-crystal-float ${
                        isGenerating ? "is-generating brightness-125" : ""
                      }`}
                      style={{
                        mixBlendMode: "screen",
                        WebkitMaskImage: "radial-gradient(circle, #000 54%, transparent 78%)",
                        maskImage: "radial-gradient(circle, #000 54%, transparent 78%)",
                      }}
                    />
                  </div>
                </div>

                {/* RIGHT ORB: Giọng Nữ mặc định */}
                <div className="flex flex-col items-center text-center pt-5">
                  <button
                    type="button"
                    onClick={() => setOpenDrawer((d) => (d === "female" ? null : "female"))}
                    className={`tidal-orb-btn w-12 h-12 sm:w-14 sm:h-14 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-108 ${
                      openDrawer === "female" ? "ring-2 ring-[#c4b5fd]" : ""
                    }`}
                    title="Chọn giọng Nữ mặc định"
                  >
                    <Sparkles className="w-5 h-5 text-[#f4fbff] drop-shadow-[0_0_8px_rgba(196,181,253,0.9)]" />
                  </button>
                  <span className="mt-1.5 text-[11px] font-semibold tracking-wider text-[#f4fbff] uppercase">
                    {femaleVoice}
                  </span>
                  <span className="text-[10px] text-[#ddd6fe]/90">Nữ mặc định</span>
                </div>
              </div>

              {/* Quick Interactive Cast & Director Strip directly above Editor */}
              <div className="relative z-20 mt-1 flex flex-wrap items-center justify-center gap-1.5">
                {characters.map((char) => {
                  const isSelected = selectedCharKey === char.key;
                  const isNarrator = char.roleType === "narrator";
                  const isFemale = char.gender === "female";
                  return (
                    <button
                      key={char.key}
                      type="button"
                      onClick={() => {
                        setSelectedCharKey(isSelected ? null : char.key);
                        setOpenDrawer(null);
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] backdrop-blur-md transition-all cursor-pointer whitespace-nowrap ${
                        isSelected
                          ? "bg-[#0e3957]/90 border-[#67e8f9] text-[#f4fbff] shadow-[0_0_12px_rgba(103,232,249,0.4)]"
                          : "bg-[#0a2940]/65 border-[rgba(165,243,252,0.28)] text-[#e2f5ff] hover:border-[#67e8f9]/70"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                          isNarrator
                            ? "bg-[#67e8f9]"
                            : isFemale
                            ? "bg-[#c4b5fd]"
                            : "bg-[#fde68a]"
                        }`}
                      />
                      <span className="font-medium max-w-[90px] truncate">
                        {isNarrator ? "Dẫn chuyện" : char.name}
                      </span>
                      <span className="font-mono text-[10px] text-[#a5f3fc]">· {char.voiceName}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setSelectedCharKey(null);
                    setOpenDrawer((d) => (d === "add_role" ? null : "add_role"));
                  }}
                  className="siren-tag inline-flex items-center gap-1 cursor-pointer hover:brightness-115 whitespace-nowrap"
                >
                  <Plus className="w-3 h-3" />
                  Thêm vai
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setSelectedCharKey(null);
                    setOpenDrawer((d) => (d === "director" ? null : "director"));
                  }}
                  className="siren-tag siren-tag--gold inline-flex items-center gap-1 cursor-pointer hover:brightness-115 whitespace-nowrap"
                >
                  <Settings2 className="w-3 h-3" />
                  Đạo diễn
                </button>
              </div>
            </div>

            {/* ===== INLINE FROSTED POPOVERS (NEVER HIDE EDITOR OR DARKEN BG) ===== */}
            {openDrawer === "male" && (
              <div className="relative z-30 mt-2 w-full max-w-[540px] tidal-glass-box p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#a5f3fc]">
                    {voiceMode === "single"
                      ? "Chọn giọng đọc chính toàn bài"
                      : "Chọn giọng Nam mặc định"}
                  </span>
                  <button
                    type="button"
                    onClick={() => setOpenDrawer(null)}
                    className="text-[11px] text-[#bfe3f2] hover:text-white cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {VOICE_CATALOG.filter(
                    (v) => voiceMode === "single" || v.gender === "male"
                  ).map((v) => {
                    const active =
                      (voiceMode === "single" ? singleVoice : maleVoice) === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          if (voiceMode === "single") onChangeSingleVoice(v.id);
                          else onChangeMaleVoice(v.id);
                          setOpenDrawer(null);
                        }}
                        className={`text-left px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? "bg-[#67e8f9]/25 border-[#67e8f9] text-[#f4fbff]"
                            : "bg-[#09253b]/70 border-[rgba(165,243,252,0.2)] text-[#bfe3f2] hover:text-white"
                        }`}
                      >
                        <div className="font-semibold text-[11px]">{v.name}</div>
                        <div className="text-[10px] opacity-80 truncate">{v.sirenTitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {openDrawer === "female" && (
              <div className="relative z-30 mt-2 w-full max-w-[540px] tidal-glass-box p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[#ddd6fe]">Chọn giọng Nữ mặc định</span>
                  <button
                    type="button"
                    onClick={() => setOpenDrawer(null)}
                    className="text-[11px] text-[#bfe3f2] hover:text-white cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                  {VOICE_CATALOG.filter((v) => v.gender === "female").map((v) => {
                    const active = femaleVoice === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          onChangeFemaleVoice(v.id);
                          setOpenDrawer(null);
                        }}
                        className={`text-left px-2.5 py-1.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? "bg-[#c4b5fd]/25 border-[#c4b5fd] text-[#f4fbff]"
                            : "bg-[#09253b]/70 border-[rgba(165,243,252,0.2)] text-[#bfe3f2] hover:text-white"
                        }`}
                      >
                        <div className="font-semibold text-[11px]">{v.name}</div>
                        <div className="text-[10px] opacity-80 truncate">{v.sirenTitle}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {openDrawer === "cast" && (
              <div className="relative z-30 mt-2 w-full tidal-glass-box p-3.5 space-y-3 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[rgba(165,243,252,0.2)]">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-[#67e8f9]" />
                    <span className="font-display text-sm font-semibold uppercase tracking-wider text-[#f4fbff]">
                      Phân Vai Nhân Vật ({characters.length}) · ~{Math.max(1, estimatedApiCalls)} API
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <div className="inline-flex rounded-lg bg-[#09253b] p-0.5 border border-[rgba(165,243,252,0.25)]">
                      <button
                        type="button"
                        onClick={() => onChangeVoiceMode("auto_multi")}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                          voiceMode === "auto_multi"
                            ? "bg-[#67e8f9]/25 text-[#f4fbff]"
                            : "text-[#bfe3f2]"
                        }`}
                      >
                        Đa vai
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeVoiceMode("single")}
                        className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                          voiceMode === "single"
                            ? "bg-[#c4b5fd]/25 text-[#f4fbff]"
                            : "text-[#bfe3f2]"
                        }`}
                      >
                        1 Giọng
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => setOpenDrawer(null)}
                      className="text-[11px] text-[#bfe3f2] hover:text-white cursor-pointer"
                    >
                      Đóng
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[210px] overflow-y-auto pr-1">
                  {characters.map((char, idx) => {
                    const isNarrator = char.roleType === "narrator";
                    const isFemale = char.gender === "female";
                    const tone = isNarrator ? "teal" : isFemale ? "amethyst" : "emerald";
                    return (
                      <div
                        key={char.key}
                        className="rounded-xl bg-[#09253b]/75 border border-[rgba(165,243,252,0.22)] px-2.5 py-2 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="font-semibold text-[#f4fbff] truncate">
                              {isNarrator ? "Người dẫn chuyện" : char.name}
                            </span>
                            <span className="text-[10px] font-mono text-[#a5f3fc]">
                              ({char.lineCount} câu)
                            </span>
                          </div>
                          <MiniSirenWave tone={tone} seed={idx + 2} />
                        </div>

                        <div className="flex items-center gap-1.5">
                          <select
                            aria-label={`Chọn giọng cho ${char.name}`}
                            value={char.voiceName}
                            onChange={(e) =>
                              onAssignCharacterVoice(char.key, e.target.value as VoiceId)
                            }
                            className="flex-1 min-w-0 px-2 py-1 rounded-lg bg-[#071d2e] border border-[rgba(165,243,252,0.25)] text-[11px] text-[#f4fbff] cursor-pointer"
                          >
                            {VOICE_CATALOG.map((v) => (
                              <option key={v.id} value={v.id} className="bg-[#082236]">
                                {v.name} ({v.sirenTitle})
                              </option>
                            ))}
                          </select>
                          {!isNarrator && (
                            <button
                              type="button"
                              onClick={() =>
                                onToggleCharacterGender(char.key, isFemale ? "male" : "female")
                              }
                              className={`px-2 py-1 rounded-lg text-[10.5px] font-semibold border cursor-pointer ${
                                isFemale
                                  ? "bg-[#c4b5fd]/20 border-[#c4b5fd]/50 text-[#ddd6fe]"
                                  : "bg-[#67e8f9]/20 border-[#67e8f9]/50 text-[#a5f3fc]"
                              }`}
                            >
                              {isFemale ? "Nữ" : "Nam"}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedCharKey && activeCharacter && !openDrawer && (
              <div className="relative z-30 mt-2 w-full max-w-[540px] tidal-glass-box px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-[#67e8f9] shrink-0" />
                  <span className="font-semibold text-[#f4fbff] truncate">
                    {activeCharacter.roleType === "narrator"
                      ? "Người dẫn chuyện"
                      : activeCharacter.name}
                  </span>
                  <span className="text-[10.5px] font-mono text-[#a5f3fc]">
                    ({activeCharacter.lineCount} câu)
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <select
                    aria-label={`Chọn giọng cho ${activeCharacter.name}`}
                    value={activeCharacter.voiceName}
                    onChange={(e) =>
                      onAssignCharacterVoice(activeCharacter.key, e.target.value as VoiceId)
                    }
                    className="px-2 py-1 rounded-lg bg-[#071d2e] border border-[rgba(165,243,252,0.3)] text-[11px] text-[#f4fbff] cursor-pointer"
                  >
                    {VOICE_CATALOG.map((v) => (
                      <option key={v.id} value={v.id} className="bg-[#082236]">
                        {v.name} ({v.sirenTitle})
                      </option>
                    ))}
                  </select>
                  {activeCharacter.roleType !== "narrator" && (
                    <button
                      type="button"
                      onClick={() =>
                        onToggleCharacterGender(
                          activeCharacter.key,
                          activeCharacter.gender === "female" ? "male" : "female"
                        )
                      }
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold border cursor-pointer ${
                        activeCharacter.gender === "female"
                          ? "bg-[#c4b5fd]/20 border-[#c4b5fd]/50 text-[#ddd6fe]"
                          : "bg-[#67e8f9]/20 border-[#67e8f9]/50 text-[#a5f3fc]"
                      }`}
                    >
                      {activeCharacter.gender === "female" ? "Nữ" : "Nam"}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedCharKey(null)}
                    className="px-1.5 py-1 text-[11px] text-[#bfe3f2] hover:text-white cursor-pointer"
                  >
                    Đóng
                  </button>
                </div>
              </div>
            )}

            {openDrawer === "add_role" && (
              <div className="relative z-30 mt-2 w-full max-w-[540px] tidal-glass-box p-2.5 flex flex-wrap items-center gap-2 text-xs">
                <UserPlus className="w-4 h-4 text-[#67e8f9] shrink-0" />
                <input
                  type="text"
                  value={newRoleName}
                  onChange={(e) => setNewRoleName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") handleConfirmAddRole();
                    if (e.key === "Escape") setOpenDrawer(null);
                  }}
                  placeholder="Tên nhân vật mới (VD: Minh, Lan...)"
                  className="flex-1 min-w-[140px] px-2.5 py-1 rounded-lg bg-[#071d2e] border border-[rgba(165,243,252,0.28)] text-xs text-[#f4fbff] focus:outline-none focus:border-[#67e8f9]"
                  autoFocus
                />
                <div className="inline-flex rounded-lg bg-[#071d2e] p-0.5 border border-[rgba(165,243,252,0.24)]">
                  <button
                    type="button"
                    onClick={() => setNewRoleGender("male")}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                      newRoleGender === "male" ? "bg-[#67e8f9]/25 text-[#a5f3fc]" : "text-[#bfe3f2]"
                    }`}
                  >
                    Nam
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewRoleGender("female")}
                    className={`px-2 py-0.5 rounded text-[11px] font-semibold cursor-pointer ${
                      newRoleGender === "female"
                        ? "bg-[#c4b5fd]/25 text-[#ddd6fe]"
                        : "text-[#bfe3f2]"
                    }`}
                  >
                    Nữ
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleConfirmAddRole}
                  className="siren-btn-primary inline-flex items-center gap-1 px-3 py-1 text-[11px] cursor-pointer"
                >
                  <Check className="w-3 h-3" />
                  Chèn
                </button>
              </div>
            )}

            {openDrawer === "director" && (
              <div className="relative z-30 mt-2 w-full max-w-[580px] tidal-glass-box px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                <label className="inline-flex items-center gap-1.5 text-[#f4fbff] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={detectTitle}
                    onChange={(e) => onChangeDetectTitle(e.target.checked)}
                    className="accent-[#67e8f9] cursor-pointer"
                  />
                  <span>Nhận diện [Tựa đề]</span>
                </label>

                <div className="flex items-center gap-1">
                  <span className="text-[#bfe3f2]">Đọc tựa:</span>
                  <button
                    type="button"
                    disabled={!detectTitle}
                    onClick={() => onChangeTitleGender("male")}
                    className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer disabled:opacity-40 ${
                      titleGender === "male"
                        ? "bg-[#67e8f9]/25 border-[#67e8f9]/60 text-[#f4fbff]"
                        : "bg-[#071d2e] border-[rgba(165,243,252,0.2)] text-[#bfe3f2]"
                    }`}
                  >
                    Nam
                  </button>
                  <button
                    type="button"
                    disabled={!detectTitle}
                    onClick={() => onChangeTitleGender("female")}
                    className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer disabled:opacity-40 ${
                      titleGender === "female"
                        ? "bg-[#c4b5fd]/25 border-[#c4b5fd]/60 text-[#f4fbff]"
                        : "bg-[#071d2e] border-[rgba(165,243,252,0.2)] text-[#bfe3f2]"
                    }`}
                  >
                    Nữ
                  </button>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[#bfe3f2]">Nghỉ tựa:</span>
                  <select
                    aria-label="Nghỉ sau tựa đề"
                    disabled={!detectTitle}
                    value={titlePauseSec}
                    onChange={(e) => onChangeTitlePauseSec(Number(e.target.value))}
                    className="bg-[#071d2e] border border-[rgba(165,243,252,0.25)] rounded px-1.5 py-0.5 text-[11px] text-[#faf0d7] cursor-pointer disabled:opacity-40"
                  >
                    <option value={0}>0s</option>
                    <option value={1.5}>1.5s</option>
                    <option value={2.5}>2.5s</option>
                    <option value={5}>5.0s</option>
                  </select>
                </div>

                <div className="flex items-center gap-1">
                  <span className="text-[#bfe3f2]">Dẫn chuyện:</span>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeDefaultNarratorGender(
                        defaultNarratorGender === "male" ? "female" : "male"
                      )
                    }
                    className={`px-2 py-0.5 rounded text-[11px] border cursor-pointer ${
                      defaultNarratorGender === "female"
                        ? "bg-[#c4b5fd]/25 border-[#c4b5fd]/60 text-[#ddd6fe]"
                        : "bg-[#67e8f9]/25 border-[#67e8f9]/60 text-[#a5f3fc]"
                    }`}
                  >
                    {defaultNarratorGender === "female" ? "Nữ" : "Nam"}
                  </button>
                </div>

                <div className="flex items-center gap-1.5">
                  <span className="text-[#bfe3f2]">Sắc thái:</span>
                  <select
                    aria-label="Sắc thái chung"
                    value={selectedEmotionIdx}
                    onChange={(e) => onChangeEmotionIdx(Number(e.target.value))}
                    className="bg-[#071d2e] border border-[rgba(165,243,252,0.25)] rounded px-2 py-0.5 text-[11px] text-[#f4fbff] cursor-pointer"
                  >
                    {EMOTION_PRESETS.map((p, i) => (
                      <option key={p.label} value={i}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}
          </div>

          {/* CENTER FROSTED GLASS SCRIPT ORCHESTRATOR */}
          {children}
        </div>

        {/* ================= RIGHT CURVED LAVENDER/AQUA HARP ARC ================= */}
        <div className="hidden lg:flex flex-col justify-between relative min-h-[490px] py-6 select-none">
          {/* Luminous Lavender & Aqua Curved Double Arcs SVG */}
          <svg
            aria-hidden="true"
            viewBox="0 0 240 500"
            preserveAspectRatio="none"
            className="pointer-events-none absolute inset-0 w-full h-full"
          >
            <defs>
              <linearGradient id="rightArcGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#c4b5fd" stopOpacity="0.1" />
                <stop offset="22%" stopColor="#c4b5fd" stopOpacity="0.88" />
                <stop offset="50%" stopColor="#a5f3fc" stopOpacity="0.95" />
                <stop offset="78%" stopColor="#c4b5fd" stopOpacity="0.88" />
                <stop offset="100%" stopColor="#c4b5fd" stopOpacity="0.1" />
              </linearGradient>
              <filter id="violetGlow" x="-30%" y="-30%" width="160%" height="160%">
                <feGaussianBlur stdDeviation="3" result="blur" />
                <feMerge>
                  <feMergeNode in="blur" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>
            {/* Outer subtle scale arc */}
            <path
              d="M 105 28 Q 22 250 105 472"
              fill="none"
              stroke="url(#rightArcGrad)"
              strokeWidth="1.2"
              strokeDasharray="2 7"
              opacity="0.7"
            />
            {/* Primary glowing harp string */}
            <path
              d="M 78 18 Q 2 250 78 482"
              fill="none"
              stroke="url(#rightArcGrad)"
              strokeWidth="2.2"
              filter="url(#violetGlow)"
            />
            {/* Inner filament */}
            <path
              d="M 56 48 Q -6 250 56 452"
              fill="none"
              stroke="#ddd6fe"
              strokeWidth="0.9"
              opacity="0.52"
            />
            {/* Harmonic wave ripple around middle node */}
            <path
              d="M 32 250 Q 48 232 62 250 T 92 250"
              fill="none"
              stroke="#a5f3fc"
              strokeWidth="1.5"
              opacity="0.7"
            />
            {/* Droplet pearls near lower node */}
            <circle cx="58" cy="382" r="2.2" fill="#e0f2fe" opacity="0.75" />
            <circle cx="66" cy="396" r="1.6" fill="#c4b5fd" opacity="0.65" />
            <circle cx="50" cy="404" r="2" fill="#a5f3fc" opacity="0.65" />
          </svg>

          {/* Right Node 1: KHÔNG GIAN ÂM HỌC (Reverb) */}
          <div className="relative z-10 pl-8 pr-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#f3e8ff_55%,#c4b5fd_100%)] border border-white/80 shadow-[0_0_16px_#c4b5fd]"
              />
              <div className="text-right min-w-0">
                <div className="text-[10px] font-semibold tracking-[0.16em] text-[#ddd6fe] uppercase inline-flex items-center gap-1">
                  <Wand2 className="w-3 h-3" />
                  Không gian
                </div>
                <div className="font-mono text-xs font-bold text-[#f4fbff] truncate">
                  {activeAcoustic?.shortLabel || "Clean Studio"}
                </div>
              </div>
            </div>
            <select
              aria-label="Không gian âm học Reverb"
              value={acousticPreset}
              onChange={(e) => onChangeAcousticPreset(e.target.value as AcousticPresetId)}
              className="w-full px-2 py-1 rounded-lg bg-[#09253b]/85 border border-[rgba(196,181,253,0.35)] text-[11px] text-[#f4fbff] focus:outline-none focus:border-[#c4b5fd] cursor-pointer"
            >
              {(["studio", "space", "fx"] as AcousticPresetCategory[]).map((cat) => (
                <optgroup
                  key={cat}
                  label={ACOUSTIC_CATEGORY_LABELS[cat]}
                  className="bg-[#0a263c] text-[#a5f3fc]"
                >
                  {ACOUSTIC_PRESETS.filter((p) => p.category === cat).map((preset) => (
                    <option key={preset.id} value={preset.id} className="bg-[#0a263c] text-white">
                      {preset.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Right Node 2: NHẠC NỀN (Ocean Tide / BGM) */}
          <div className="relative z-10 pl-4 pr-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#dff7ff_55%,#67e8f9_100%)] border border-white/80 shadow-[0_0_16px_#67e8f9]"
              />
              <div className="text-right min-w-0">
                <div className="text-[10px] font-semibold tracking-[0.16em] text-[#a5f3fc] uppercase inline-flex items-center gap-1">
                  <Waves className="w-3 h-3" />
                  Nhạc nền
                </div>
                <div className="font-mono text-xs font-bold text-[#f4fbff] truncate">
                  {bgmId === "none"
                    ? "Không nhạc"
                    : bgmId === "custom"
                    ? customBgmName || "Nhạc riêng"
                    : activeBgmInfo?.label || "Môi trường"}
                </div>
              </div>
            </div>

            <select
              aria-label="Chọn nhạc nền hoặc âm thanh môi trường"
              value={bgmId}
              onChange={(e) => {
                const next = e.target.value as AmbientBgmId;
                onChangeBgmId(next);
                if (next === "custom" && !customBgmName) {
                  bgmFileInputRef.current?.click();
                }
              }}
              className="w-full px-2 py-1 rounded-lg bg-[#09253b]/85 border border-[rgba(165,243,252,0.35)] text-[11px] text-[#f4fbff] focus:outline-none focus:border-[#67e8f9] cursor-pointer"
            >
              <option value="none" className="bg-[#0a263c]">
                Không nhạc nền (Khô)
              </option>
              <optgroup label="Âm nhạc & Nhịp điệu" className="bg-[#0a263c] text-[#faf0d7]">
                {AMBIENT_BGM_LIBRARY.filter((b) => b.category === "music").map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#0a263c] text-white">
                    {b.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Thiên nhiên & Thời tiết" className="bg-[#0a263c] text-[#67e8f9]">
                {AMBIENT_BGM_LIBRARY.filter((b) => b.category === "nature").map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#0a263c] text-white">
                    {b.label}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Tập trung & Đời sống" className="bg-[#0a263c] text-[#c4b5fd]">
                {AMBIENT_BGM_LIBRARY.filter((b) => b.category === "focus").map((b) => (
                  <option key={b.id} value={b.id} className="bg-[#0a263c] text-white">
                    {b.label}
                  </option>
                ))}
              </optgroup>
              <option value="custom" className="bg-[#0a263c]">
                Tải file nhạc riêng...
              </option>
            </select>

            <div className="flex items-center justify-end gap-1.5">
              {bgmId !== "none" && bgmId !== "custom" && (
                <button
                  type="button"
                  onClick={toggleBgmPreview}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] cursor-pointer ${
                    isPreviewingBgm
                      ? "bg-[#67e8f9]/25 border-[#67e8f9] text-[#f4fbff]"
                      : "bg-[#09253b]/80 border-[rgba(165,243,252,0.3)] text-[#a5f3fc]"
                  }`}
                >
                  {isPreviewingBgm ? <Pause className="w-2.5 h-2.5" /> : <Play className="w-2.5 h-2.5" />}
                  {isPreviewingBgm ? "Dừng" : "Nghe thử"}
                </button>
              )}

              <input
                ref={bgmFileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) onUploadCustomBgm(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => bgmFileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#09253b]/80 hover:bg-[#103857] border border-[rgba(165,243,252,0.3)] text-[10px] text-[#bfe3f2] hover:text-white cursor-pointer"
              >
                <Upload className="w-2.5 h-2.5 text-[#67e8f9]" />
                {customBgmName ? customBgmName.slice(0, 8) : "Tải MP3"}
              </button>
            </div>
          </div>

          {/* Right Node 3: CÂN BẰNG NỀN (Volume & Ducking) */}
          <div className="relative z-10 pl-8 pr-1 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span
                aria-hidden="true"
                className="w-4 h-4 rounded-full bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#f3e8ff_55%,#c4b5fd_100%)] border border-white/80 shadow-[0_0_16px_#c4b5fd]"
              />
              <div className="text-right">
                <div className="text-[10px] font-semibold tracking-[0.16em] text-[#ddd6fe] uppercase inline-flex items-center gap-1">
                  <Volume2 className="w-3 h-3" />
                  Độ lớn nền
                </div>
                <div className="font-mono text-base font-bold text-[#f4fbff] tabular-nums">
                  {bgmId === "none" ? "0%" : `${Math.round(bgmVolume * 100)}%`}
                </div>
              </div>
            </div>
            <input
              type="range"
              aria-label="Âm lượng nhạc nền"
              disabled={bgmId === "none"}
              min={0.05}
              max={0.6}
              step={0.05}
              value={bgmVolume}
              onChange={(e) => onChangeBgmVolume(parseFloat(e.target.value))}
              className="siren-slider disabled:opacity-35"
            />
            <label className="flex items-center justify-end gap-1.5 text-[10.5px] text-[#bfe3f2] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={autoDucking}
                onChange={(e) => onChangeAutoDucking(e.target.checked)}
                className="accent-[#67e8f9] rounded cursor-pointer"
              />
              <span>Tự giảm âm khi đọc</span>
            </label>
          </div>
        </div>
      </div>

      {/* MOBILE / TABLET (< lg) COMPACT TIDAL CONTROLS ROW */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 lg:hidden pt-3">
        <div className="tidal-glass-box p-3 space-y-2 text-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#a5f3fc]">
            Điều chỉnh giọng (0 Token)
          </div>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[#bfe3f2]">Tốc độ</span>
                <span className="font-mono text-[#f4fbff]">{globalSpeed.toFixed(2)}x</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={2.0}
                step={0.05}
                value={globalSpeed}
                onChange={(e) => onChangeGlobalSpeed(parseFloat(e.target.value))}
                className="siren-slider"
              />
            </div>
            <div className="space-y-1">
              <div className="flex justify-between">
                <span className="text-[#bfe3f2]">Cao độ</span>
                <span className="font-mono text-[#f4fbff]">
                  {globalPitch > 0 ? `+${globalPitch}` : globalPitch} st
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={1}
                value={globalPitch}
                onChange={(e) => onChangeGlobalPitch(parseInt(e.target.value, 10))}
                className="siren-slider"
              />
            </div>
          </div>
        </div>

        <div className="tidal-glass-box p-3 space-y-2 text-xs">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-[#ddd6fe]">
            Không gian &amp; Nhạc nền
          </div>
          <div className="grid grid-cols-2 gap-2">
            <select
              aria-label="Không gian âm học di động"
              value={acousticPreset}
              onChange={(e) => onChangeAcousticPreset(e.target.value as AcousticPresetId)}
              className="px-2 py-1.5 rounded-lg bg-[#09253b] border border-[rgba(196,181,253,0.35)] text-[11px] text-[#f4fbff]"
            >
              {ACOUSTIC_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Nhạc nền di động"
              value={bgmId}
              onChange={(e) => onChangeBgmId(e.target.value as AmbientBgmId)}
              className="px-2 py-1.5 rounded-lg bg-[#09253b] border border-[rgba(165,243,252,0.35)] text-[11px] text-[#f4fbff]"
            >
              <option value="none">Không nhạc nền</option>
              {AMBIENT_BGM_LIBRARY.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
              <option value="custom">Nhạc riêng</option>
            </select>
          </div>
        </div>
      </div>
    </div>
  );
};
