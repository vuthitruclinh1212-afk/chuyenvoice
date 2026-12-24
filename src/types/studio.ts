export type VoiceId =
  | "Charon"
  | "Puck"
  | "Fenrir"
  | "Orus"
  | "Enceladus"
  | "Alnilam"
  | "Kore"
  | "Zephyr"
  | "Aoede"
  | "Leda"
  | "Sulafat";

export type LanguageCode = "vi" | "en" | "zh";

export type AudioExportFormat = "wav" | "mp3";

export type ExportQualityKey = "mp3_320" | "mp3_192" | "wav_lossless";

export type VoiceSynthesisMode = "auto_multi" | "single";

export type ShadowingMuteMode = "off" | "mute_male" | "mute_female";

export type AcousticPresetId =
  | "clean_studio"
  | "warm_broadcast"
  | "midnight_radio"
  | "asmr_whisper"
  | "documentary_cinema"
  | "story_hall"
  | "cathedral_echo"
  | "abyss_cave"
  | "stage_auditorium"
  | "underwater_dream"
  | "phone_call"
  | "vintage_cassette"
  | "walkie_talkie"
  | "station_pa";

export type AcousticPresetCategory = "studio" | "space" | "fx";

export type BuiltinSfxCategory = "transition" | "life" | "drama" | "nature";

export type BuiltinSfxId =
  | "whoosh"
  | "bell_ding"
  | "page_turn"
  | "camera_shutter"
  | "clock_tick"
  | "door_knock"
  | "door_creak"
  | "footsteps"
  | "keyboard_typing"
  | "pouring_liquid"
  | "dramatic_boom"
  | "applause"
  | "record_scratch"
  | "pop_bubble"
  | "heartbeat"
  | "distant_thunder"
  | "howling_wind"
  | "wind_chimes"
  | "magic_sparkle"
  | "water_drop"
  | "door_open"
  | "bell";

export type AmbientBgmId =
  | "none"
  | "soft_music"
  | "rain"
  | "ocean"
  | "rain_window"
  | "ocean_breeze"
  | "lofi_chill"
  | "fireplace"
  | "forest_stream"
  | "soft_piano"
  | "coffee_shop"
  | "deep_pad"
  | "night_crickets"
  | "brown_white_noise"
  | "custom";

export type StudioTab = "script" | "cast" | "master" | "history" | "voices" | "studio_pro";

export type StudioProSubTab =
  | "voice_clone"
  | "voice_blend"
  | "voice_mic_sts"
  | "multitrack"
  | "passive_loop"
  | "dictation"
  | "usage_budget";

export interface CustomVoiceProfile {
  id: string;
  name: string;
  kind: "cloned" | "blended";
  gender: "male" | "female";
  baseVoice: VoiceId;
  secondaryVoice?: VoiceId;
  blendRatio?: number; // 0..100 percent of baseVoice
  pitchShiftSemitones: number;
  speedFactor: number;
  stylePrompt: string;
  summary: string;
  createdAt: string;
}

export interface MultiTrackClip {
  id: string;
  lane: "dialogue" | "sfx" | "bgm";
  label: string;
  speakerName?: string;
  startSec: number;
  trimStartSec: number;
  trimEndSec: number;
  rawDurationSec: number;
  crossfadeSec: number;
  gain: number;
  wavBuffer: ArrayBuffer;
}

export interface VoiceOption {
  id: VoiceId;
  name: string;
  label: string;
  sirenTitle: string;
  gender: "male" | "female";
  tone: string;
  description: string;
  bestFor: string;
  sampleAudioUrl: string;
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
  voiceName?: VoiceId;
  text: string;
  startSec: number; // Base timing at 1.0x speed
  endSec: number;   // Base timing at 1.0x speed
  isTitle?: boolean;
  muted?: boolean;
  postSilenceSec?: number;
  isSfx?: boolean;
  sfxId?: BuiltinSfxId;
}

