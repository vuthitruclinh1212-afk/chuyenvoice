export type VoiceId = "Charon" | "Puck" | "Fenrir" | "Kore" | "Zephyr";

export type LanguageCode = "vi" | "en" | "zh";

export type AudioExportFormat = "wav" | "mp3";

export type ExportQualityKey = "mp3_320" | "mp3_192" | "wav_lossless";

export type VoiceSynthesisMode = "auto_multi" | "single";

export type ShadowingMuteMode = "off" | "mute_male" | "mute_female";

export type AcousticPresetId = "clean_studio" | "warm_broadcast" | "story_hall" | "phone_call";

export type StudioTab = "script" | "cast" | "master" | "history" | "voices";

export interface VoiceOption {
  id: VoiceId;
  name: string;
  label: string;
  sirenTitle: string;
  gender: "male" | "female";
  tone: string;
  description: string;
  bestFor: string;
  sampleLineVi: string;
  sampleLineEn: string;
  sampleLineZh: string;
  accentColor: "teal" | "emerald" | "amethyst" | "cyan" | "amber";
}

export interface DetectedCharacter {
  key: string;
  name: string;
  gender: "male" | "female";
  roleType: "narrator" | "character" | "title";
  voiceName: VoiceId;
  lineCount: number;
  emotionHint: string;
  sampleText: string;
}

export interface SubtitleCue {
  index: number;
  speakerName: string;
  characterKey: string;
  gender: "male" | "female";
  text: string;
  startSec: number; // Base timing at 1.0x speed
  endSec: number;   // Base timing at 1.0x speed
  isTitle?: boolean;
  muted?: boolean;
}

export interface SynthesizedChunk {
  id: string;
  kind: "speech" | "silence";
  sampleRate: number;
  durationSec: number;
  // Raw WAV bytes stored cleanly (no bloaty base64 strings kept around unnecessarily)
  wavBuffer?: ArrayBuffer;
  // Optional metadata for shadowing mute & subtitle alignment
  speakerGender?: "male" | "female" | "mixed";
  cues: SubtitleCue[];
}

export interface HistoryRecordMeta {
  id: string;
  fileName: string;
  createdAt: string;
  durationSec: number;
  characterCount: number;
  segmentCount: number;
  languages: LanguageCode[];
  globalSpeed: number;
  globalPitch: number;
  pauseBetweenMs: number;
  acousticPreset: AcousticPresetId;
  scriptPreview: string;
  charactersSummary: string[];
  waveformPeaks: number[];
  byteSize: number;
  cues?: SubtitleCue[];
}

export interface HistoryAudioRecord extends HistoryRecordMeta {
  wavBlob?: Blob;
  /** Legacy support for older IndexedDB records created before binary Blob upgrade */
  wavBase64?: string;
}

export interface AcousticPresetInfo {
  id: AcousticPresetId;
  name: string;
  shortLabel: string;
  description: string;
}

export const ACOUSTIC_PRESETS: AcousticPresetInfo[] = [
  {
    id: "clean_studio",
    name: "Phòng thu chuẩn",
    shortLabel: "Clean Studio",
    description: "Âm thanh trong trẻo nguyên bản, nén động nhẹ giúp lời thoại đều đặn và sắc nét.",
  },
  {
    id: "warm_broadcast",
    name: "Podcast ấm áp",
    shortLabel: "Warm Broadcast",
    description: "Tăng độ dày dải trầm 180Hz, cắt gắt âm gió, đậm chất phát thanh viên chuyên nghiệp.",
  },
  {
    id: "story_hall",
    name: "Kể chuyện vang nhẹ",
    shortLabel: "Story Hall",
    description: "Thêm không gian hồi âm nhẹ kiểu sảnh kịch nghệ, tăng chiều sâu cho truyện cổ tích & điện ảnh.",
  },
  {
    id: "phone_call",
    name: "Cuộc gọi điện thoại",
    shortLabel: "Phone Call",
    description: "Lọc dải tần hẹp 350Hz–3.2kHz mô phỏng hiệu ứng đàm thoại qua điện thoại chân thực.",
  },
];

