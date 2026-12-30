import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Pause,
  Play,
  Plus,
  Search,
  Sparkles,
  Star,
  UserCheck,
  Users,
  X,
} from "lucide-react";
import {
  CustomVoiceProfile,
  DetectedCharacter,
  VOICE_CATALOG,
  VoiceId,
  VoiceOption,
} from "../types/studio";
import { SIREN_ASSETS } from "../assets/sirenAssets";
import { GoldDossierCorners } from "./SirenChrome";
import { loadCustomVoiceProfiles, saveCustomVoiceProfiles } from "./AdvancedVoiceStudioTab";

export type VoiceVaultCategory = "all" | "soprano" | "baritone" | "whisper" | "favorites";

interface VoicePersonaMeta {
  stageName: string;
  archetype: string;
  portraitUrl: string;
  category: "soprano" | "baritone" | "whisper";
  whisperCompatible?: boolean;
  timbreHz: string;
  resonanceLabel: string;
  tags: [string, string, string];
  bubbleAura: string;
}

const VOICE_PERSONA_META: Record<VoiceId, VoicePersonaMeta> = {
  Kore: {
    stageName: "Seraphina",
    archetype: "Celestial Alto",
    portraitUrl: SIREN_ASSETS.portraitSeraphina,
    category: "soprano",
    timbreHz: "240Hz",
    resonanceLabel: "DEEP ETHEREAL",
    tags: ["Poetic", "Warm", "Storytelling"],
    bubbleAura: "rgba(103, 232, 249, 0.55)",
  },
  Zephyr: {
    stageName: "Melisande",
    archetype: "Whisper",
    portraitUrl: SIREN_ASSETS.portraitMelisande,
    category: "whisper",
    whisperCompatible: true,
    timbreHz: "265Hz",
    resonanceLabel: "SEA-MIST VEIL",
    tags: ["Whisper", "Ethereal", "Gentle"],
    bubbleAura: "rgba(196, 181, 253, 0.52)",
  },
  Charon: {
    stageName: "Orion",
    archetype: "Deep Narrator",
    portraitUrl: SIREN_ASSETS.portraitOrion,
    category: "baritone",
    timbreHz: "192Hz",
    resonanceLabel: "ABYSSAL WARM",
    tags: ["Stoic", "Deep", "Narrator"],
    bubbleAura: "rgba(147, 197, 253, 0.45)",
  },
  Leda: {
    stageName: "Coralie",
    archetype: "Youthful",
    portraitUrl: SIREN_ASSETS.portraitCoralie,
    category: "soprano",
    timbreHz: "294Hz",
    resonanceLabel: "SUNLIT PEARL",
    tags: ["Youthful", "Bright", "Lyrical"],
    bubbleAura: "rgba(110, 231, 183, 0.5)",
  },
  Fenrir: {
    stageName: "Noctis",
    archetype: "Dramatic",
    portraitUrl: SIREN_ASSETS.portraitNoctis,
    category: "baritone",
    timbreHz: "184Hz",
    resonanceLabel: "STORM CREST",
    tags: ["Dramatic", "Fierce", "Trailer"],
    bubbleAura: "rgba(244, 114, 182, 0.48)",
  },
  Aoede: {
    stageName: "Lyra",
    archetype: "Melodic Siren",
    portraitUrl: SIREN_ASSETS.spotlightSiren,
    category: "soprano",
    whisperCompatible: true,
    timbreHz: "258Hz",
    resonanceLabel: "HARP SILK",
    tags: ["Melodic", "Poetic", "Lyrical"],
    bubbleAura: "rgba(165, 243, 252, 0.5)",
  },
  Enceladus: {
    stageName: "Caelum",
    archetype: "Velvet ASMR",
    portraitUrl: SIREN_ASSETS.castNarratorGold,
    category: "whisper",
    whisperCompatible: true,
    timbreHz: "204Hz",
    resonanceLabel: "NOCTURNAL SILK",
    tags: ["ASMR", "Calm", "Nocturnal"],
    bubbleAura: "rgba(230, 207, 155, 0.48)",
  },
  Orus: {
    stageName: "Vesper",
    archetype: "Broadcaster",
    portraitUrl: SIREN_ASSETS.castCaptainMale,
    category: "baritone",
    timbreHz: "198Hz",
    resonanceLabel: "CRYSTAL TIDE",
    tags: ["Broadcast", "Crisp", "Steadfast"],
    bubbleAura: "rgba(94, 234, 212, 0.46)",
  },
  Puck: {
    stageName: "Zephyrus",
    archetype: "Vivacious",
    portraitUrl: SIREN_ASSETS.orbGoldAstrolabe,
    category: "baritone",
    timbreHz: "228Hz",
    resonanceLabel: "TIDAL SPARK",
    tags: ["Dynamic", "Natural", "Agile"],
    bubbleAura: "rgba(251, 191, 36, 0.44)",
  },
  Alnilam: {
    stageName: "Thalassa",
    archetype: "Horizon",
    portraitUrl: SIREN_ASSETS.castSirenFemale,
    category: "baritone",
    timbreHz: "216Hz",
    resonanceLabel: "RADIANT HORIZON",
    tags: ["Resonant", "Noble", "Inspiring"],
    bubbleAura: "rgba(56, 189, 248, 0.48)",
  },
  Sulafat: {
    stageName: "Ondine",
    archetype: "Warm Hearth",
    portraitUrl: SIREN_ASSETS.castChorusViolet,
    category: "soprano",
    whisperCompatible: true,
    timbreHz: "246Hz",
    resonanceLabel: "AMBER LAGOON",
    tags: ["Warm", "Tender", "Acoustic"],
    bubbleAura: "rgba(216, 180, 254, 0.48)",
  },
};

// Order default showcase so index 2 (Kore -> Seraphina) sits centered between Orion, Melisande, Coralie, Noctis
const ORDERED_BUILT_IN_IDS: VoiceId[] = [
  "Charon",
  "Zephyr",
  "Kore",
  "Leda",
  "Fenrir",
  "Aoede",
  "Enceladus",
  "Orus",
  "Puck",
  "Alnilam",
  "Sulafat",
];

const FAVORITES_STORAGE_KEY = "voxstage_favorite_voices_v1";
const CUSTOM_QUOTES_STORAGE_KEY = "voxstage_custom_voice_quotes_v1";
const DEFAULT_FAVORITE_IDS = ["Kore", "Charon", "Zephyr"];

function loadFavoriteVoiceKeys(): string[] {
  try {
    const raw = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
    if (!raw) return DEFAULT_FAVORITE_IDS;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === "string") : DEFAULT_FAVORITE_IDS;
  } catch {
    return DEFAULT_FAVORITE_IDS;
  }
}

function saveFavoriteVoiceKeys(keys: string[]) {
  try {
    window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(keys));
  } catch {
    // ignore
  }
}