export interface SynthesizedChunk {
  id: string;
  kind: "speech" | "silence" | "sfx";
  sampleRate: number;
  durationSec: number;
  // Raw WAV bytes stored cleanly (no bloaty base64 strings kept around unnecessarily)
  wavBuffer?: ArrayBuffer;
  // Optional metadata for shadowing mute & subtitle alignment
  speakerGender?: "male" | "female" | "mixed";
  sfxId?: BuiltinSfxId;
  cues: SubtitleCue[];
}

export interface HistoryStudioSettings {
  voiceMode: VoiceSynthesisMode;
  maleVoice: VoiceId;
  femaleVoice: VoiceId;
  singleVoice: VoiceId;
  selectedEmotionIdx: number;
  detectTitle: boolean;
  titleGender: "male" | "female";
  titlePauseSec: number;
  defaultNarratorGender: "male" | "female";
  characterVoiceMap: Record<string, VoiceId>;
  characterGenderMap: Record<string, "male" | "female">;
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
  scriptText?: string;
  studioSettings?: HistoryStudioSettings;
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

export interface SleepExternalTrackMeta {
  id: string;
  fileName: string;
  durationSec: number;
  byteSize: number;
  mimeType: string;
  createdAt: string;
}

export interface SleepExternalTrackRecord extends SleepExternalTrackMeta {
  audioBlob: Blob;
}


export interface AcousticPresetInfo {
  id: AcousticPresetId;
  name: string;
  shortLabel: string;
  category: AcousticPresetCategory;
  description: string;
}

export interface AcousticFineTune {
  warmthDb: number;       // -6.0 .. +8.0 dB
  clarityPct: number;     // 0 .. 100 %
  reverbDepthPct: number; // 0 .. 100 %
  masterLufs: number;     // -24.0 .. -9.0 LUFS
}

export const ACOUSTIC_PRESET_DEFAULTS: Record<AcousticPresetId, AcousticFineTune> = {
  clean_studio: { warmthDb: 0.0, clarityPct: 50, reverbDepthPct: 0, masterLufs: -14.0 },
  warm_broadcast: { warmthDb: 4.2, clarityPct: 62, reverbDepthPct: 6, masterLufs: -14.0 },
  midnight_radio: { warmthDb: 5.2, clarityPct: 48, reverbDepthPct: 16, masterLufs: -14.5 },
  asmr_whisper: { warmthDb: 2.8, clarityPct: 86, reverbDepthPct: 4, masterLufs: -16.0 },
  documentary_cinema: { warmthDb: 4.6, clarityPct: 74, reverbDepthPct: 18, masterLufs: -13.5 },
  story_hall: { warmthDb: 1.8, clarityPct: 60, reverbDepthPct: 38, masterLufs: -15.0 },
  cathedral_echo: { warmthDb: 1.4, clarityPct: 64, reverbDepthPct: 78, masterLufs: -15.5 },
  abyss_cave: { warmthDb: 4.2, clarityPct: 78, reverbDepthPct: 64, masterLufs: -14.0 },
  stage_auditorium: { warmthDb: 2.0, clarityPct: 72, reverbDepthPct: 42, masterLufs: -14.5 },
  underwater_dream: { warmthDb: 4.0, clarityPct: 26, reverbDepthPct: 68, masterLufs: -15.5 },
  phone_call: { warmthDb: -2.5, clarityPct: 66, reverbDepthPct: 4, masterLufs: -14.5 },
  vintage_cassette: { warmthDb: 3.4, clarityPct: 38, reverbDepthPct: 10, masterLufs: -15.0 },
  walkie_talkie: { warmthDb: -3.5, clarityPct: 74, reverbDepthPct: 5, masterLufs: -14.0 },
  station_pa: { warmthDb: -1.5, clarityPct: 68, reverbDepthPct: 56, masterLufs: -13.5 },
};

export const ACOUSTIC_CATEGORY_LABELS: Record<AcousticPresetCategory, string> = {
  studio: "Phòng thu & Podcast",
  space: "Điện ảnh & Không gian",
  fx: "Hiệu ứng & Giả lập",
};

export const ACOUSTIC_PRESETS: AcousticPresetInfo[] = [
  // --- Nhóm 1: Phòng thu & Podcast (5 chủ đề) ---
  {
    id: "clean_studio",
    name: "Phòng thu chuẩn",
    shortLabel: "Clean Studio",
    category: "studio",
    description: "Âm thanh trong trẻo nguyên bản, giữ nguyên độ sắc nét và trung thực của giọng đọc gốc.",
  },
  {
    id: "warm_broadcast",
    name: "Podcast ấm áp",
    shortLabel: "Warm Broadcast",
    category: "studio",
    description: "Tăng độ dày dải trầm 185Hz, cắt gắt âm gió, đậm chất phát thanh viên chuyên nghiệp.",
  },
  {
    id: "midnight_radio",
    name: "Radio Đêm Khuya",
    shortLabel: "Midnight FM",
    category: "studio",
    description: "Chất âm phát thanh FM đêm khuya ấm mượt, dày giọng và ôm tai, cực hợp tâm sự radio & truyện ngủ.",
  },
  {
    id: "asmr_whisper",
    name: "ASMR Cận Mic",
    shortLabel: "ASMR Close",
    category: "studio",
    description: "Nổi rõ chi tiết hơi thở và độ mịn dải cao như nói sát micro condenser, lý tưởng cho ASMR & lời thì thầm.",
  },
  {
    id: "documentary_cinema",
    name: "Thuyết Minh Điện Ảnh",
    shortLabel: "Cinema Trailer",
    category: "studio",
    description: "Dày lực dải trầm và nổi khối giọng đọc đầy uy quyền như lời dẫn phim tài liệu hoặc trailer chiếu rạp.",
  },

  // --- Nhóm 2: Điện ảnh & Không gian (5 chủ đề) ---
  {
    id: "story_hall",
    name: "Kể chuyện vang nhẹ",
    shortLabel: "Story Hall",
    category: "space",
    description: "Thêm không gian hồi âm gỗ ấm nhẹ kiểu sảnh kịch nghệ, tăng chiều sâu cho truyện cổ tích & sách nói.",
  },
  {
    id: "cathedral_echo",
    name: "Thánh Đường Vang Sâu",
    shortLabel: "Grand Cathedral",
    category: "space",
    description: "Không gian vòm cao ngân vang sâu lắng và trang nghiêm, hoàn hảo cho thần thoại, sử thi & lời tiên tri.",
  },
  {
    id: "abyss_cave",
    name: "Hang Động Biển Sâu",
    shortLabel: "Siren Cavern",
    category: "space",
    description: "Tiếng vọng đa tầng sâu thẳm như hang đá ngầm đại dương — bản sắc kỳ ảo dành riêng cho kịch bản Siren.",
  },
  {
    id: "stage_auditorium",
    name: "Sân Khấu Kịch Nghệ",
    shortLabel: "Theater Stage",
    category: "space",
    description: "Âm trường mở rộng của nhà hát kịch nói, giữ rõ từng chữ đối thoại cùng cảm giác diễn xuất trực tiếp.",
  },
  {
    id: "underwater_dream",
    name: "Giấc Mơ Dưới Nước",
    shortLabel: "Deep Submerged",
    category: "space",
    description: "Âm thanh chìm sâu dưới làn nước mờ ảo đầy mộng mị, rất hợp cho cảnh hồi ức, giấc mơ hoặc phân đoạn lặn biển.",
  },

  // --- Nhóm 3: Hiệu ứng & Giả lập (4 chủ đề) ---
  {
    id: "phone_call",
    name: "Cuộc gọi điện thoại",
    shortLabel: "Phone Call",
    category: "fx",
    description: "Lọc dải tần hẹp 380Hz–3.1kHz mô phỏng hiệu ứng đàm thoại qua đường dây điện thoại chân thực.",
  },
  {
    id: "vintage_cassette",
    name: "Băng Cassette Cổ Điển",
    shortLabel: "Retro Tape",
    category: "fx",
    description: "Sắc âm hoài niệm của máy băng từ thập niên 90 với độ ấm analog dịu mắt và nền nhiễu nhẹ tinh tế.",
  },
  {
    id: "walkie_talkie",
    name: "Bộ Đàm Quân Sự",
    shortLabel: "Tactical Radio",
    category: "fx",
    description: "Dải trung sắc gắt cùng độ nén và nhiễu sóng nhẹ đặc trưng của bộ đàm liên lạc trong cảnh hành động.",
  },
  {
    id: "station_pa",
    name: "Loa Phát Thanh Nhà Ga",
    shortLabel: "Station PA",
    category: "fx",
    description: "Giọng thông báo vang vọng từ hệ thống loa kèn sân ga, sân bay hoặc loa phát thanh công cộng.",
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
    sampleAudioUrl: "/voice-samples/charon.mp3",
    sampleLineVi: "Đêm thu Hà Nội se lạnh, ánh đèn vàng hắt xuống sân ga vắng lặng.",
    sampleLineEn: "Beneath the midnight tide, the old observatory listens silently to distant stars.",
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
    sampleAudioUrl: "/voice-samples/puck.mp3",
    sampleLineVi: "Em vẫn nhớ lời hứa năm ấy chứ? Đã năm năm rồi kể từ ngày ta rời sân ga này.",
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
    sampleAudioUrl: "/voice-samples/fenrir.mp3",
    sampleLineVi: "Đừng chần chừ nữa. Chuyến tàu này chính là khởi đầu mới cho cả hai chúng ta.",
    sampleLineEn: "Record every single frame now. Tonight changes everything we know about deep space.",
    sampleLineZh: "无论前方风浪多大，我们都绝不后退一步。",
    accentColor: "amber",
  },
  {
    id: "Orus",
    name: "Orus",
    label: "Orus · Nam phát thanh chuẩn mực",
    sirenTitle: "Nam phát thanh chuẩn mực",
    gender: "male",
    tone: "Dứt khoát · Chuyên nghiệp",
    description: "Chất giọng nam chắc gọn, phát âm rõ chữ và chuẩn xác, cực hợp cho bản tin, thuyết minh và video kiến thức.",
    bestFor: "Bản tin · Thuyết minh · E-learning",
    sampleAudioUrl: "/voice-samples/orus.mp3",
    sampleLineVi: "Xin chào quý vị, đây là bản tin tổng hợp những chuyển động đáng chú ý nhất trong ngày.",
    sampleLineEn: "Good evening, here is your concise briefing on today's major breakthroughs.",
    sampleLineZh: "各位观众大家好，欢迎收看今天的重点新闻播报。",
    accentColor: "cyan",
  },
  {
    id: "Enceladus",
    name: "Enceladus",
    label: "Enceladus · Nam dịu êm sâu lắng",
    sirenTitle: "Nam dịu êm sâu lắng",
    gender: "male",
    tone: "Nhẹ nhàng · Tự sự",
    description: "Giọng nam êm ái, có độ ấm và hơi thở tự nhiên, tạo cảm giác thư giãn sâu lắng khi kể chuyện đêm khuya.",
    bestFor: "Truyện đêm khuya · Thiền · Tâm sự",
    sampleAudioUrl: "/voice-samples/enceladus.mp3",
    sampleLineVi: "Hãy thở thật chậm và lắng nghe, bởi mỗi khoảng lặng đều ẩn chứa một câu chuyện.",
    sampleLineEn: "Breathe slowly and listen closely, for every quiet pause holds a story of its own.",
    sampleLineZh: "放慢呼吸静静聆听，每一段停顿都藏着温柔的故事。",
    accentColor: "teal",
  },
  {
    id: "Alnilam",
    name: "Alnilam",
    label: "Alnilam · Nam vang sáng đĩnh đạc",
    sirenTitle: "Nam vang sáng đĩnh đạc",
    gender: "male",
    tone: "Vang sáng · Tin cậy",
    description: "Giọng nam sáng rõ, trường âm rộng và truyền cảm hứng, phù hợp giới thiệu sản phẩm, khám phá và hành trình.",
    bestFor: "Giới thiệu dự án · Khám phá · MC sự kiện",
    sampleAudioUrl: "/voice-samples/alnilam.mp3",
    sampleLineVi: "Tất cả đã sẵn sàng cho hành trình khám phá những vùng biển sâu huyền bí.",
    sampleLineEn: "Everything is ready as we set sail toward uncharted horizons tonight.",
    sampleLineZh: "一切准备就绪，让我们一起开启探索未知的旅程。",
    accentColor: "emerald",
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
    sampleAudioUrl: "/voice-samples/kore.mp3",
    sampleLineVi: "Sao em quên được hả anh. Chỉ là đôi khi cuộc sống cuốn chúng ta đi nhanh quá.",
    sampleLineEn: "Wait a second... that pattern isn't background noise. It's a structured message.",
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
    sampleAudioUrl: "/voice-samples/zephyr.mp3",
    sampleLineVi: "Gió đêm ngoài cửa sổ khẽ lay, mang theo hương hoa sữa dịu nhẹ của những ngày cũ.",
    sampleLineEn: "Take a slow breath and listen closely. Every quiet pause carries a memory.",
    sampleLineZh: "微风轻轻吹过海面，把远方的歌声带回了记忆里。",
    accentColor: "cyan",
  },
  {
    id: "Aoede",
    name: "Aoede",
    label: "Aoede · Nữ du dương tự nhiên",
    sirenTitle: "Nữ du dương tự nhiên",
    gender: "female",
    tone: "Êm ái · Giàu nhạc tính",
    description: "Giọng nữ thanh thoát, ngữ điệu uyển chuyển có nhịp điệu mềm mại như lời hát, nổi bật trong lời mở đầu và truyện cổ tích.",
    bestFor: "Truyện cổ tích · Video nghệ thuật · Podcast",
    sampleAudioUrl: "/voice-samples/aoede.mp3",
    sampleLineVi: "Chào mừng bạn đến với phòng thu lồng tiếng đa vai, nơi từng câu chữ cất thành giai điệu.",
    sampleLineEn: "Welcome to our studio, where every written word comes alive as a living melody.",
    sampleLineZh: "欢迎来到多角色配音工作室，让每一句台词都化作动人的旋律。",
    accentColor: "amethyst",
  },
  {
    id: "Leda",
    name: "Leda",
    label: "Leda · Nữ tươi trẻ rạng rỡ",
    sirenTitle: "Nữ tươi trẻ rạng rỡ",
    gender: "female",
    tone: "Trẻ trung · Hào hứng",
    description: "Giọng nữ trong sáng, năng động và giàu biểu cảm vui tươi, lý tưởng cho nhân vật trẻ, hoạt hình và nội dung giải trí.",
    bestFor: "Nhân vật trẻ · Hoạt hình · Review năng động",
    sampleAudioUrl: "/voice-samples/leda.mp3",
    sampleLineVi: "Ôi nhìn kìa, ánh sáng xanh biếc dưới mặt nước đang lấp lánh như ngàn vì sao!",
    sampleLineEn: "Oh look! The glowing turquoise light beneath the waves sparkles like a thousand stars!",
    sampleLineZh: "快看呀，水面下的碧蓝光芒像千万颗星星一样闪烁着！",
    accentColor: "amber",
  },
  {
    id: "Sulafat",
    name: "Sulafat",
    label: "Sulafat · Nữ ấm áp gần gũi",
    sirenTitle: "Nữ ấm áp gần gũi",
    gender: "female",
    tone: "Ấm áp · Mộc mạc",
    description: "Giọng nữ tròn đầy, thân thiện và mang lại cảm giác an yên, rất hợp đọc tản văn, tâm sự radio và hướng dẫn nhẹ nhàng.",
    bestFor: "Radio tâm sự · Tản văn · Chăm sóc khách hàng",
    sampleAudioUrl: "/voice-samples/sulafat.mp3",
    sampleLineVi: "Một tách trà nóng giữa đêm mưa sẽ xua tan hết mọi mệt mỏi của một ngày dài.",
    sampleLineEn: "A warm cup of tea on a rainy evening washes away the tiredness of a long day.",
    sampleLineZh: "雨夜里的一杯热茶，能悄悄抚平一整天的疲惫。",
    accentColor: "emerald",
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