export const VOICE_CATALOG: VoiceOption[] = [
  {
    id: "Charon",
    name: "Charon",
    label: "Charon · Nam trầm bí ẩn",
    sirenTitle: "Nam trầm bí ẩn",
    gender: "male",
    tone: "Trầm ấm · Đĩnh đạc",
    description: "Giọng nam dày sâu, phong thái điềm tĩnh, lý tưởng cho người dẫn chuyện và nhân vật nam chính chững chạc.",
    bestFor: "Người dẫn chuyện · Đọc tựa đề · Tài liệu",
    sampleLineVi: "Đêm thu Hà Nội se lạnh, ánh đèn vàng hắt xuống sân ga vắng lặng như giữ lại một miền ký ức.",
    sampleLineEn: "Beneath the midnight tide, the old observatory listens silently to the echoes of distant stars.",
    sampleLineZh: "夜幕降临，江南古镇的石板路上映着温暖的灯笼微光。",
    accentColor: "teal",
  },
  {
    id: "Puck",
    name: "Puck",
    label: "Puck · Nam trẻ trung",
    sirenTitle: "Nam trẻ trung",
    gender: "male",
    tone: "Tươi sáng · Xúc cảm",
    description: "Giọng nam giàu sức sống, nhịp thoại linh hoạt, thể hiện sắc thái đối thoại tự nhiên và giàu năng lượng.",
    bestFor: "Nhân vật nam chính · Podcast · Đối thoại",
    sampleLineVi: "Em vẫn nhớ lời hứa năm ấy chứ? Đã năm năm rồi kể từ ngày chúng ta rời sân ga này.",
    sampleLineEn: "Look at the screen! Those harmonic signals are repeating every fourteen seconds.",
    sampleLineZh: "这么晚了，你还在茶馆等我吗？外面的雨越下越大了。",
    accentColor: "emerald",
  },
  {
    id: "Fenrir",
    name: "Fenrir",
    label: "Fenrir · Nam uy lực",
    sirenTitle: "Nam kịch tính",
    gender: "male",
    tone: "Mạnh mẽ · Sắc nét",
    description: "Giọng nam dứt khoát, âm sắc nội lực, phù hợp với phân đoạn cao trào, trailer và nhân vật quyết đoán.",
    bestFor: "Nhân vật quyền lực · Trailer · Kịch tính",
    sampleLineVi: "Đừng chần chừ nữa. Chuyến tàu này chính là khởi đầu mới cho vận mệnh của cả hai chúng ta.",
    sampleLineEn: "Record every single frame now. Tonight changes everything we know about deep space.",
    sampleLineZh: "无论前方风浪多大，我们都绝不后退一步。",
    accentColor: "amber",
  },
  {
    id: "Kore",
    name: "Kore",
    label: "Kore · Nữ tiên cá trong trẻo",
    sirenTitle: "Nữ tiên cá trong trẻo",
    gender: "female",
    tone: "Trong trẻo · Truyền cảm",
    description: "Giọng nữ chuẩn mực, phát âm rõ ràng tinh tế, truyền tải sâu sắc mọi cung bậc từ nghẹn ngào đến rạng rỡ.",
    bestFor: "Nhân vật nữ chính · Kể chuyện · Đa ngôn ngữ",
    sampleLineVi: "Sao em quên được hả anh. Chỉ là đôi khi, cuộc sống cuốn chúng ta đi nhanh quá.",
    sampleLineEn: "Wait a second... that pattern isn't background noise. It's a structured message from the nebula.",
    sampleLineZh: "我刚泡好了今年的新茶，就想留一盏灯给你。",
    accentColor: "amethyst",
  },
  {
    id: "Zephyr",
    name: "Zephyr",
    label: "Zephyr · Nữ dịu dàng sâu lắng",
    sirenTitle: "Nữ dịu dàng sâu lắng",
    gender: "female",
    tone: "Mềm mại · Dịu êm",
    description: "Giọng nữ nhẹ nhàng, uyển chuyển như làn gió biển đêm, rất hợp với tâm sự, audiobook và đối thoại đời thường.",
    bestFor: "Nữ phụ · Sách nói · Lời thì thầm êm dịu",
    sampleLineVi: "Gió đêm ngoài cửa sổ khẽ lay, mang theo hương hoa sữa dịu nhẹ của những ngày tháng cũ.",
    sampleLineEn: "Take a slow breath and listen closely. Every quiet pause carries a story of its own.",
    sampleLineZh: "微风轻轻吹过海面，把远方的歌声带回了记忆里。",
    accentColor: "cyan",
  },
];

export const EMOTION_PRESETS: { label: string; shortLabel: string; stylePrompt: string }[] = [
  {
    label: "Tự nhiên & Truyền cảm",
    shortLabel: "Truyền cảm",
    stylePrompt: "Natural, warm, expressive",
  },
  {
    label: "Trầm lắng & Xúc động",
    shortLabel: "Xúc động",
    stylePrompt: "Soft, deeply emotional, reflective",
  },
  {
    label: "Hào hứng & Vui tươi",
    shortLabel: "Vui tươi",
    stylePrompt: "Cheerful, bright, energetic",
  },
  {
    label: "Nghiêm nghị & Quyết đoán",
    shortLabel: "Quyết đoán",
    stylePrompt: "Firm, confident, crisp",
  },
  {
    label: "Căng thẳng & Kịch tính",
    shortLabel: "Kịch tính",
    stylePrompt: "Intense, dramatic, cinematic",
  },
  {
    label: "Dịu dàng & Nghẹn ngào",
    shortLabel: "Dịu dàng",
    stylePrompt: "Gentle, tender, intimate",
  },
];

export const LANGUAGE_META: Record<LanguageCode, { name: string; nativeName: string; codeLabel: string }> = {
  vi: { name: "Tiếng Việt", nativeName: "Tiếng Việt", codeLabel: "VI" },
  en: { name: "Tiếng Anh", nativeName: "English", codeLabel: "EN" },
  zh: { name: "Tiếng Trung", nativeName: "中文", codeLabel: "ZH" },
};