function loadCustomQuotes(): Record<string, string> {
  try {
    const raw = window.localStorage.getItem(CUSTOM_QUOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function saveCustomQuotes(map: Record<string, string>) {
  try {
    window.localStorage.setItem(CUSTOM_QUOTES_STORAGE_KEY, JSON.stringify(map));
  } catch {
    // ignore
  }
}

function formatShortTime(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

interface VaultVoiceItem {
  key: string;
  voiceId: VoiceId;
  stageName: string;
  archetype: string;
  gender: "male" | "female";
  portraitUrl: string;
  category: "soprano" | "baritone" | "whisper";
  whisperCompatible: boolean;
  timbreHz: string;
  resonanceLabel: string;
  tags: [string, string, string];
  bubbleAura: string;
  sampleAudioUrl: string;
  sampleLineVi: string;
  sampleLineEn: string;
  sampleLineZh: string;
  isCustom?: boolean;
  playbackRate?: number;
}

const MiniBubbleWave: React.FC<{ seed: number; isPlaying: boolean; isLeft?: boolean }> = ({
  seed,
  isPlaying,
  isLeft = false,
}) => {
  const bars = useMemo(() => {
    return Array.from({ length: 24 }, (_, idx) => {
      const centerDist = Math.abs(idx - 11.5) / 11.5;
      const envelope = Math.max(0.18, 1 - centerDist * centerDist);
      const harmonic = 0.45 + 0.55 * Math.abs(Math.sin((idx + 1) * 0.72 + seed * 1.15));
      return Math.round(envelope * harmonic * 100);
    });
  }, [seed]);

  return (
    <div className="flex items-center justify-center gap-[2px] h-7 px-2" aria-hidden="true">
      {bars.map((pct, idx) => {
        const isGold = isLeft ? idx > 11 : idx < 11;
        return (
          <span
            key={idx}
            className={`w-[2px] rounded-full transition-all duration-300 ${
              isPlaying ? "animate-pulse" : ""
            }`}
            style={{
              height: `${Math.max(4, Math.round((pct / 100) * (isPlaying ? 26 : 22)))}px`,
              background: isGold
                ? "linear-gradient(180deg, #fae8c1 0%, #67e8f9 100%)"
                : "linear-gradient(180deg, #a5f3fc 0%, #38bdf8 100%)",
              opacity: isPlaying ? 0.95 : 0.7,
              animationDelay: `${(idx % 6) * 80}ms`,
            }}
          />
        );
      })}
    </div>
  );
};

const AuditionCanvasWave: React.FC<{
  seed: number;
  isPlaying: boolean;
  progressRatio: number;
}> = ({ seed, isPlaying, progressRatio }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let phase = 0;

    const renderFrame = () => {
      const w = canvas.width;
      const h = canvas.height;
      const midY = h / 2;
      ctx.clearRect(0, 0, w, h);

      // Subtle golden center horizon line
      ctx.fillStyle = "rgba(230, 207, 155, 0.28)";
      ctx.fillRect(0, midY - 0.5, w, 1);

      const barCount = 34;
      const gap = w / barCount;

      for (let i = 0; i < barCount; i++) {
        const norm = i / (barCount - 1);
        const envelope = Math.sin(norm * Math.PI);
        const waveA = Math.abs(Math.sin(i * 0.58 + seed * 1.4 + phase * 0.14));
        const waveB = Math.abs(Math.cos(i * 0.94 - seed * 0.8 + phase * 0.09));
        const activeBoost = isPlaying && !prefersReduced ? 1.16 : 0.92;
        const amp = Math.max(3, (waveA * 0.65 + waveB * 0.35) * envelope * (h * 0.44) * activeBoost);

        const x = i * gap + gap * 0.25;
        const barW = Math.max(2, gap * 0.52);

        const played = norm <= progressRatio;
        const goldToAqua = ctx.createLinearGradient(0, midY - amp, 0, midY + amp);
        if (played || norm < 0.56) {
          goldToAqua.addColorStop(0, "#fef3c7");
          goldToAqua.addColorStop(0.45, "#e6cf9b");
          goldToAqua.addColorStop(0.55, "#67e8f9");
          goldToAqua.addColorStop(1, "rgba(56, 189, 248, 0.65)");
        } else {
          goldToAqua.addColorStop(0, "rgba(186, 230, 253, 0.85)");
          goldToAqua.addColorStop(0.5, "rgba(103, 232, 249, 0.82)");
          goldToAqua.addColorStop(1, "rgba(14, 116, 144, 0.55)");
        }

        ctx.fillStyle = goldToAqua;
        ctx.beginPath();
        ctx.roundRect(x, midY - amp, barW, amp * 2, barW / 2);
        ctx.fill();
      }

      if (isPlaying && !prefersReduced) {
        phase += 0.55;
        rafId = window.requestAnimationFrame(renderFrame);
      }
    };

    renderFrame();
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [seed, isPlaying, progressRatio]);

  return (
    <canvas
      ref={canvasRef}
      width={204}
      height={54}
      aria-hidden="true"
      className="w-full max-w-[192px] h-[50px] shrink-0"
    />
  );
};

export interface VoiceVaultStageProps {
  maleVoice: VoiceId;
  femaleVoice: VoiceId;
  characters?: DetectedCharacter[];
  onAssignCharacterVoice?: (charKey: string, voice: VoiceId) => void;
  onAssignDefaultMale: (v: VoiceId) => void;
  onAssignDefaultFemale: (v: VoiceId) => void;
  onOpenCastTab?: () => void;
}

export const VoiceVaultStage: React.FC<VoiceVaultStageProps> = ({
  maleVoice,
  femaleVoice,
  characters = [],
  onAssignCharacterVoice,
  onAssignDefaultMale,
  onAssignDefaultFemale,
  onOpenCastTab,
}) => {
  const [categoryFilter, setCategoryFilter] = useState<VoiceVaultCategory>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [favoriteKeys, setFavoriteKeys] = useState<string[]>(() => loadFavoriteVoiceKeys());
  const [customProfiles, setCustomProfiles] = useState<CustomVoiceProfile[]>(() =>
    loadCustomVoiceProfiles()
  );
  const [customQuotes, setCustomQuotes] = useState<Record<string, string>>(() =>
    loadCustomQuotes()
  );
  const [quoteLang, setQuoteLang] = useState<"vi" | "en" | "zh">("vi");

  // Audio playback state
  const [playingKey, setPlayingKey] = useState<string | null>(null);
  const [audioCurrentSec, setAudioCurrentSec] = useState(0);
  const [audioDurationSec, setAudioDurationSec] = useState(12);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [assignToast, setAssignToast] = useState<string | null>(null);
  const [isAssignPopoverOpen, setIsAssignPopoverOpen] = useState(false);

  // Add New Voice modal state
  const [isSaveModalOpen, setIsSaveModalOpen] = useState(false);
  const [newPersonaName, setNewPersonaName] = useState("");
  const [newArchetype, setNewArchetype] = useState("Abyssal Whisper");
  const [newBaseVoice, setNewBaseVoice] = useState<VoiceId>("Kore");
  const [newGender, setNewGender] = useState<"female" | "male">("female");
  const [newTagsInput, setNewTagsInput] = useState("Poetic, Warm, Storytelling");
  const [newSampleQuote, setNewSampleQuote] = useState(
    "Lắng nghe tiếng sóng ngầm khẽ gọi tên bạn từ sâu thẳm đại dương sao đêm."
  );

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Build unified catalog: ordered 11 studio voices + saved custom profiles
  const allVoices: VaultVoiceItem[] = useMemo(() => {
    const byId = new Map<VoiceId, VoiceOption>(VOICE_CATALOG.map((v) => [v.id, v]));
    const builtIn: VaultVoiceItem[] = ORDERED_BUILT_IN_IDS.map((id) => {
      const base = byId.get(id)!;
      const meta = VOICE_PERSONA_META[id];
      return {
        key: base.id,
        voiceId: base.id,
        stageName: meta.stageName,
        archetype: meta.archetype,
        gender: base.gender,
        portraitUrl: meta.portraitUrl,
        category: meta.category,
        whisperCompatible: Boolean(meta.whisperCompatible || meta.category === "whisper"),
        timbreHz: meta.timbreHz,
        resonanceLabel: meta.resonanceLabel,
        tags: meta.tags,
        bubbleAura: meta.bubbleAura,
        sampleAudioUrl: base.sampleAudioUrl,
        sampleLineVi: base.sampleLineVi,
        sampleLineEn: base.sampleLineEn,
        sampleLineZh: base.sampleLineZh,
      };
    });

    const customs: VaultVoiceItem[] = customProfiles.map((p) => {
      const base = byId.get(p.baseVoice) || VOICE_CATALOG[0];
      const baseMeta = VOICE_PERSONA_META[base.id];
      const parsedTags = p.stylePrompt
        .split(",")
        .map((t) => t.trim())
        .filter(Boolean);
      const tags: [string, string, string] = [
        parsedTags[0] || (p.kind === "blended" ? "Blended" : "Custom"),
        parsedTags[1] || (p.gender === "female" ? "Siren" : "Baritone"),
        parsedTags[2] || "Studio",
      ];
      return {
        key: `custom:${p.id}`,
        voiceId: p.baseVoice,
        stageName: p.name.trim() || baseMeta.stageName,
        archetype: p.summary || (p.kind === "blended" ? "Dual Harmony" : "Custom Voice"),
        gender: p.gender,
        portraitUrl: p.gender === "female" ? SIREN_ASSETS.orbPearlSilver : SIREN_ASSETS.orbVioletMist,
        category:
          /whisper|asmr|calm|thầm|nhẹ/i.test(p.stylePrompt + " " + p.summary)
            ? "whisper"
            : p.gender === "female"
            ? "soprano"
            : "baritone",
        whisperCompatible: /whisper|asmr|calm|thầm|nhẹ/i.test(p.stylePrompt + " " + p.summary),
        timbreHz: `${Math.round((p.gender === "female" ? 248 : 196) * Math.pow(2, p.pitchShiftSemitones / 12))}Hz`,
        resonanceLabel: p.kind === "blended" ? "HARMONIC BLEND" : "CUSTOM IMPRINT",
        tags,
        bubbleAura: p.gender === "female" ? "rgba(165, 243, 252, 0.52)" : "rgba(196, 181, 253, 0.5)",
        sampleAudioUrl: base.sampleAudioUrl,
        sampleLineVi: customQuotes[p.id] || base.sampleLineVi,
        sampleLineEn: base.sampleLineEn,
        sampleLineZh: base.sampleLineZh,
        isCustom: true,
        playbackRate: p.speedFactor,
      };
    });

    return [...builtIn, ...customs];
  }, [customProfiles, customQuotes]);

  // Filtered list for carousel
  const filteredVoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allVoices.filter((v) => {
      if (categoryFilter === "soprano" && v.category !== "soprano") return false;
      if (categoryFilter === "baritone" && v.category !== "baritone") return false;
      if (categoryFilter === "whisper" && !v.whisperCompatible) return false;
      if (categoryFilter === "favorites" && !favoriteKeys.includes(v.key)) return false;
      if (!q) return true;
      const haystack = `${v.stageName} ${v.archetype} ${v.voiceId} ${v.tags.join(" ")} ${v.sampleLineVi}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [allVoices, categoryFilter, favoriteKeys, searchQuery]);

  // Default to Seraphina ("Kore") centered when allVoices loads
  const [selectedKey, setSelectedKey] = useState<string>("Kore");

  useEffect(() => {
    if (filteredVoices.length === 0) return;
    if (!filteredVoices.some((v) => v.key === selectedKey)) {
      const preferred =
        filteredVoices.find((v) => v.key === "Kore") ||
        filteredVoices[Math.min(2, Math.floor(filteredVoices.length / 2))] ||
        filteredVoices[0];
      setSelectedKey(preferred.key);
    }
  }, [filteredVoices, selectedKey]);

  const activeIndex = useMemo(() => {
    if (filteredVoices.length === 0) return -1;
    const idx = filteredVoices.findIndex((v) => v.key === selectedKey);
    return idx >= 0 ? idx : 0;
  }, [filteredVoices, selectedKey]);

  const activeVoice = activeIndex >= 0 ? filteredVoices[activeIndex] : null;

  const stopAudition = () => {
    if (audioRef.current) {
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current.ontimeupdate = null;
      audioRef.current.onloadedmetadata = null;
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
      audioRef.current.load();
      audioRef.current = null;
    }
    setPlayingKey(null);
    setAudioCurrentSec(0);
  };

  useEffect(() => {
    return () => stopAudition();
  }, []);

  const handleTogglePlayVoice = async (voice: VaultVoiceItem) => {
    if (playingKey === voice.key) {
      stopAudition();
      return;
    }
    stopAudition();
    setErrorMsg(null);
    setSelectedKey(voice.key);

    try {
      const audio = new Audio(voice.sampleAudioUrl);
      if (voice.playbackRate && Number.isFinite(voice.playbackRate)) {
        audio.playbackRate = Math.min(1.4, Math.max(0.75, voice.playbackRate));
      }
      audioRef.current = audio;
      audio.onloadedmetadata = () => {
        if (Number.isFinite(audio.duration) && audio.duration > 0) {
          setAudioDurationSec(audio.duration);
        }
      };
      audio.ontimeupdate = () => {
        setAudioCurrentSec(audio.currentTime || 0);
      };
      audio.onended = () => stopAudition();
      audio.onerror = () => {
        stopAudition();
        setErrorMsg(`Không thể phát bản thu mẫu của giọng ${voice.stageName} (${voice.voiceId}).`);
      };
      await audio.play();
      setPlayingKey(voice.key);
    } catch (err: unknown) {
      stopAudition();
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Trình duyệt chặn phát âm thanh, hãy bấm lại nút Play Sample."
      );
    }
  };

  const stepCarousel = (delta: -1 | 1) => {
    if (filteredVoices.length <= 1) return;
    const nextIdx = (activeIndex + delta + filteredVoices.length) % filteredVoices.length;
    setSelectedKey(filteredVoices[nextIdx].key);
    setIsAssignPopoverOpen(false);
  };

  const toggleFavorite = (key: string) => {
    setFavoriteKeys((prev) => {
      const next = prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key];
      saveFavoriteVoiceKeys(next);
      return next;
    });
  };

  // Compute unique perspective slots (-2, -1, 0, +1, +2) without duplicates when filtered list is small
  const carouselSlots = useMemo(() => {
    const count = filteredVoices.length;
    if (count === 0 || activeIndex < 0) return [];
    const offsets =
      count >= 5
        ? [-2, -1, 0, 1, 2]
        : count === 4
        ? [-2, -1, 0, 1]
        : count === 3
        ? [-1, 0, 1]
        : count === 2
        ? [0, 1]
        : [0];

    return offsets.map((offset) => {
      const idx = (activeIndex + offset + count) % count;
      return {
        offset,
        voice: filteredVoices[idx],
        seed: idx + 1,
      };
    });
  }, [filteredVoices, activeIndex]);

  const handleSaveCustomVoice = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newPersonaName.trim();
    if (!trimmedName) return;

    const newId = `vault_${Date.now().toString(36)}`;
    const nextProfile: CustomVoiceProfile = {
      id: newId,
      name: trimmedName,
      kind: "cloned",
      gender: newGender,
      baseVoice: newBaseVoice,
      pitchShiftSemitones: 0,
      speedFactor: 1,
      stylePrompt: newTagsInput.trim() || "Poetic, Warm, Storytelling",
      summary: newArchetype.trim() || "Custom Siren Voice",
      createdAt: new Date().toISOString(),
    };

    const nextList = [nextProfile, ...customProfiles];
    setCustomProfiles(nextList);
    saveCustomVoiceProfiles(nextList);

    const trimmedQuote = newSampleQuote.trim();
    if (trimmedQuote) {
      const nextQuotes = { ...customQuotes, [newId]: trimmedQuote };
      setCustomQuotes(nextQuotes);
      saveCustomQuotes(nextQuotes);
    }

    setIsSaveModalOpen(false);
    setCategoryFilter("all");
    setSearchQuery("");
    setSelectedKey(`custom:${newId}`);
    setAssignToast(`Đã lưu giọng mới "${trimmedName}" vào Kho Giọng Ca.`);
    setNewPersonaName("");
    window.setTimeout(() => setAssignToast(null), 3200);
  };

  const triggerAssignBanner = (msg: string) => {
    setAssignToast(msg);
    setIsAssignPopoverOpen(false);
    window.setTimeout(() => setAssignToast(null), 3200);
  };

  const activeQuote = activeVoice
    ? quoteLang === "en"
      ? activeVoice.sampleLineEn
      : quoteLang === "zh"
      ? activeVoice.sampleLineZh
      : activeVoice.sampleLineVi
    : "";

  const isCenterPlaying = activeVoice ? playingKey === activeVoice.key : false;
  const activeProgressRatio =
    isCenterPlaying && audioDurationSec > 0
      ? Math.min(1, audioCurrentSec / audioDurationSec)
      : 0;

  const isAssignedAsDefault = activeVoice
    ? (activeVoice.gender === "male" && maleVoice === activeVoice.voiceId) ||
      (activeVoice.gender === "female" && femaleVoice === activeVoice.voiceId)
    : false;

  const filterTabs: { id: VoiceVaultCategory; label: string }[] = [
    { id: "all", label: "All Voices" },
    { id: "soprano", label: "Siren Soprano" },
    { id: "baritone", label: "Deep Baritone" },
    { id: "whisper", label: "Whisper / ASMR" },
    { id: "favorites", label: `Favorites${favoriteKeys.length > 0 ? ` (${favoriteKeys.length})` : ""}` },
  ];

  return (
    <section
      ref={stageRef}
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
        if (e.key === "ArrowLeft") {
          e.preventDefault();
          stepCarousel(-1);
        } else if (e.key === "ArrowRight") {
          e.preventDefault();
          stepCarousel(1);
        }
      }}
      className="relative w-full min-h-[670px] px-1 sm:px-3 pt-1 pb-10 outline-none"
    >
      {/* Subtle Astrolabe, Orbital Gold Track & Sparkling Starlight Ambient SVG Layer */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 720"
        className="pointer-events-none absolute inset-0 w-full h-full object-cover opacity-90"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <radialGradient id="vaultHalo" cx="50%" cy="42%" r="34%">
            <stop offset="0%" stopColor="rgba(103, 232, 249, 0.34)" />
            <stop offset="48%" stopColor="rgba(56, 189, 248, 0.14)" />
            <stop offset="100%" stopColor="rgba(3, 18, 32, 0)" />
          </radialGradient>
          <linearGradient id="goldArcGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="rgba(230, 207, 155, 0)" />
            <stop offset="18%" stopColor="rgba(230, 207, 155, 0.55)" />
            <stop offset="50%" stopColor="rgba(254, 243, 199, 0.85)" />
            <stop offset="82%" stopColor="rgba(230, 207, 155, 0.55)" />
            <stop offset="100%" stopColor="rgba(230, 207, 155, 0)" />
          </linearGradient>
        </defs>

        <rect width="1440" height="720" fill="url(#vaultHalo)" />

        {/* Central concentric astrolabe rings radiating behind giant pearl medallion */}
        <circle cx="720" cy="316" r="248" fill="none" stroke="rgba(246,231,196,0.22)" strokeWidth="1.1" />
        <circle
          cx="720"
          cy="316"
          r="298"
          fill="none"
          stroke="rgba(165,243,252,0.22)"
          strokeWidth="0.95"
          strokeDasharray="4 6"
        />
        <circle cx="720" cy="316" r="365" fill="none" stroke="rgba(230,207,155,0.16)" strokeWidth="0.9" />

        {/* Horizontal perspective orbital ellipses sweeping under the 5 pearl bubbles */}
        <ellipse
          cx="720"
          cy="410"
          rx="620"
          ry="96"
          fill="none"
          stroke="url(#goldArcGrad)"
          strokeWidth="1.45"
        />
        <ellipse
          cx="720"
          cy="418"
          rx="560"
          ry="82"
          fill="none"
          stroke="rgba(165, 243, 252, 0.32)"
          strokeWidth="0.9"
          strokeDasharray="3 5"
        />

        {/* Delicate constellations left & right */}
        <g stroke="rgba(246, 231, 196, 0.44)" strokeWidth="0.9" fill="#fef3c7">
          <polyline points="258,170 292,156 325,175 344,142" fill="none" />
          <circle cx="258" cy="170" r="2" />
          <circle cx="292" cy="156" r="1.5" />
          <circle cx="325" cy="175" r="1.9" />
          <circle cx="344" cy="142" r="1.4" />

          <polyline points="1080,168 1108,148 1142,160 1160,192" fill="none" />
          <circle cx="1080" cy="168" r="1.9" />
          <circle cx="1108" cy="148" r="1.5" />
          <circle cx="1142" cy="160" r="2" />
          <circle cx="1160" cy="192" r="1.4" />

          {/* Lower orbital constellation */}
          <polyline points="424,520 462,506 494,530 540,516" fill="none" />
          <circle cx="424" cy="520" r="1.8" />
          <circle cx="462" cy="506" r="2.2" />
          <circle cx="494" cy="530" r="1.6" />
          <circle cx="540" cy="516" r="1.9" />
        </g>

        {/* Sparkling 4-point diamond star flares flanking the medallion and orbital path */}
        <g fill="#fef9e7" opacity="0.88">
          <path d="M475 190 L478 200 L488 203 L478 206 L475 216 L472 206 L462 203 L472 200 Z" />
          <path d="M962 184 L965 194 L975 197 L965 200 L962 210 L959 200 L949 197 L959 194 Z" />
          <path d="M180 436 L182 444 L190 446 L182 448 L180 456 L178 448 L170 446 L178 444 Z" fill="#a5f3fc" />
          <path d="M1248 446 L1250 454 L1258 456 L1250 458 L1248 466 L1246 458 L1238 456 L1246 454 Z" fill="#a5f3fc" />
          <path d="M635 554 L638 564 L648 567 L638 570 L635 580 L632 570 L622 567 L632 564 Z" opacity="0.72" />
        </g>
      </svg>

      {/* TOP CONTROL ROW: Filter Pills Left | Compass Search Center-Right | + Save New Voice Far-Right */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-3 mb-2">
        {/* Category Filter Crystal Pills */}
        <div
          className="flex flex-wrap items-center gap-2"
          role="tablist"
          aria-label="Lọc màu giọng ca"
        >
          {filterTabs.map((tab) => {
            const active = categoryFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategoryFilter(tab.id)}
                className={`px-3.5 py-1.5 rounded-full text-xs whitespace-nowrap shrink-0 transition-all cursor-pointer border ${
                  active
                    ? "bg-gradient-to-b from-[#f9edd3] via-[#e9ce99] to-[#cea664] text-[#082235] border-[#fff6e0] font-semibold shadow-[0_0_22px_rgba(244,214,154,0.48),inset_0_1px_0_rgba(255,255,255,0.7)]"
                    : "bg-[rgba(9,35,54,0.52)] hover:bg-[rgba(16,56,84,0.72)] text-[#d4effd] border-[rgba(165,243,252,0.28)] backdrop-blur-md font-medium"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Search Input with Golden Astrolabe + Save New Voice CTA */}
        <div className="flex flex-wrap items-center gap-3 ml-auto">
          <div className="relative flex items-center">
            <span
              aria-hidden="true"
              className="relative z-10 -mr-4 w-9 h-9 rounded-full bg-[radial-gradient(circle_at_30%_30%,#fef3c7,#b58842_68%,#4b3412)] border border-[#fae6ba]/80 shadow-[0_0_16px_rgba(230,207,155,0.4)] flex items-center justify-center shrink-0"
            >
              <Compass className="w-4 h-4 text-[#071f31]" />
            </span>
            <div className="relative flex items-center">
              <Search className="w-3.5 h-3.5 text-[#a5f3fc]/75 absolute left-6 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search voice catalog..."
                aria-label="Tìm kiếm giọng ca"
                className="w-52 sm:w-64 pl-11 pr-8 py-1.5 rounded-full bg-[rgba(8,33,52,0.62)] backdrop-blur-md border border-[#e6cf9b]/40 focus:border-[#a5f3fc]/75 text-xs text-[#f0f9ff] placeholder:text-[#9dd3ea]/60 outline-none shadow-[inset_0_1px_4px_rgba(2,10,20,0.5)]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa tìm kiếm"
                  className="absolute right-2.5 text-[#9dd3ea]/75 hover:text-white cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              setNewBaseVoice(activeVoice?.voiceId || "Kore");
              setNewGender(activeVoice?.gender || "female");
              setIsSaveModalOpen(true);
            }}
            className="relative inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-gradient-to-b from-[#f9ebd0] via-[#e2c287] to-[#c79d58] text-[#082133] border border-[#fff6e0]/90 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer shadow-[0_0_24px_rgba(230,207,155,0.42),inset_0_1px_0_rgba(255,255,255,0.75)] hover:brightness-105 transition-all"
          >
            {/* Top & bottom pearl studs matching ornate Save button */}
            <span
              aria-hidden="true"
              className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[#fef9ec] border border-[#c89e57]"
            />
            <span
              aria-hidden="true"
              className="absolute -bottom-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-[#fef9ec] border border-[#c89e57]"
            />
            <Plus className="w-3.5 h-3.5" />
            <span>Save New Voice</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Banners */}
      {(errorMsg || assignToast) && (
        <div className="relative z-30 flex justify-center mt-1 mb-1">
          {errorMsg ? (
            <div className="px-4 py-1.5 rounded-full bg-rose-950/80 border border-rose-400/50 text-xs text-rose-100 backdrop-blur-md">
              {errorMsg}
            </div>
          ) : (
            <div className="px-4 py-1.5 rounded-full bg-[rgba(10,44,68,0.85)] border border-[#a5f3fc]/60 text-xs text-[#e0f9ff] backdrop-blur-md shadow-[0_0_18px_rgba(103,232,249,0.3)] flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5 text-[#5eead4]" />
              <span>{assignToast}</span>
            </div>
          )}
        </div>
      )}

      {/* MAIN 3D CAROUSEL & MIRROR-WATER STAGE */}
      {filteredVoices.length === 0 ? (
        <div className="relative z-20 flex flex-col items-center justify-center min-h-[460px] text-center gap-4">
          <div className="px-7 py-6 rounded-2xl bg-[rgba(9,35,54,0.72)] border border-[#e6cf9b]/40 backdrop-blur-xl max-w-md space-y-3">
            <Sparkles className="w-7 h-7 text-[#e6cf9b] mx-auto" />
            <h3 className="font-display text-lg text-[#f7ecd2] tracking-wide">
              Không tìm thấy giọng ca phù hợp
            </h3>
            <p className="text-xs text-[#bfe3f6]/80">
              Thử đổi bộ lọc thể loại hoặc xóa từ khóa tìm kiếm để hiển thị lại toàn bộ kho giọng ca Siren.
            </p>
            <button
              type="button"
              onClick={() => {
                setCategoryFilter("all");
                setSearchQuery("");
              }}
              className="px-4 py-1.5 rounded-full bg-gradient-to-b from-[#f8ebd2] to-[#cfa563] text-[#082133] text-xs font-semibold cursor-pointer"
            >
              Hiển thị tất cả giọng
            </button>
          </div>
        </div>
      ) : (
        <div className="relative z-10 pt-2 pb-4 lg:pb-10">
          {/* Carousel Row with Navigation Arrows */}
          <div className="relative flex items-center justify-center min-h-[410px] sm:min-h-[455px]">
            {/* Left Antique-Gold Diamond Navigation Arrow */}
            <button
              type="button"
              onClick={() => stepCarousel(-1)}
              aria-label="Giọng trước đó"
              disabled={filteredVoices.length <= 1}
              className="hidden sm:flex absolute left-0 lg:left-2 top-[43%] -translate-y-1/2 z-30 w-10 h-10 items-center justify-center cursor-pointer group disabled:opacity-30"
            >
              <span className="relative flex items-center justify-center w-8 h-8 rotate-45 rounded-[4px] bg-gradient-to-br from-[#f8ebd0] via-[#d7b272] to-[#876228] border border-[#fff4d8]/80 shadow-[0_0_16px_rgba(230,207,155,0.45)] group-hover:scale-110 transition-transform">
                <ChevronLeft className="-rotate-45 w-4 h-4 text-[#071f31]" />
              </span>
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#fef9ec] border border-[#cfa563] -ml-1 shadow-sm"
              />
            </button>

            {/* Right Antique-Gold Diamond Navigation Arrow */}
            <button
              type="button"
              onClick={() => stepCarousel(1)}
              aria-label="Giọng tiếp theo"
              disabled={filteredVoices.length <= 1}
              className="hidden sm:flex absolute right-0 lg:right-2 top-[43%] -translate-y-1/2 z-30 w-10 h-10 items-center justify-center cursor-pointer group disabled:opacity-30"
            >
              <span
                aria-hidden="true"
                className="w-2 h-2 rounded-full bg-[#fef9ec] border border-[#cfa563] -mr-1 shadow-sm"
              />
              <span className="relative flex items-center justify-center w-8 h-8 rotate-45 rounded-[4px] bg-gradient-to-br from-[#f8ebd0] via-[#d7b272] to-[#876228] border border-[#fff4d8]/80 shadow-[0_0_16px_rgba(230,207,155,0.45)] group-hover:scale-110 transition-transform">
                <ChevronRight className="-rotate-45 w-4 h-4 text-[#071f31]" />
              </span>
            </button>

            {/* Curved Perspective 5-Bubble Stage */}
            <div className="relative w-full max-w-[1260px] mx-auto flex items-center justify-center gap-2 sm:gap-4 lg:gap-6 px-2 sm:px-10">
              {carouselSlots.map(({ offset, voice, seed }) => {
                const isCenter = offset === 0;
                const isPlaying = playingKey === voice.key;
                const isFav = favoriteKeys.includes(voice.key);

                if (isCenter) {
                  const archId = `vault-arch-${voice.key.replace(/[^a-zA-Z0-9_-]/g, "")}`;
                  return (
                    <div
                      key={`center-${voice.key}`}
                      className="relative flex flex-col items-center shrink-0 z-20 mx-0 sm:mx-1"
                    >
                      {/* Curved Gold SVG Arch Title Above Giant Pearl Medallion */}
                      <svg
                        viewBox="0 0 440 100"
                        className="w-[290px] sm:w-[375px] lg:w-[430px] h-[74px] sm:h-[90px] -mb-11 sm:-mb-14 pointer-events-none select-none overflow-visible"
                      >
                        <defs>
                          <path id={archId} d="M 36 106 A 196 196 0 0 1 404 106" fill="none" />
                        </defs>
                        <text
                          className="font-display fill-[#faecca] uppercase tracking-[0.15em]"
                          style={{
                            fontSize: "18.5px",
                            filter: "drop-shadow(0 2px 12px rgba(250, 232, 192, 0.72))",
                          }}
                        >
                          <textPath href={`#${archId}`} startOffset="50%" textAnchor="middle">
                            {`${voice.stageName} — ${voice.archetype}`}
                          </textPath>
                        </text>
                      </svg>

                      {/* Giant Ornate Pearl & Gold Medallion */}
                      <div className="relative w-[268px] h-[268px] sm:w-[344px] sm:h-[344px] lg:w-[392px] lg:h-[392px] flex items-center justify-center">
                        {/* Luminous Aqua-Pearl Aura Behind Medallion */}
                        <div
                          aria-hidden="true"
                          className="absolute inset-2 rounded-full blur-2xl opacity-80 transition-all duration-500"
                          style={{
                            background: isPlaying
                              ? "radial-gradient(circle, rgba(125,245,255,0.68) 0%, rgba(246,231,196,0.34) 52%, transparent 78%)"
                              : `radial-gradient(circle, ${voice.bubbleAura} 0%, rgba(34,211,238,0.2) 56%, transparent 78%)`,
                          }}
                        />

                        {/* Inner Circular Portrait Perfectly Seated Inside Pearl Ring */}
                        <div className="relative w-[57.5%] h-[57.5%] rounded-full overflow-hidden shadow-[inset_0_0_28px_rgba(165,243,252,0.5)] ring-1 ring-[#a5f3fc]/55">
                          <img
                            src={voice.portraitUrl}
                            alt={`${voice.stageName} — ${voice.archetype}`}
                            referrerPolicy="no-referrer"
                            className={`w-full h-full object-cover object-center transition-transform duration-700 ${
                              isPlaying ? "scale-[1.06]" : "scale-[1.02]"
                            }`}
                          />
                          <div
                            aria-hidden="true"
                            className="absolute inset-0 bg-[radial-gradient(circle_at_30%_22%,rgba(255,255,255,0.25)_0%,transparent_48%)]"
                          />
                        </div>

                        {/* Bespoke AI Pearl & Coral Crescent Bezel Overlay */}
                        <img
                          src={SIREN_ASSETS.vaultPearlMedallionRing}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          style={{ mixBlendMode: "screen" }}
                          className="pointer-events-none select-none absolute inset-0 w-full h-full object-contain drop-shadow-[0_0_28px_rgba(246,231,196,0.48)]"
                        />

                        {/* Subtle Favorite Star Toggle Button on Top-Left Medallion Edge */}
                        <button
                          type="button"
                          onClick={() => toggleFavorite(voice.key)}
                          title={isFav ? "Bỏ khỏi Favorites" : "Thêm vào Favorites"}
                          aria-label={isFav ? "Bỏ khỏi yêu thích" : "Thêm vào yêu thích"}
                          className={`absolute top-6 left-6 sm:top-8 sm:left-8 z-30 w-8 h-8 rounded-full flex items-center justify-center border backdrop-blur-md cursor-pointer transition-all hover:scale-110 ${
                            isFav
                              ? "bg-[#f6e7c4]/28 border-[#fae6ba] text-[#fef08a] shadow-[0_0_16px_rgba(250,204,21,0.55)]"
                              : "bg-[#082235]/65 border-[#a5f3fc]/35 text-[#bfe3f6] hover:text-white"
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${isFav ? "fill-current" : ""}`} />
                        </button>
                      </div>

                      {/* Mirror-Water Inverted Reflection Directly Below Center Medallion */}
                      <div
                        aria-hidden="true"
                        className="pointer-events-none select-none -mt-7 w-[225px] sm:w-[300px] lg:w-[335px] h-[95px] sm:h-[125px] overflow-hidden opacity-38 blur-[1.1px]"
                        style={{
                          WebkitMaskImage:
                            "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.34) 55%, transparent 96%)",
                          maskImage:
                            "linear-gradient(to bottom, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.34) 55%, transparent 96%)",
                        }}
                      >
                        <div className="relative w-full aspect-square scale-y-[-0.8] -translate-y-6 flex items-center justify-center">
                          <div className="w-[57%] h-[57%] rounded-full overflow-hidden">
                            <img
                              src={voice.portraitUrl}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <img
                            src={SIREN_ASSETS.vaultPearlMedallionRing}
                            alt=""
                            referrerPolicy="no-referrer"
                            style={{ mixBlendMode: "screen" }}
                            className="absolute inset-0 w-full h-full object-contain"
                          />
                        </div>
                      </div>
                    </div>
                  );
                }

                // Side Perspective Pearl Bubble (-2, -1, +1, +2)
                const isOuter = Math.abs(offset) === 2;
                const isLeft = offset < 0;
                const bubbleSizeCls = isOuter
                  ? "w-[92px] h-[92px] sm:w-[112px] sm:h-[112px] lg:w-[126px] lg:h-[126px]"
                  : "w-[124px] h-[124px] sm:w-[152px] sm:h-[152px] lg:w-[170px] lg:h-[170px]";
                const arcTranslateCls = isOuter ? "-translate-y-6 sm:-translate-y-8" : "-translate-y-1";
                const outerResponsiveHide = isOuter ? "hidden md:flex" : "flex";

                return (
                  <div
                    key={`side-${offset}-${voice.key}`}
                    className={`${outerResponsiveHide} flex-col items-center shrink-0 transition-all duration-500 ${arcTranslateCls}`}
                  >
                    {/* Label Floating Above Bubble */}
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedKey(voice.key);
                        setIsAssignPopoverOpen(false);
                      }}
                      className={`mb-2 text-center cursor-pointer transition-colors ${
                        isOuter
                          ? "text-[11px] text-[#bfe3f6]/85 hover:text-white"
                          : "text-xs sm:text-[13.5px] text-[#e8f7ff] hover:text-[#fae6ba]"
                      }`}
                    >
                      <span className="font-medium tracking-wide drop-shadow-[0_1px_6px_rgba(0,0,0,0.65)]">
                        {voice.stageName} · {voice.archetype}
                      </span>
                    </button>

                    {/* Iridescent 3D Crystal Soap-Pearl Bubble Sphere + Quick Play Orb */}
                    <div className="relative group">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedKey(voice.key);
                          setIsAssignPopoverOpen(false);
                        }}
                        aria-label={`Chọn giọng ${voice.stageName}`}
                        className={`relative ${bubbleSizeCls} flex items-center justify-center rounded-full cursor-pointer transition-transform duration-300 group-hover:scale-105`}
                      >
                        {/* Ambient Bubble Aura */}
                        <span
                          aria-hidden="true"
                          className="absolute inset-2 rounded-full blur-xl opacity-80"
                          style={{
                            background: isPlaying
                              ? "radial-gradient(circle, rgba(103,232,249,0.75) 0%, transparent 72%)"
                              : `radial-gradient(circle, ${voice.bubbleAura} 0%, transparent 74%)`,
                          }}
                        />

                        {/* Inner Circular Portrait Perfectly Seated Inside Crystal Bubble Shell */}
                        <div className="relative w-[65%] h-[65%] rounded-full overflow-hidden bg-[#062033] ring-1 ring-white/30">
                          <img
                            src={voice.portraitUrl}
                            alt={`${voice.stageName} — ${voice.archetype}`}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500"
                          />
                          {/* Specular Bubble Dome Gloss */}
                          <div
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-0 rounded-full"
                            style={{
                              background:
                                "radial-gradient(ellipse 68% 42% at 32% 18%, rgba(255,255,255,0.42) 0%, rgba(255,255,255,0.06) 54%, transparent 74%)",
                            }}
                          />
                        </div>

                        {/* Bespoke Sparkling Iridescent Soap-Pearl Bubble Ring Overlay */}
                        <img
                          src={SIREN_ASSETS.vaultCrystalBubbleShell}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          style={{ mixBlendMode: "screen" }}
                          className="pointer-events-none select-none absolute inset-0 w-full h-full object-contain scale-[1.08] drop-shadow-[0_0_16px_rgba(165,243,252,0.45)]"
                        />
                      </button>

                      {/* Small Quick Play Button Pinned on Lower Bubble Rim */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleTogglePlayVoice(voice);
                        }}
                        aria-label={
                          isPlaying
                            ? `Dừng nghe thử ${voice.stageName}`
                            : `Nghe thử nhanh ${voice.stageName}`
                        }
                        title={isPlaying ? "Dừng nghe thử" : "Nghe thử nhanh (0 Token)"}
                        className={`absolute bottom-0 ${
                          isLeft ? "left-0" : "right-0"
                        } z-20 ${
                          isOuter ? "w-7 h-7" : "w-9 h-9"
                        } rounded-full flex items-center justify-center border cursor-pointer transition-all hover:scale-110 ${
                          isPlaying
                            ? "bg-gradient-to-b from-[#a5f3fc] to-[#22d3ee] text-[#052032] border-white shadow-[0_0_16px_rgba(34,211,238,0.9)]"
                            : "bg-[rgba(10,36,56,0.88)] hover:bg-[rgba(18,58,86,0.96)] text-[#f6e7c4] border-[#e6cf9b]/80 shadow-[0_4px_14px_rgba(2,10,20,0.72)]"
                        }`}
                      >
                        {isPlaying ? (
                          <Pause className="w-3.5 h-3.5 fill-current" />
                        ) : (
                          <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                        )}
                      </button>
                    </div>

                    {/* Mini Harmonic Waveform Underneath Bubble */}
                    <div className="mt-1.5">
                      <MiniBubbleWave seed={seed} isPlaying={isPlaying} isLeft={isLeft} />
                    </div>

                    {/* Inverted Blurred Mirror-Water Reflection Below Horizon */}
                    <div
                      aria-hidden="true"
                      className="pointer-events-none select-none mt-4 opacity-35 blur-[1.1px] scale-y-[-0.82]"
                      style={{
                        WebkitMaskImage:
                          "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.28) 58%, transparent 96%)",
                        maskImage:
                          "linear-gradient(to top, rgba(0,0,0,0.85) 0%, rgba(0,0,0,0.28) 58%, transparent 96%)",
                      }}
                    >
                      <div className={`relative ${bubbleSizeCls} flex items-center justify-center`}>
                        <div className="w-[65%] h-[65%] rounded-full overflow-hidden">
                          <img
                            src={voice.portraitUrl}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <img
                          src={SIREN_ASSETS.vaultCrystalBubbleShell}
                          alt=""
                          referrerPolicy="no-referrer"
                          style={{ mixBlendMode: "screen" }}
                          className="absolute inset-0 w-full h-full object-contain scale-[1.08]"
                        />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Mobile Arrow Strip */}
          {filteredVoices.length > 1 && (
            <div className="flex sm:hidden items-center justify-center gap-4 -mt-4 mb-3">
              <button
                type="button"
                onClick={() => stepCarousel(-1)}
                className="px-3.5 py-1.5 rounded-full bg-[rgba(10,36,56,0.75)] border border-[#e6cf9b]/50 text-xs text-[#f6e7c4] flex items-center gap-1 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" /> Trước
              </button>
              <span className="font-mono text-[11px] text-[#bfe3f6] tabular-nums">
                {activeIndex + 1} / {filteredVoices.length}
              </span>
              <button
                type="button"
                onClick={() => stepCarousel(1)}
                className="px-3.5 py-1.5 rounded-full bg-[rgba(10,36,56,0.75)] border border-[#e6cf9b]/50 text-xs text-[#f6e7c4] flex items-center gap-1 cursor-pointer"
              >
                Tiếp <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Subtle Orbital Timbre & Resonance Telemetry Label Along Left Arc */}
          {activeVoice && (
            <div className="hidden lg:flex items-center gap-2 text-[10.5px] font-mono tracking-[0.18em] text-[#f4e3be]/90 uppercase lg:absolute lg:left-[16%] lg:top-[488px] pointer-events-none select-none drop-shadow-[0_1px_6px_rgba(0,0,0,0.75)]">
              <span>TIMBRE: {activeVoice.timbreHz}</span>
              <span className="text-[#a5f3fc]">·</span>
              <span>RESONANCE: {activeVoice.resonanceLabel}</span>
            </div>
          )}

          {/* FLOATING SAMPLE AUDITION CARD (Anchored Bottom-Right Over Giant Medallion on Desktop) */}
          {activeVoice && (
            <div className="relative lg:absolute lg:left-[52.5%] xl:left-[53%] lg:top-[246px] z-30 mx-auto mt-3 lg:mt-0 w-full max-w-[300px] sm:max-w-[318px]">
              <div className="relative rounded-[20px] bg-[linear-gradient(160deg,rgba(12,44,68,0.68),rgba(6,24,42,0.8))] backdrop-blur-xl shadow-[0_24px_56px_rgba(1,10,20,0.72),0_0_28px_rgba(230,207,155,0.2)] px-6 pt-9 pb-8">
                {/* Bespoke Ornate Baroque Gold & Pearl Tarot Bezel Overlay */}
                <img
                  src={SIREN_ASSETS.vaultAuditionCardBezel}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  style={{ mixBlendMode: "screen" }}
                  className="pointer-events-none select-none absolute -inset-[6%] w-[112%] h-[112%] object-fill z-20 drop-shadow-[0_0_18px_rgba(230,207,155,0.45)]"
                />

                {/* Card Header */}
                <div className="relative z-10 text-center space-y-0.5">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex rounded-full bg-[#061b2c]/70 border border-[#a5f3fc]/25 p-0.5">
                      {(["vi", "en", "zh"] as const).map((lang) => (
                        <button
                          key={lang}
                          type="button"
                          onClick={() => setQuoteLang(lang)}
                          className={`px-1.5 py-0.5 rounded-full text-[9px] font-mono uppercase cursor-pointer transition-colors ${
                            quoteLang === lang
                              ? "bg-[#e6cf9b]/35 text-[#fef3c7]"
                              : "text-[#9ed0e8]/75 hover:text-white"
                          }`}
                        >
                          {lang}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={() => toggleFavorite(activeVoice.key)}
                      title={
                        favoriteKeys.includes(activeVoice.key)
                          ? "Bỏ khỏi Favorites"
                          : "Lưu vào Favorites"
                      }
                      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9.5px] border cursor-pointer transition-colors ${
                        favoriteKeys.includes(activeVoice.key)
                          ? "bg-amber-400/20 border-amber-300/60 text-amber-200"
                          : "bg-[#071f31]/65 border-[#a5f3fc]/25 text-[#bfe3f6]/80 hover:text-white"
                      }`}
                    >
                      <Star
                        className={`w-2.5 h-2.5 ${
                          favoriteKeys.includes(activeVoice.key) ? "fill-current" : ""
                        }`}
                      />
                      <span>{activeVoice.voiceId}</span>
                    </button>
                  </div>

                  <h3 className="font-display text-[19px] font-semibold tracking-[0.14em] text-[#faeacc] uppercase pt-1 drop-shadow-[0_1px_10px_rgba(246,231,196,0.45)]">
                    {activeVoice.stageName}
                  </h3>
                  <div className="font-mono text-[9.5px] tracking-[0.22em] text-[#cbe9fa]/85 uppercase">
                    {activeVoice.archetype}
                  </div>
                </div>

                {/* Italic Audition Sample Quote */}
                <p className="relative z-10 mt-2.5 text-center text-[11.5px] leading-relaxed italic text-[#e4f5ff]/92 line-clamp-3 min-h-[40px]">
                  “{activeQuote}”
                </p>

                {/* Play Sample Button + Dual-Tone Animated Waveform + Timer */}
                <div className="relative z-10 mt-3 flex items-center justify-between gap-2.5">
                  <div className="flex flex-col items-center shrink-0">
                    <button
                      type="button"
                      onClick={() => handleTogglePlayVoice(activeVoice)}
                      aria-label={isCenterPlaying ? "Dừng nghe mẫu" : "Nghe thử câu thoại mẫu"}
                      className={`w-12 h-12 rounded-full flex items-center justify-center border-2 cursor-pointer transition-all hover:scale-105 ${
                        isCenterPlaying
                          ? "bg-gradient-to-b from-[#a5f3fc] to-[#22d3ee] border-white text-[#062234] shadow-[0_0_22px_rgba(34,211,238,0.75)]"
                          : "bg-[radial-gradient(circle_at_30%_30%,#fef6df,#d9b472_68%,#8f6930)] border-[#fff6e0]/90 text-[#071e30] shadow-[0_0_20px_rgba(230,207,155,0.48)]"
                      }`}
                    >
                      {isCenterPlaying ? (
                        <Pause className="w-5 h-5 fill-current" />
                      ) : (
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      )}
                    </button>
                    <span className="mt-1 text-[10px] font-medium text-[#e6f6ff]/85 whitespace-nowrap">
                      {isCenterPlaying ? "Pause" : "Play Sample"}
                    </span>
                  </div>

                  <div className="flex-1 flex flex-col items-end min-w-0">
                    <AuditionCanvasWave
                      seed={activeIndex + 3}
                      isPlaying={isCenterPlaying}
                      progressRatio={activeProgressRatio}
                    />
                    <span className="font-mono text-[10.5px] text-[#bfe3f6]/85 tabular-nums -mt-0.5">
                      {formatShortTime(audioCurrentSec)} / {formatShortTime(audioDurationSec)}
                    </span>
                  </div>
                </div>

                {/* Temperament Tags */}
                <div className="relative z-10 mt-3 flex flex-wrap items-center justify-center gap-1.5">
                  {activeVoice.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-2.5 py-0.5 rounded-md bg-[rgba(6,25,41,0.76)] border border-[#a5f3fc]/28 text-[10.5px] text-[#d6f2ff] whitespace-nowrap"
                    >
                      {tag}
                    </span>
                  ))}
                </div>

                {/* Assign to Cast Role Button + Role Popover */}
                <div className="relative z-20 mt-3.5 flex justify-center">
                  <button
                    type="button"
                    onClick={() => setIsAssignPopoverOpen((o) => !o)}
                    className="inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full bg-gradient-to-b from-[#f9ebd0] via-[#e2c287] to-[#c79d58] text-[#082133] border border-[#fff6e0] text-xs font-semibold whitespace-nowrap cursor-pointer shadow-[0_0_24px_rgba(230,207,155,0.45),inset_0_1px_0_rgba(255,255,255,0.75)] hover:brightness-105 transition-all"
                  >
                    <UserCheck className="w-3.5 h-3.5" />
                    <span>Assign to Cast Role</span>
                  </button>

                  {isAssignPopoverOpen && (
                    <div className="absolute bottom-full mb-2.5 left-1/2 -translate-x-1/2 w-[290px] rounded-xl bg-[rgba(6,26,42,0.96)] backdrop-blur-2xl border border-[#e6cf9b]/60 shadow-[0_18px_46px_rgba(0,0,0,0.85)] p-3 space-y-2 z-40">
                      <div className="flex items-center justify-between pb-1.5 border-b border-[#a5f3fc]/20">
                        <span className="text-[11px] font-semibold text-[#f8ebd0]">
                          Gán giọng {activeVoice.stageName} ({activeVoice.voiceId})
                        </span>
                        <button
                          type="button"
                          onClick={() => setIsAssignPopoverOpen(false)}
                          className="text-[#9ed0e8] hover:text-white cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {characters.length > 0 && onAssignCharacterVoice && (
                        <div className="space-y-1 max-h-40 overflow-y-auto pr-0.5">
                          <div className="text-[10px] font-mono uppercase tracking-wider text-[#a5f3fc]/75">
                            Nhân vật trong kịch bản
                          </div>
                          {characters.map((char) => {
                            const isAssigned = char.voiceName === activeVoice.voiceId;
                            return (
                              <button
                                key={char.key}
                                type="button"
                                onClick={() => {
                                  onAssignCharacterVoice(char.key, activeVoice.voiceId);
                                  triggerAssignBanner(
                                    `Đã gán ${activeVoice.stageName} (${activeVoice.voiceId}) cho vai ${char.name}.`
                                  );
                                }}
                                className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs text-left cursor-pointer transition-colors ${
                                  isAssigned
                                    ? "bg-[#5eead4]/20 border border-[#5eead4]/50 text-[#e0f9ff]"
                                    : "bg-[#0a2d46]/70 hover:bg-[#114063] border border-transparent text-[#d6f0ff]"
                                }`}
                              >
                                <span className="truncate font-medium">{char.name}</span>
                                <span className="text-[10px] font-mono text-[#e6cf9b] shrink-0">
                                  {isAssigned ? "✓ Đang dùng" : char.voiceName}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="pt-1 border-t border-[#a5f3fc]/15 space-y-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (activeVoice.gender === "male") {
                              onAssignDefaultMale(activeVoice.voiceId);
                            } else {
                              onAssignDefaultFemale(activeVoice.voiceId);
                            }
                            triggerAssignBanner(
                              `Đã đặt ${activeVoice.stageName} (${activeVoice.voiceId}) làm Giọng ${
                                activeVoice.gender === "male" ? "Nam" : "Nữ"
                              } mặc định.`
                            );
                          }}
                          className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#e6cf9b]/15 hover:bg-[#e6cf9b]/25 border border-[#e6cf9b]/45 text-xs text-[#faeed4] cursor-pointer"
                        >
                          <span>
                            {isAssignedAsDefault
                              ? `✓ Đang là Giọng ${activeVoice.gender === "male" ? "Nam" : "Nữ"} mặc định`
                              : `Đặt làm Giọng ${activeVoice.gender === "male" ? "Nam" : "Nữ"} mặc định`}
                          </span>
                        </button>

                        {onOpenCastTab && (
                          <button
                            type="button"
                            onClick={() => {
                              setIsAssignPopoverOpen(false);
                              onOpenCastTab();
                            }}
                            className="w-full flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[#0a2d46]/60 hover:bg-[#124568] border border-[#a5f3fc]/25 text-[11px] text-[#a5f3fc] cursor-pointer"
                          >
                            <Users className="w-3 h-3" />
                            <span>Mở Bàn Dàn Diễn Viên</span>
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Subtle Mirror-Water Reflection Below Floating Sample Card */}
              <div
                aria-hidden="true"
                className="hidden lg:block pointer-events-none select-none h-14 overflow-hidden opacity-25 blur-[1.2px] mt-1 scale-y-[-0.75]"
                style={{
                  WebkitMaskImage:
                    "linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 90%)",
                  maskImage: "linear-gradient(to top, rgba(0,0,0,0.85) 0%, transparent 90%)",
                }}
              >
                <div className="rounded-2xl border border-[#e6cf9b]/50 bg-[rgba(12,45,70,0.65)] px-5 py-3 text-center">
                  <div className="inline-block px-5 py-1.5 rounded-full bg-[#e6cf9b]/70 text-[#082133] text-xs font-semibold">
                    Assign to Cast Role
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* + SAVE NEW VOICE MODAL */}
      {isSaveModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#020d17]/75 backdrop-blur-md"
          onClick={() => setIsSaveModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative w-full max-w-md rounded-2xl bg-[linear-gradient(155deg,rgba(12,44,68,0.92),rgba(6,24,40,0.96))] border border-[#e6cf9b]/55 shadow-[0_28px_72px_rgba(0,0,0,0.75)] p-6 space-y-4"
          >
            <GoldDossierCorners />

            <div className="relative z-10 flex items-center justify-between border-b border-[#a5f3fc]/20 pb-3">
              <div>
                <h3 className="font-display text-base font-semibold tracking-[0.08em] text-[#f8ebd2] uppercase">
                  Lưu Giọng Ca Mới
                </h3>
                <p className="text-[11px] text-[#bfe3f6]/80 mt-0.5">
                  Tạo hồ sơ giọng tùy chỉnh để xuất hiện ngay trên vòng ngọc bích.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsSaveModalOpen(false)}
                aria-label="Đóng hộp thoại"
                className="p-1 rounded-full text-[#bfe3f6] hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveCustomVoice} className="relative z-10 space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#d6f0ff]">Tên nhân vật / Giọng</span>
                  <input
                    type="text"
                    required
                    value={newPersonaName}
                    onChange={(e) => setNewPersonaName(e.target.value)}
                    placeholder="VD: Isolde"
                    className="w-full px-3 py-2 rounded-xl bg-[#051a2b]/85 border border-[#a5f3fc]/30 focus:border-[#e6cf9b] text-xs text-white outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#d6f0ff]">Danh hiệu màu giọng</span>
                  <input
                    type="text"
                    value={newArchetype}
                    onChange={(e) => setNewArchetype(e.target.value)}
                    placeholder="VD: Moonlit Oracle"
                    className="w-full px-3 py-2 rounded-xl bg-[#051a2b]/85 border border-[#a5f3fc]/30 focus:border-[#e6cf9b] text-xs text-white outline-none"
                  />
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="text-[11px] font-medium text-[#d6f0ff]">Chất giọng nền Studio</span>
                  <select
                    value={newBaseVoice}
                    onChange={(e) => {
                      const nextId = e.target.value as VoiceId;
                      setNewBaseVoice(nextId);
                      const found = VOICE_CATALOG.find((v) => v.id === nextId);
                      if (found) setNewGender(found.gender);
                    }}
                    className="w-full px-3 py-2 rounded-xl bg-[#051a2b] border border-[#a5f3fc]/30 text-xs text-white cursor-pointer outline-none"
                  >
                    {VOICE_CATALOG.map((v) => (
                      <option key={v.id} value={v.id} className="bg-[#061e30]">
                        {VOICE_PERSONA_META[v.id].stageName} ({v.id})
                      </option>
                    ))}
                  </select>
                </label>

                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-[#d6f0ff]">Giới tính phân vai</span>
                  <div className="flex gap-2">
                    {(["female", "male"] as const).map((g) => (
                      <button
                        key={g}
                        type="button"
                        onClick={() => setNewGender(g)}
                        className={`flex-1 py-2 rounded-xl text-xs font-semibold border cursor-pointer transition-colors ${
                          newGender === g
                            ? "bg-[#e6cf9b]/25 border-[#e6cf9b] text-[#fef3c7]"
                            : "bg-[#051a2b]/75 border-[#a5f3fc]/25 text-[#9ed0e8]"
                        }`}
                      >
                        {g === "female" ? "Nữ" : "Nam"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#d6f0ff]">
                  Thẻ tính cách (cách nhau bởi dấu phẩy)
                </span>
                <input
                  type="text"
                  value={newTagsInput}
                  onChange={(e) => setNewTagsInput(e.target.value)}
                  placeholder="Poetic, Warm, Storytelling"
                  className="w-full px-3 py-2 rounded-xl bg-[#051a2b]/85 border border-[#a5f3fc]/30 focus:border-[#e6cf9b] text-xs text-white outline-none"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-[11px] font-medium text-[#d6f0ff]">Câu thoại mẫu</span>
                <textarea
                  rows={2}
                  value={newSampleQuote}
                  onChange={(e) => setNewSampleQuote(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#051a2b]/85 border border-[#a5f3fc]/30 focus:border-[#e6cf9b] text-xs text-white outline-none resize-none"
                />
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setIsSaveModalOpen(false)}
                  className="px-4 py-2 rounded-full bg-[#061e30] border border-[#a5f3fc]/25 text-xs text-[#bfe3f6] hover:text-white cursor-pointer"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-full bg-gradient-to-b from-[#f9ebd0] via-[#e2c287] to-[#c79d58] text-[#082133] border border-[#fff6e0] text-xs font-semibold cursor-pointer shadow-[0_0_20px_rgba(230,207,155,0.45)]"
                >
                  Lưu vào Kho Giọng Ca
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
};
