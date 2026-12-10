export type VoiceId = "Charon" | "Puck" | "Fenrir" | "Kore" | "Zephyr";

export type LanguageCode = "vi" | "en" | "zh";

export type AudioExportFormat = "wav" | "mp3";

export type AudioQualityPreset = "lossless_24k" | "mp3_320" | "mp3_192";

export interface VoiceOption {
  id: VoiceId;
  label: string;
  gender: "male" | "female";
  tone: string;
  description: string;
}

export interface ScriptCharacter {
  id: string;
  name: string;
  gender: "male" | "female";
  roleType: "narrator" | "character";
  voiceName: VoiceId;
  personaDescription: string;
  defaultSpeed: number;
  defaultPitch: number; // semitones from -6 to +6
  defaultEmotion: string;
}

export interface ScriptSegment {
  id: string;
  characterId: string;
  speakerName: string;
  text: string;
  language: LanguageCode;
  emotion: string;
  stylePrompt: string;
  speed: number; // 0.5x to 2.0x
  pitch: number; // -6 to +6 semitones
  audioBase64?: string;
  synthFingerprint?: string;
  durationSec?: number;
  status?: "idle" | "synthesizing" | "ready" | "error";
  errorMessage?: string;
}

export interface AnalyzedScriptResult {
  suggestedTitle: string;
  summary: string;
  detectedLanguages: LanguageCode[];
  characters: ScriptCharacter[];
  segments: ScriptSegment[];
}

export interface HistoryAudioRecord {
  id: string;
  fileName: string;
  createdAt: string;
  durationSec: number;
  characterCount: number;
  segmentCount: number;
  languages: LanguageCode[];
  globalSpeed: number;
  globalPitch: number;
  scriptPreview: string;
  charactersSummary: string[];
  wavBase64: string; // Stored in IndexedDB so user can replay and export as WAV or MP3 anytime
  waveformPeaks: number[];
}

export const VOICE_CATALOG: VoiceOption[] = [
  {
    id: "Charon",
    label: "Charon · Nam trầm ấm",
    gender: "male",
    tone: "Trầm ấm · Đĩnh đạc",
    description: "Giọng nam chững chạc, chiều sâu tốt, lý tưởng cho dẫn chuyện và nhân vật điềm tĩnh.",
  },
  {
    id: "Puck",
    label: "Puck · Nam trẻ trung",
    gender: "male",
    tone: "Tươi sáng · Linh hoạt",
    description: "Giọng nam giàu năng lượng, biểu cảm tự nhiên cho đối thoại đời thường và podcast.",
  },
  {
    id: "Fenrir",
    label: "Fenrir · Nam mạnh mẽ",
    gender: "male",
    tone: "Dày dặn · Kịch tính",
    description: "Giọng nam uy lực, sắc nét, phù hợp cho các phân cảnh quyết đoán hoặc cao trào.",
  },
  {
    id: "Kore",
    label: "Kore · Nữ truyền cảm",
    gender: "female",
    tone: "Trong trẻo · Sắc nét",
    description: "Giọng nữ chuẩn mực, phát âm rõ ràng, giàu cảm xúc cho cả dẫn chuyện và nữ chính.",
  },
  {
    id: "Zephyr",
    label: "Zephyr · Nữ dịu dàng",
    gender: "female",
    tone: "Mềm mại · Tự nhiên",
    description: "Giọng nữ nhẹ nhàng, sâu lắng, phù hợp với hội thoại tâm tình và kể chuyện.",
  },
];

export const EMOTION_PRESETS: { label: string; stylePrompt: string }[] = [
  {
    label: "Tự nhiên & Truyền cảm",
    stylePrompt: "Natural, warm, expressive human delivery with clear studio articulation.",
  },
  {
    label: "Hào hứng & Vui tươi",
    stylePrompt: "Enthusiastic, cheerful, bright and smiling tone with uplifting energy.",
  },
  {
    label: "Trầm lắng & Xúc động",
    stylePrompt: "Soft, deeply emotional, reflective and heartfelt tone with gentle pacing.",
  },
  {
    label: "Nghiêm nghị & Quyết đoán",
    stylePrompt: "Firm, authoritative, confident and serious tone with crisp pronunciation.",
  },
  {
    label: "Ngạc nhiên & Tò mò",
    stylePrompt: "Surprised, intrigued, curious and expressive inflection.",
  },
  {
    label: "Căng thẳng & Kịch tính",
    stylePrompt: "Intense, dramatic, urgent cinematic tone with heightened emotion.",
  },
  {
    label: "Dịu dàng & Thì thầm",
    stylePrompt: "Gentle, intimate, soft-spoken soothing delivery.",
  },
];

export const LANGUAGE_META: Record<LanguageCode, { name: string; nativeName: string; codeLabel: string }> = {
  vi: { name: "Tiếng Việt", nativeName: "Tiếng Việt", codeLabel: "VI" },
  en: { name: "Tiếng Anh", nativeName: "English", codeLabel: "EN" },
  zh: { name: "Tiếng Trung", nativeName: "中文 (普通话)", codeLabel: "ZH" },
};
