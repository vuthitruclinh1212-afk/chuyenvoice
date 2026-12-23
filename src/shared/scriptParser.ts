import type {
  BuiltinSfxId,
  DetectedCharacter,
  LanguageCode,
  ShadowingMuteMode,
  VoiceId,
  VoiceSynthesisMode,
} from "../types/studio";

export const VALID_VOICES: readonly VoiceId[] = [
  "Charon",
  "Puck",
  "Fenrir",
  "Orus",
  "Enceladus",
  "Alnilam",
  "Kore",
  "Zephyr",
  "Aoede",
  "Leda",
  "Sulafat",
] as const;
const MALE_VOICE_POOL: readonly VoiceId[] = [
  "Charon",
  "Puck",
  "Fenrir",
  "Orus",
  "Enceladus",
  "Alnilam",
] as const;
const FEMALE_VOICE_POOL: readonly VoiceId[] = [
  "Kore",
  "Zephyr",
  "Aoede",
  "Leda",
  "Sulafat",
] as const;

export const SILENCE_TAG_REGEX =
  /\[(?:nghỉ|nghi|pause|silence|chờ|cho|im lặng|im lang)\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*(?:s|sec|giây|giay)?\]/gi;

export const SFX_TAG_REGEX =
  /\[(?:(?:tiếng|tieng|âm thanh|am thanh|hiệu ứng|hieu ung|sfx)\s+)?(vuốt chuyển cảnh|vuot chuyen canh|chuyển cảnh|chuyen canh|vuốt|vuot|whoosh|swoosh|ting|điểm nhấn|diem nhan|bell\s*ding|chuông|chuong|reng chuông|reng chuong|bell|chime|lật sách|lat sach|lật trang|lat trang|trang sách|trang sach|page\s*turn|page\s*flip|máy ảnh|may anh|bấm máy|bam may|chụp ảnh|chup anh|camera\s*shutter|shutter|đồng hồ|dong ho|tích tắc|tich tac|clock\s*tick(?:ing)?|tick\s*tock|gõ cửa|go cua|door\s*knock|knock|cửa kẽo kẹt|cua keo ket|kẽo kẹt|keo ket|creaking\s*door|door\s*creak|mở cửa|mo cua|door\s*open|door|bước chân|buoc chan|footsteps?|steps|gõ phím|go phim|bàn phím|ban phim|keyboard|typing|rót nước|rot nuoc|rót trà|rot tra|pouring(?:\s*liquid|\s*water|\s*tea)?|trống trầm|trong tram|kịch tính|kich tinh|dramatic\s*boom|bass\s*drop|boom|vỗ tay|vo tay|applause|clap|đĩa than|dia than|kéo đĩa|keo dia|record\s*scratch|scratch|bộp ý tưởng|bop y tuong|nảy ý tưởng|nay y tuong|bộp|bop|pop|bubble|nhịp tim|nhip tim|tim đập|tim dap|heartbeat|thump|sấm rền|sam ren|tiếng sấm|tieng sam|thunder|gió rít|gio rit|gió thổi|gio thoi|howling\s*wind|wind|chuông gió|chuong gio|wind\s*chimes?|chimes|phép thuật|phep thuat|lấp lánh|lap lanh|magic(?:\s*sparkle)?|sparkle|giọt nước|giot nuoc|văng nước|vang nuoc|water\s*drop|splash)\]/gi;

export const COMBINED_INLINE_EVENT_REGEX = new RegExp(
  `${SILENCE_TAG_REGEX.source}|${SFX_TAG_REGEX.source}`,
  "gi"
);

export const SFX_DURATION_MAP: Record<BuiltinSfxId, { label: string; durationSec: number }> = {
  whoosh: { label: "Vuốt chuyển cảnh", durationSec: 0.72 },
  bell_ding: { label: "Tiếng ting điểm nhấn", durationSec: 1.45 },
  page_turn: { label: "Lật trang sách", durationSec: 0.78 },
  camera_shutter: { label: "Bấm máy ảnh", durationSec: 0.42 },
  clock_tick: { label: "Đồng hồ tích tắc", durationSec: 2.0 },
  door_knock: { label: "Tiếng gõ cửa", durationSec: 1.15 },
  door_creak: { label: "Cửa gỗ kẽo kẹt", durationSec: 1.45 },
  footsteps: { label: "Tiếng bước chân", durationSec: 1.85 },
  keyboard_typing: { label: "Gõ bàn phím", durationSec: 1.65 },
  pouring_liquid: { label: "Rót nước / Rót trà", durationSec: 1.85 },
  dramatic_boom: { label: "Trống trầm kịch tính", durationSec: 1.9 },
  applause: { label: "Tiếng vỗ tay", durationSec: 2.2 },
  record_scratch: { label: "Kéo đĩa than", durationSec: 0.72 },
  pop_bubble: { label: "Bộp nảy ý tưởng", durationSec: 0.38 },
  heartbeat: { label: "Nhịp tim đập", durationSec: 1.95 },
  distant_thunder: { label: "Sấm rền từ xa", durationSec: 2.8 },
  howling_wind: { label: "Gió rít nhẹ", durationSec: 2.6 },
  wind_chimes: { label: "Tiếng chuông gió", durationSec: 2.3 },
  magic_sparkle: { label: "Phép thuật lấp lánh", durationSec: 1.75 },
  water_drop: { label: "Giọt nước / Văng nước", durationSec: 1.25 },
  // Legacy aliases
  door_open: { label: "Cửa gỗ kẽo kẹt", durationSec: 1.45 },
  bell: { label: "Tiếng ting điểm nhấn", durationSec: 1.45 },
};

export function resolveBuiltinSfxId(rawKeyword: string): BuiltinSfxId | null {
  const k = rawKeyword
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/\s+/g, " ")
    .trim();

  if (k.includes("chuong gio") || k.includes("wind chime") || k.includes("chimes")) return "wind_chimes";
  if (k.includes("vuot") || k.includes("chuyen canh") || k.includes("whoosh") || k.includes("swoosh")) return "whoosh";
  if (k.includes("ting") || k.includes("diem nhan") || k.includes("chuong") || k.includes("bell") || k.includes("chime")) return "bell_ding";
  if (k.includes("lat sach") || k.includes("lat trang") || k.includes("trang sach") || k.includes("page")) return "page_turn";
  if (k.includes("may anh") || k.includes("bam may") || k.includes("chup anh") || k.includes("shutter")) return "camera_shutter";
  if (k.includes("dong ho") || k.includes("tich tac") || k.includes("clock") || k.includes("tick")) return "clock_tick";
  if (k.includes("go cua") || k.includes("knock")) return "door_knock";
  if (k.includes("keo ket") || k.includes("creak") || k.includes("mo cua") || k.includes("door")) return "door_creak";
  if (k.includes("buoc chan") || k.includes("footstep") || k.includes("steps")) return "footsteps";
  if (k.includes("go phim") || k.includes("ban phim") || k.includes("keyboard") || k.includes("typing")) return "keyboard_typing";
  if (k.includes("rot nuoc") || k.includes("rot tra") || k.includes("pour")) return "pouring_liquid";
  if (k.includes("trong tram") || k.includes("kich tinh") || k.includes("boom") || k.includes("bass drop")) return "dramatic_boom";
  if (k.includes("vo tay") || k.includes("applause") || k.includes("clap")) return "applause";
  if (k.includes("dia than") || k.includes("keo dia") || k.includes("scratch")) return "record_scratch";
  if (k.includes("bop") || k.includes("y tuong") || k.includes("pop") || k.includes("bubble")) return "pop_bubble";
  if (k.includes("nhip tim") || k.includes("tim dap") || k.includes("heartbeat") || k.includes("thump")) return "heartbeat";
  if (k.includes("sam") || k.includes("thunder")) return "distant_thunder";
  if (k.includes("gio") || k.includes("wind")) return "howling_wind";
  if (k.includes("phep thuat") || k.includes("lap lanh") || k.includes("magic") || k.includes("sparkle")) return "magic_sparkle";
  if (k.includes("giot nuoc") || k.includes("vang nuoc") || k.includes("water drop") || k.includes("splash")) return "water_drop";
  return null;
}

const FEMALE_HINTS = [
  "nữ", "nu", "female", "giọng nữ", "vai nữ",
  "lan", "mai", "hương", "huong", "linh", "thảo", "thao", "hà", "ha", "ngọc", "ngoc",
  "trang", "vy", "yến", "yen", "nhung", "hạnh", "hanh", "nga", "thúy", "thuy", "ân",
  "chi", "nhi", "phương", "phuong", "trinh", "tâm", "quỳnh", "quynh", "my", "ly",
  "cô", "bà", "chị", "em gái", "mẹ", "nàng",
  "elena", "sarah", "emma", "olivia", "sophia", "anna", "alice", "mary", "lisa",
  "jessica", "rachel", "claire", "emily", "chloe", "grace", "mia", "woman", "girl", "mother", "sister",
  "苏晴", "小雨", "芳", "娜", "敏", "静", "丽", "淑", "婷", "晴", "雪", "女", "姐", "妈", "姑娘", "女士", "小姐",
];

const MALE_HINTS = [
  "nam", "male", "giọng nam", "vai nam",
  "minh", "hoàng", "hoang", "hùng", "hung", "tuấn", "tuan", "dũng", "dung",
  "hải", "hai", "long", "khang", "bảo", "bao", "quân", "quan", "đức", "duc", "thắng", "thang",
  "phong", "khoa", "huy", "tùng", "tung", "sơn", "son", "thành", "thanh", "nam", "trung",
  "anh", "ông", "chú", "bác", "cậu", "cha", "bố", "chàng",
  "alex", "david", "john", "michael", "james", "robert", "william", "daniel",
  "mark", "paul", "kevin", "ryan", "lucas", "leo", "man", "boy", "father", "brother",
  "林峰", "陈伟", "张", "伟", "强", "磊", "军", "勇", "杰", "峰", "浩", "男", "哥", "爸", "先生",
];

/**
 * Blocklist of common editorial/structural labels followed by ":" that are NOT dialogue speakers.
 * Fixes false positives like "Lưu ý: ...", "Ghi chú: ...", "Note: ...", "Ví dụ: ...".
 */
const NON_SPEAKER_PREFIXES = new Set([
  "lưu ý", "luu y", "ghi chú", "ghi chu", "chú ý", "chu y", "chú thích", "chu thich",
  "ví dụ", "vi du", "kết luận", "ket luan", "tóm tắt", "tom tat", "mở đầu", "mo dau",
  "cảnh báo", "canh bao", "gợi ý", "goi y", "nguồn", "nguon", "thời gian", "thoi gian",
  "địa điểm", "dia diem", "bối cảnh", "boi canh", "phân cảnh", "phan canh", "cảnh", "canh",
  "mục tiêu", "muc tieu", "nội dung", "noi dung", "định nghĩa", "dinh nghia",
  "câu hỏi", "cau hoi", "trả lời", "tra loi", "bước", "buoc", "phần", "phan",
  "note", "notes", "warning", "tip", "tips", "example", "examples", "summary",
  "conclusion", "context", "location", "time", "source", "scene", "setting", "important",
  "remember", "definition", "question", "answer", "step", "hint", "caution", "disclaimer",
  "注意", "提示", "备注", "例如", "总结", "背景", "时间", "地点", "场景", "结论", "说明", "警告",
]);

/**
 * Known vocal/acting stage-direction keywords inside parentheses.
 * Preserves normal inline parentheticals like "Xin chào (Hello)" or "(2025)"!
 */
const STAGE_DIRECTION_PATTERN =
  /(?:trầm|ấm|xúc động|nghẹn ngào|dịu dàng|nhẹ nhàng|thì thầm|cười|thở dài|giận|tức|vui|buồn|lo lắng|ngập ngừng|hét|quát|gằn|khóc|nhấn mạnh|kiên định|chậm rãi|nhanh|hào hứng|ngạc nhiên|tò mò|nghiêm nghị|kịch tính|lạnh lùng|mỉm cười|nức nở|run rẩy|trầm ngâm|nhỏ giọng|to giọng|giọng|whisper|sigh|laugh|smile|smiling|cry|crying|soft|softly|gentle|gently|warm|warmly|angry|angrily|sad|sadly|calm|calmly|excited|nervous|firm|firmly|dramatic|pause|quietly|slowly|tender|emotional|urgent|chuckle|gasp|shout|low voice|低声|轻声|叹气|笑|哭|激动|温柔|严肃|停顿|哽咽|愤怒|开心|悲伤|小声|大声|颤抖|冷静|坚定|缓慢)/i;

export function detectLanguageFromText(text: string): LanguageCode {
  if (/[\u4e00-\u9fff]/.test(text)) return "zh";
  if (/[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i.test(text)) {
    return "vi";
  }
  return "en";
}

export function detectLanguagesInScript(text: string): LanguageCode[] {
  const found = new Set<LanguageCode>();
  if (/[\u4e00-\u9fff]/.test(text)) found.add("zh");
  if (/[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i.test(text)) {
    found.add("vi");
  }
  if (/\b(the|and|is|are|you|we|this|that|hello|look|wait|tonight|thank)\b/i.test(text)) {
    found.add("en");
  }
  if (found.size === 0) found.add(detectLanguageFromText(text));
  return Array.from(found);
}

const COMMON_VI_PLAIN_WORDS = new Set([
  "anh", "em", "toi", "ban", "minh", "chung", "ta", "ho", "no", "ai", "gi", "nao", "sao", "dau",
  "khong", "co", "la", "ma", "nhung", "va", "hay", "hoac", "neu", "thi", "vi", "nen", "cho",
  "den", "di", "ve", "len", "xuong", "ra", "vao", "trong", "ngoai", "tren", "duoi", "sau", "truoc",
  "nay", "kia", "day", "do", "roi", "nua", "lam", "rat", "qua", "nhieu", "it", "moi", "cu",
  "nha", "nguoi", "ngay", "dem", "hom", "nay", "mai", "thoi", "gian", "con", "mot", "hai", "ba",
  "bon", "nam", "sau", "bay", "tam", "chin", "muoi", "tram", "ngan", "lan", "can", "muon", "biet",
  "nghe", "noi", "doc", "viet", "xem", "nhin", "thay", "yeu", "thuong", "nho", "quen", "buon", "vui",
  "cua", "voi", "nhu", "the", "cac", "nhung", "tung", "da", "se", "dang", "duoc", "bi", "tai",
]);

const ENGLISH_ORTHOGRAPHY_HINT =
  /(?:w|j|z|f|tion|sion|ment|ness|able|ible|ing|ous|ful|less|ght|sh|ch|th|ph|qu|ck|ee|oo|ea|ai|ay|ey|oy|[bcdfghjklmnpqrstvwxz]{3})/i;

export interface MixedLanguageAnalysis {
  primaryLang: LanguageCode;
  hasMixed: boolean;
  embeddedEnglish: string[];
  embeddedChinese: string[];
  embeddedVietnamese: string[];
  pronunciationHint: string;
}

/**
 * Detects foreign words/phrases embedded inside a sentence of another language
 * (e.g. English/Chinese terms inside Vietnamese, or Vietnamese/Chinese inside English)
 * so Gemini TTS pronounces them in authentic native accent rather than domestic phonetics.
 */
export function analyzeMixedLanguageSentence(text: string): MixedLanguageAnalysis {
  const clean = text.trim();
  const hasViDiacritics =
    /[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ]/i.test(clean);
  const cjkSpans = clean.match(/[\u4e00-\u9fff]+/g) || [];
  const totalCjkChars = cjkSpans.reduce((s, p) => s + p.length, 0);

  const primaryLang: LanguageCode = hasViDiacritics
    ? "vi"
    : totalCjkChars > clean.length * 0.35
    ? "zh"
    : "en";

  const embeddedEnglish: string[] = [];
  const embeddedChinese: string[] = [];
  const embeddedVietnamese: string[] = [];

  if (primaryLang !== "zh" && cjkSpans.length > 0) {
    for (const sp of cjkSpans) {
      if (!embeddedChinese.includes(sp)) embeddedChinese.push(sp);
    }
  }

  if (primaryLang === "vi" || primaryLang === "zh") {
    const asciiWords = clean.match(/\b[A-Za-z][A-Za-z0-9'-]{1,28}\b/g) || [];
    for (const w of asciiWords) {
      const lower = w.toLowerCase();
      if (COMMON_VI_PLAIN_WORDS.has(lower)) continue;
      const looksEnglish =
        primaryLang === "zh" ||
        w.length >= 4 && (ENGLISH_ORTHOGRAPHY_HINT.test(w) || /^[A-Z]{2,}$/.test(w)) ||
        /\b(ai|app|web|api|ok|ceo|hr|ui|ux|cpu|gpu|ram|pdf|mp3|wav|tts|pro|vip|hot|fit|set|mix)\b/i.test(w);
      if (looksEnglish && !embeddedEnglish.includes(w)) {
        embeddedEnglish.push(w);
      }
    }
  }

  if (primaryLang === "en" && hasViDiacritics) {
    const viWords =
      clean.match(
        /\b[A-Za-zÀ-ỹ]*[ăâđêôơưàáạảãầấậẩẫằắặẳẵèéẹẻẽềếệểễìíịỉĩòóọỏõồốộổỗờớợởỡùúụủũừứựửữỳýỵỷỹ][A-Za-zÀ-ỹ]*\b/gi
      ) || [];
    for (const w of viWords) {
      if (!embeddedVietnamese.includes(w)) embeddedVietnamese.push(w);
    }
  }

  const hintParts: string[] = [];
  if (embeddedEnglish.length > 0) {
    hintParts.push(`native English accent for: ${embeddedEnglish.slice(0, 4).join(", ")}`);
  }
  if (embeddedChinese.length > 0) {
    hintParts.push(`native Mandarin for: ${embeddedChinese.slice(0, 3).join(", ")}`);
  }
  if (embeddedVietnamese.length > 0) {
    hintParts.push(`native Vietnamese for: ${embeddedVietnamese.slice(0, 4).join(", ")}`);
  }

  return {
    primaryLang,
    hasMixed: hintParts.length > 0,
    embeddedEnglish,
    embeddedChinese,
    embeddedVietnamese,
    pronunciationHint: hintParts.join("; "),
  };
}

/**
 * Splits ultra-long text cleanly at sentence -> clause -> word boundaries so no turn ever overflows API character limits.
 */
export function splitLongTextAtBoundaries(text: string, maxChars: number): string[] {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length <= maxChars) return trimmed ? [trimmed] : [];

  const sentences = trimmed.match(/[^.!?。！？\n]+[.!?。！？]?/g) || [trimmed];
  const chunks: string[] = [];
  let current = "";

  const pushPiece = (piece: string) => {
    const p = piece.trim();
    if (!p) return;
    if (p.length <= maxChars) {
      if (current.length + p.length + 1 > maxChars && current.length > 0) {
        chunks.push(current.trim());
        current = p;
      } else {
        current = current ? `${current} ${p}` : p;
      }
      return;
    }

    // Sentence itself > maxChars: flush current and split on clause punctuation
    if (current.length > 0) {
      chunks.push(current.trim());
      current = "";
    }
    const clauses = p.match(/[^,;，；:：—]+[,;，；:：—]?/g) || [p];
    for (const c of clauses) {
      const tc = c.trim();
      if (!tc) continue;
      if (tc.length <= maxChars) {
        if (current.length + tc.length + 1 > maxChars && current.length > 0) {
          chunks.push(current.trim());
          current = tc;
        } else {
          current = current ? `${current} ${tc}` : tc;
        }
      } else {
        // Hard fallback by words
        if (current.length > 0) {
          chunks.push(current.trim());
          current = "";
        }
        const words = tc.split(/\s+/);
        for (const w of words) {
          if (current.length + w.length + 1 > maxChars && current.length > 0) {
            chunks.push(current.trim());
            current = w;
          } else {
            current = current ? `${current} ${w}` : w;
          }
        }
      }
    }
  };

  for (const s of sentences) {
    pushPiece(s);
  }
  if (current.trim()) {
    chunks.push(current.trim());
  }
  return chunks;
}

export function inferGenderLocal(
  speakerName: string,
  textSample: string,
  defaultGender: "male" | "female"
): "male" | "female" {
  const lowerName = speakerName.toLowerCase().trim();
  if (/^(nữ|nu|female|vai nữ|giọng nữ)$/i.test(lowerName)) return "female";
  if (/^(nam|male|vai nam|giọng nam)$/i.test(lowerName)) return "male";

  const words = lowerName.split(/\s+/);
  for (const kw of FEMALE_HINTS) {
    if (lowerName === kw || words.includes(kw) || (kw.length >= 2 && /[\u4e00-\u9fff]/.test(kw) && lowerName.includes(kw))) {
      return "female";
    }
  }
  for (const kw of MALE_HINTS) {
    if (lowerName === kw || words.includes(kw) || (kw.length >= 2 && /[\u4e00-\u9fff]/.test(kw) && lowerName.includes(kw))) {
      return "male";
    }
  }

  const lowerText = textSample.toLowerCase();
  if (/\b(em|cô|chị|nàng|she|her|她)\b/.test(lowerText) && !/\b(anh|ông|he|him|他)\b/.test(lowerText)) {
    return "female";
  }
  return defaultGender;
}

export function isSpeakerPrefixValid(rawPrefix: string): boolean {
  const clean = rawPrefix.trim();
  if (!clean || clean.length > 26) return false;
  // Reject timestamps or pure numbers like "12:30"
  if (/^\d+$/.test(clean)) return false;
  const lower = clean.toLowerCase();
  if (NON_SPEAKER_PREFIXES.has(lower)) return false;
  // Reject "Bước 1", "Step 2", "Cảnh 3", "Lưu ý 1"
  if (/^(?:bước|buoc|step|cảnh|canh|scene|phần|phan|mục|muc|lưu ý|ghi chú|note|tip)\s*\d*$/i.test(lower)) {
    return false;
  }
  // Reject overly long sentences before a colon (4+ words unless it's "Người dẫn chuyện")
  const wordCount = clean.split(/\s+/).length;
  if (wordCount > 4) return false;
  return true;
}

/**
 * Strips ONLY acting/vocal stage directions inside parentheses while preserving
 * legitimate bilingual glosses or parenthetical facts like "Xin chào (Hello)" or "(2025)".
 */
export function stripStageDirections(text: string): { cleanText: string; extractedEmotion: string } {
  let extractedEmotion = "";
  const cleaned = text.replace(/[(\[（]([^)\]）]{1,80})[)\]）]/g, (fullMatch, inner: string) => {
    const trimmedInner = inner.trim();
    if (!trimmedInner) return " ";
    if (STAGE_DIRECTION_PATTERN.test(trimmedInner)) {
      if (!extractedEmotion) extractedEmotion = trimmedInner;
      return " ";
    }
    return fullMatch;
  });

  return {
    cleanText: cleaned.replace(/\s+/g, " ").trim(),
    extractedEmotion,
  };
}

export function detectTitleLine(
  line: string,
  lineIndex: number,
  allNonEmptyLines: string[]
): { isTitle: boolean; cleanTitle: string; explicit: boolean } {
  const trimmed = line.trim();
  if (!trimmed) return { isTitle: false, cleanTitle: "", explicit: false };

  const explicitTagMatch = trimmed.match(
    /^(?:\[(?:tựa đề|tua de|tiêu đề|tieu de|title)\]|#{1,3}|(?:tựa đề|tua de|tiêu đề|tieu de|title)\s*[:：])\s*(.+)$/i
  );
  if (explicitTagMatch) {
    return { isTitle: true, cleanTitle: explicitTagMatch[1].trim(), explicit: true };
  }

  const chapterMatch = trimmed.match(
    /^(?:chương|phần|tập|bài|mục|chapter|part|episode|section|第[一二三四五六七八九十百0-9]+[章回节部])(?:\s+\S+.*)?$/i
  );
  if (chapterMatch && trimmed.length <= 100) {
    return { isTitle: true, cleanTitle: trimmed, explicit: true };
  }

  // Conservative implicit line-0 title detection: prevents short opening sentences from false-triggering
  if (lineIndex === 0 && allNonEmptyLines.length > 1 && trimmed.length <= 65) {
    const looksLikeSpeakerLine = /^\[?([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,26}?)\]?\s*[:：]\s*.+$/.test(trimmed);
    const hasEndingSentencePunct = /[.!?;,。！？；，]$/.test(trimmed);
    const hasMidSentenceBreak = /[.!?;,。！？；，]\s+\S/.test(trimmed);
    const nextLine = allNonEmptyLines[1] || "";
    const looksSignificantlyShorterOrStandalone = trimmed.length <= 45 || nextLine.length >= trimmed.length * 1.15;

    if (!looksLikeSpeakerLine && !hasEndingSentencePunct && !hasMidSentenceBreak && looksSignificantlyShorterOrStandalone) {
      return { isTitle: true, cleanTitle: trimmed, explicit: false };
    }
  }

  return { isTitle: false, cleanTitle: trimmed, explicit: false };
}

export interface ParsedTurn {
  id: string;
  lineNumber: number;
  characterKey: string;
  speakerName: string;
  gender: "male" | "female";
  voiceName: VoiceId;
  cleanText: string;
  emotionHint: string;
  isTitle: boolean;
  isNarrator: boolean;
  muted?: boolean;
  postSilenceSec?: number;
  mixedLanguageHint?: string;
}

export type TimelineTrackItem =
  | {
      id: string;
      type: "silence";
      seconds: number;
      rawTag: string;
      lineNumber: number;
    }
  | {
      id: string;
      type: "sfx";
      sfxId: BuiltinSfxId;
      label: string;
      durationSec: number;
      rawTag: string;
      lineNumber: number;
    }
  | {
      id: string;
      type: "turn";
      turn: ParsedTurn;
      estimatedDurationSec: number;
    };

export type SynthesisBatchPiece =
  | {
      type: "silence";
      seconds: number;
      mutedTurn?: ParsedTurn;
    }
  | {
      type: "sfx";
      sfxId: BuiltinSfxId;
      label: string;
      durationSec: number;
      rawTag: string;
    }
  | {
      type: "speech";
      turns: ParsedTurn[];
      distinctVoices: VoiceId[];
      primaryVoice: VoiceId;
      secondaryVoice?: VoiceId;
    };

export interface ParseScriptOptions {
  detectTitle: boolean;
  titleGender: "male" | "female";
  titlePauseSec: number;
  defaultNarratorGender: "male" | "female";
  voiceMode: VoiceSynthesisMode;
  maleVoice?: VoiceId;
  femaleVoice?: VoiceId;
  singleVoice?: VoiceId;
  characterVoiceMap?: Record<string, VoiceId>;
  characterGenderMap?: Record<string, "male" | "female">;
  shadowingMute?: ShadowingMuteMode;
  autoNativeForeignPronunciation?: boolean;
}

export function estimateReadingSeconds(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const cjkChars = (trimmed.match(/[\u4e00-\u9fff]/g) || []).length;
  const nonCjkText = trimmed.replace(/[\u4e00-\u9fff]/g, " ").trim();
  const words = nonCjkText ? nonCjkText.split(/\s+/).filter(Boolean).length : 0;
  // Natural speaking cadence: ~2.6 words/sec (Vietnamese/English) + ~4.0 CJK chars/sec
  const sec = words / 2.6 + cjkChars / 4.0 + 0.45;
  return Math.max(0.8, Math.round(sec * 10) / 10);
}

export interface ParsedScriptStructure {
  tracks: TimelineTrackItem[];
  characters: DetectedCharacter[];
  batchPieces: SynthesisBatchPiece[];
  charCount: number;
  turnCount: number;
  pauseCount: number;
  sfxCount: number;
  mixedLangTurnCount: number;
  totalPauseSec: number;
  maleTurnCount: number;
  femaleTurnCount: number;
  hasTitle: boolean;
  detectedTitle: string;
  detectedLanguages: LanguageCode[];
  estimatedApiCalls: number;
  estimatedTotalSec: number;
}

const SPEAKER_LINE_REGEX =
  /^\[?([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,26}?)\]?(?:\s*[(\[（]([^)\]）]{1,60})[)\]）])?\s*[:：]\s*(.+)$/;

const BRACKET_TAG_LINE_REGEX =
  /^\[(tựa đề|tua de|tiêu đề|tieu de|title|nam|male|giọng nam|vai nam|nữ|nu|female|giọng nữ|vai nữ|người dẫn chuyện|dẫn chuyện|narrator)\]\s*(.+)$/i;

/**
 * Single source of truth for parsing scripts across Frontend UI and Backend TTS API.
 * - Preserves distinct characters even when two speakers share the same gender!
 * - Supports 2-voice 1-call mode AND 3+ voice Advanced Multi-Character batching!
 * - Supports 0-token Shadowing mute (replaces muted role with exact silence)!
 */
export function parseScriptUnified(rawText: string, options: ParseScriptOptions): ParsedScriptStructure {
  const {
    detectTitle,
    titleGender,
    titlePauseSec,
    defaultNarratorGender,
    voiceMode,
    maleVoice = "Charon",
    femaleVoice = "Kore",
    singleVoice = "Kore",
    characterVoiceMap = {},
    characterGenderMap = {},
    shadowingMute = "off",
    autoNativeForeignPronunciation = true,
  } = options;

  const rawLines = rawText.split(/\r?\n/);
  const nonEmptyLines = rawLines.map((l) => l.trim()).filter(Boolean);
  let nonEmptyIdx = 0;

  interface ExpandedLine {
    text: string;
    lineNumber: number;
    forcedTitle?: boolean;
  }

  const expandedLines: ExpandedLine[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    const trimmed = rawLines[i].trim();
    if (!trimmed) continue;

    const withoutInlineTags = trimmed
      .replace(new RegExp(COMBINED_INLINE_EVENT_REGEX.source, "gi"), "")
      .trim();
    if (detectTitle && withoutInlineTags) {
      const titleCheck = detectTitleLine(withoutInlineTags, nonEmptyIdx, nonEmptyLines);
      if (titleCheck.isTitle) {
        expandedLines.push({
          text: `[Tựa đề] ${titleCheck.cleanTitle}`,
          lineNumber: i + 1,
          forcedTitle: true,
        });
        if (titlePauseSec > 0) {
          expandedLines.push({
            text: `[Nghỉ ${titlePauseSec}s]`,
            lineNumber: i + 1,
          });
        }
        nonEmptyIdx++;
        continue;
      }
    }

    expandedLines.push({ text: trimmed, lineNumber: i + 1 });
    nonEmptyIdx++;
  }

  // Pass 1: Build structured tracks and collect characters first (before finalizing voice assignment)
  const tracks: TimelineTrackItem[] = [];
  const characterMap = new Map<string, DetectedCharacter>();
  const inferredGenderCache = new Map<string, "male" | "female">();

  let turnCounter = 0;
  let silenceCounter = 0;
  let sfxCounter = 0;
  let hasTitle = false;
  let detectedTitle = "";
  let maleTurnCount = 0;
  let femaleTurnCount = 0;
  let charCount = 0;
  let pauseCount = 0;
  let sfxCount = 0;
  let mixedLangTurnCount = 0;
  let totalPauseSec = 0;
  let estimatedTotalSec = 0;

  for (const exp of expandedLines) {
    const line = exp.text;
    const inlineEventRegex = new RegExp(COMBINED_INLINE_EVENT_REGEX.source, "gi");
    let lastIndex = 0;
    let match: RegExpExecArray | null;

    let lineSpeakerContext: {
      speakerName: string;
      characterKey: string;
      gender: "male" | "female";
      isNarrator: boolean;
      emotionHint: string;
    } | null = null;

    const processSpokenFragment = (fragment: string) => {
      const trimmed = fragment.trim();
      if (!trimmed) return;

      let isTitle = false;
      let isNarrator = false;
      let speakerName = "Người dẫn chuyện";
      let characterKey = "narrator";
      let gender: "male" | "female" = defaultNarratorGender;
      let spokenRaw = trimmed;
      let emotionHint = "";

      const explicitTitleMatch = trimmed.match(/^\[(?:tựa đề|tua de|tiêu đề|tieu de|title)\]\s*(.+)$/i);
      if (explicitTitleMatch) {
        isTitle = true;
        speakerName = "Tựa đề";
        characterKey = "title";
        gender = titleGender;
        spokenRaw = explicitTitleMatch[1].trim();
        if (!detectedTitle) detectedTitle = spokenRaw;
        hasTitle = true;
      } else {
        const bracketMatch = trimmed.match(BRACKET_TAG_LINE_REGEX);
        if (bracketMatch) {
          const tag = bracketMatch[1].toLowerCase().trim();
          spokenRaw = bracketMatch[2].trim();
          if (/^(nam|male|giọng nam|vai nam)$/i.test(tag)) {
            speakerName = "Giọng Nam";
            characterKey = "giong-nam";
            gender = "male";
          } else if (/^(nữ|nu|female|giọng nữ|vai nữ)$/i.test(tag)) {
            speakerName = "Giọng Nữ";
            characterKey = "giong-nu";
            gender = "female";
          } else {
            isNarrator = true;
            speakerName = "Người dẫn chuyện";
            characterKey = "narrator";
            gender = defaultNarratorGender;
          }
          lineSpeakerContext = { speakerName, characterKey, gender, isNarrator, emotionHint };
        } else {
          const spMatch = trimmed.match(SPEAKER_LINE_REGEX);
          if (spMatch && isSpeakerPrefixValid(spMatch[1])) {
            const rawName = spMatch[1].trim();
            const headerEmotion = (spMatch[2] || "").trim();
            spokenRaw = spMatch[3].trim();
            emotionHint = headerEmotion;

            if (/^(người dẫn chuyện|dẫn chuyện|narrator|旁白)$/i.test(rawName)) {
              isNarrator = true;
              speakerName = "Người dẫn chuyện";
              characterKey = "narrator";
              gender = characterGenderMap[characterKey] || defaultNarratorGender;
            } else {
              speakerName = rawName;
              characterKey = rawName.toLowerCase().replace(/\s+/g, "-");
              if (characterGenderMap[characterKey]) {
                gender = characterGenderMap[characterKey];
              } else {
                if (!inferredGenderCache.has(characterKey)) {
                  inferredGenderCache.set(
                    characterKey,
                    inferGenderLocal(rawName, spokenRaw, defaultNarratorGender)
                  );
                }
                gender = inferredGenderCache.get(characterKey)!;
              }
            }
            lineSpeakerContext = { speakerName, characterKey, gender, isNarrator, emotionHint };
          } else if (lineSpeakerContext) {
            speakerName = lineSpeakerContext.speakerName;
            characterKey = lineSpeakerContext.characterKey;
            gender = lineSpeakerContext.gender;
            isNarrator = lineSpeakerContext.isNarrator;
            emotionHint = lineSpeakerContext.emotionHint;
          } else {
            isNarrator = true;
            speakerName = "Người dẫn chuyện";
            characterKey = "narrator";
            gender = characterGenderMap[characterKey] || defaultNarratorGender;
          }
        }
      }

      const { cleanText, extractedEmotion } = stripStageDirections(spokenRaw);
      if (!cleanText) return;
      if (!emotionHint && extractedEmotion) {
        emotionHint = extractedEmotion;
      }

      // Register or update character metadata (skip adding separate card for title)
      if (!isTitle) {
        const existingChar = characterMap.get(characterKey);
        if (existingChar) {
          existingChar.lineCount += 1;
          if (!existingChar.emotionHint && emotionHint) {
            existingChar.emotionHint = emotionHint;
          }
        } else {
          characterMap.set(characterKey, {
            key: characterKey,
            name: speakerName,
            gender,
            roleType: isNarrator ? "narrator" : "character",
            voiceName: gender === "female" ? femaleVoice : maleVoice,
            lineCount: 1,
            emotionHint: emotionHint || (isNarrator ? "Trầm lắng" : "Tự nhiên"),
            sampleText: cleanText.slice(0, 90),
          });
        }
      }

      const muted =
        !isTitle &&
        ((shadowingMute === "mute_male" && gender === "male") ||
          (shadowingMute === "mute_female" && gender === "female"));

      const mixedAnalysis = autoNativeForeignPronunciation
        ? analyzeMixedLanguageSentence(cleanText)
        : null;
      if (mixedAnalysis?.hasMixed) {
        mixedLangTurnCount++;
      }

      const estSec = estimateReadingSeconds(cleanText);
      const turn: ParsedTurn = {
        id: `turn-${++turnCounter}`,
        lineNumber: exp.lineNumber,
        characterKey,
        speakerName,
        gender,
        voiceName: gender === "female" ? femaleVoice : maleVoice,
        cleanText,
        emotionHint,
        isTitle,
        isNarrator,
        muted,
        ...(mixedAnalysis?.hasMixed ? { mixedLanguageHint: mixedAnalysis.pronunciationHint } : {}),
      };

      tracks.push({
        id: turn.id,
        type: "turn",
        turn,
        estimatedDurationSec: estSec,
      });

      charCount += cleanText.length;
      estimatedTotalSec += estSec;
      if (gender === "female") femaleTurnCount++;
      else maleTurnCount++;
    };

    while ((match = inlineEventRegex.exec(line)) !== null) {
      const before = line.slice(lastIndex, match.index);
      processSpokenFragment(before);

      if (match[1] !== undefined) {
        // Silence tag
        const rawSec = parseFloat(match[1].replace(",", "."));
        const clampedSec = Math.min(60, Math.max(0.2, Number.isFinite(rawSec) ? rawSec : 2));
        tracks.push({
          id: `silence-${++silenceCounter}`,
          type: "silence",
          seconds: clampedSec,
          rawTag: match[0],
          lineNumber: exp.lineNumber,
        });
        pauseCount += 1;
        totalPauseSec += clampedSec;
        estimatedTotalSec += clampedSec;
      } else if (match[2] !== undefined) {
        // Built-in 0-Token SFX tag
        const sfxId = resolveBuiltinSfxId(match[2]);
        if (sfxId) {
          const meta = SFX_DURATION_MAP[sfxId];
          tracks.push({
            id: `sfx-${++sfxCounter}`,
            type: "sfx",
            sfxId,
            label: meta.label,
            durationSec: meta.durationSec,
            rawTag: match[0],
            lineNumber: exp.lineNumber,
          });
          sfxCount += 1;
          estimatedTotalSec += meta.durationSec;
        }
      }

      lastIndex = match.index + match[0].length;
    }

    processSpokenFragment(line.slice(lastIndex));
  }

  // Pass 1b: Token-optimal voice assignment!
  // - If script has BOTH Male and Female speakers, default male roles to `maleVoice` and female roles to `femaleVoice`
  //   so even 3-role scripts (Title/Narrator + Male + Female) fit inside 2 voices = 1 SINGLE API CALL!
  // - If script only has 1 gender (e.g. 2 Male speakers or 2 Female speakers), automatically assign 2 distinct voices
  //   of that gender so dialogues stay distinct while STILL fitting in 1 SINGLE API CALL!
  // - Any explicit user choice in `characterVoiceMap` is always respected.
  const allGenders = new Set<("male" | "female")>();
  for (const item of tracks) {
    if (item.type === "turn") {
      allGenders.add(item.turn.gender);
    }
  }
  const hasBothGenders = allGenders.size >= 2;
  const altMaleVoice = MALE_VOICE_POOL.find((v) => v !== maleVoice) || "Puck";
  const altFemaleVoice = FEMALE_VOICE_POOL.find((v) => v !== femaleVoice) || "Zephyr";

  let singleGenderOrder = 0;
  for (const char of characterMap.values()) {
    if (voiceMode === "single") {
      char.voiceName = VALID_VOICES.includes(singleVoice) ? singleVoice : "Kore";
      continue;
    }
    const explicit = characterVoiceMap[char.key];
    if (explicit && VALID_VOICES.includes(explicit)) {
      char.voiceName = explicit;
      continue;
    }
    if (hasBothGenders) {
      char.voiceName = char.gender === "female" ? femaleVoice : maleVoice;
    } else {
      const idx = singleGenderOrder++;
      if (char.gender === "female") {
        char.voiceName = idx % 2 === 0 ? femaleVoice : altFemaleVoice;
      } else {
        char.voiceName = idx % 2 === 0 ? maleVoice : altMaleVoice;
      }
    }
  }

  for (const item of tracks) {
    if (item.type !== "turn") continue;
    const t = item.turn;
    if (voiceMode === "single") {
      t.voiceName = VALID_VOICES.includes(singleVoice) ? singleVoice : "Kore";
    } else if (t.isTitle) {
      t.voiceName = t.gender === "female" ? femaleVoice : maleVoice;
    } else {
      t.voiceName = characterMap.get(t.characterKey)?.voiceName || (t.gender === "female" ? femaleVoice : maleVoice);
    }
  }

  // Pass 2: Build token-optimal SynthesisBatchPiece list
  // - Keeps up to 2 distinct voices in ONE multi-speaker API call (supports Male+Male, Female+Female, Male+Female!)
  // - Attaches mid-batch [Nghỉ Xs] pauses onto the preceding turn so pauses NEVER force extra API calls!
  // - Never merges turns of DIFFERENT character names (or separated by a pause) together
  // - Splits batches > 1100 chars so every Vercel response stays safely below the 4.5MB payload ceiling!
  const MAX_CHARS_PER_CALL = 1050;
  const batchPieces: SynthesisBatchPiece[] = [];

  let activeTurns: ParsedTurn[] = [];
  let activeVoices: VoiceId[] = [];
  let activeChars = 0;

  const pushStandaloneSilence = (seconds: number, mutedTurn?: ParsedTurn) => {
    const prev = batchPieces[batchPieces.length - 1];
    if (!mutedTurn && prev && prev.type === "silence" && !prev.mutedTurn) {
      prev.seconds = Math.min(60, Math.round((prev.seconds + seconds) * 10) / 10);
    } else {
      batchPieces.push({ type: "silence", seconds, mutedTurn });
    }
  };

  const flushSpeechBatch = () => {
    if (activeTurns.length === 0) return;
    // If the batch ends on a turn with postSilenceSec, emit it as a clean standalone silence piece after the batch
    const lastTurn = activeTurns[activeTurns.length - 1];
    const trailingSilence =
      lastTurn.postSilenceSec && lastTurn.postSilenceSec > 0 ? lastTurn.postSilenceSec : 0;
    if (trailingSilence > 0) {
      delete lastTurn.postSilenceSec;
    }

    batchPieces.push({
      type: "speech",
      turns: activeTurns,
      distinctVoices: [...activeVoices],
      primaryVoice: activeVoices[0] || maleVoice,
      secondaryVoice: activeVoices[1],
    });

    if (trailingSilence > 0) {
      pushStandaloneSilence(trailingSilence);
    }

    activeTurns = [];
    activeVoices = [];
    activeChars = 0;
  };

  for (const item of tracks) {
    if (item.type === "silence") {
      if (activeTurns.length > 0) {
        const lastTurn = activeTurns[activeTurns.length - 1];
        lastTurn.postSilenceSec = Math.min(
          60,
          Math.round(((lastTurn.postSilenceSec || 0) + item.seconds) * 10) / 10
        );
      } else {
        pushStandaloneSilence(item.seconds);
      }
      continue;
    }

    if (item.type === "sfx") {
      flushSpeechBatch();
      batchPieces.push({
        type: "sfx",
        sfxId: item.sfxId,
        label: item.label,
        durationSec: item.durationSec,
        rawTag: item.rawTag,
      });
      continue;
    }

    const turn = item.turn;
    // Shadowing mute: skip API synthesis completely (saves tokens!) & splice exact silence!
    if (turn.muted) {
      flushSpeechBatch();
      pushStandaloneSilence(item.estimatedDurationSec, turn);
      continue;
    }

    const effectiveVoice: VoiceId = voiceMode === "single" ? singleVoice : turn.voiceName;
    const wouldAddNewVoice = !activeVoices.includes(effectiveVoice);
    const exceedsTwoSpeakers = voiceMode === "auto_multi" && wouldAddNewVoice && activeVoices.length >= 2;
    const exceedsCharLimit = activeChars + turn.cleanText.length > MAX_CHARS_PER_CALL && activeTurns.length > 0;

    if (exceedsTwoSpeakers || exceedsCharLimit) {
      flushSpeechBatch();
    }

    // Split a single ultra-long turn (> MAX_CHARS_PER_CALL) cleanly at sentence/clause/word boundaries
    if (turn.cleanText.length > MAX_CHARS_PER_CALL) {
      flushSpeechBatch();
      const splitChunks = splitLongTextAtBoundaries(turn.cleanText, MAX_CHARS_PER_CALL);
      for (const sc of splitChunks) {
        batchPieces.push({
          type: "speech",
          turns: [{ ...turn, cleanText: sc }],
          distinctVoices: [effectiveVoice],
          primaryVoice: effectiveVoice,
        });
      }
      continue;
    }

    // Only merge consecutive turns if SAME characterKey, NO pause between them, neither is title, and same emotion
    const prevTurn = activeTurns[activeTurns.length - 1];
    if (
      prevTurn &&
      !prevTurn.postSilenceSec &&
      prevTurn.characterKey === turn.characterKey &&
      !prevTurn.isTitle &&
      !turn.isTitle &&
      prevTurn.emotionHint === turn.emotionHint
    ) {
      const prevTrimmed = prevTurn.cleanText.trim();
      const hasTerminal = /[.!?…;。！？；,，:：\-—]$/.test(prevTrimmed);
      const nextStartsSentence = /^[A-ZÀ-Ỹ\u4e00-\u9fff0-9]/.test(turn.cleanText.trim());
      const joinSep =
        !hasTerminal && nextStartsSentence
          ? /[\u4e00-\u9fff]$/.test(prevTrimmed)
            ? "。"
            : ". "
          : " ";
      prevTurn.cleanText = `${prevTrimmed}${joinSep}${turn.cleanText}`;
      if (turn.mixedLanguageHint && !prevTurn.mixedLanguageHint) {
        prevTurn.mixedLanguageHint = turn.mixedLanguageHint;
      }
    } else {
      activeTurns.push({ ...turn, voiceName: effectiveVoice });
      if (!activeVoices.includes(effectiveVoice)) {
        activeVoices.push(effectiveVoice);
      }
    }
    activeChars += turn.cleanText.length;
  }

  flushSpeechBatch();

  const estimatedApiCalls = batchPieces.filter((p) => p.type === "speech").length;
  const characters = Array.from(characterMap.values());

  return {
    tracks,
    characters,
    batchPieces,
    charCount,
    turnCount: turnCounter,
    pauseCount,
    sfxCount,
    mixedLangTurnCount,
    totalPauseSec: Math.round(totalPauseSec * 10) / 10,
    maleTurnCount,
    femaleTurnCount,
    hasTitle,
    detectedTitle,
    detectedLanguages: detectLanguagesInScript(rawText),
    estimatedApiCalls,
    estimatedTotalSec: Math.round(estimatedTotalSec * 10) / 10,
  };
}

/**
 * Cleans imported .TXT, .MD, or .SRT files into ready-to-dub script text.
 * Strips SRT subtitle numbers and timestamp lines (`00:00:01,000 --> 00:00:04,500`).
 * Optionally inserts `[Nghỉ 2.5s]` on blank paragraph breaks.
 */
export function importScriptFromFileContent(
  rawContent: string,
  fileName: string,
  options?: { autoInsertParagraphPause?: boolean; pauseSec?: number }
): string {
  const isSrt = /\.srt$/i.test(fileName) || /\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(rawContent);
  let normalized = rawContent.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");

  if (isSrt) {
    const blocks = normalized.split(/\n{2,}/);
    const cleanedBlocks: string[] = [];
    for (const block of blocks) {
      const lines = block
        .split("\n")
        .map((l) => l.trim())
        .filter((l) => {
          if (!l) return false;
          if (/^\d+$/.test(l)) return false;
          if (/^\d{2}:\d{2}:\d{2}[,.]\d{3}\s*-->\s*\d{2}:\d{2}:\d{2}[,.]\d{3}/.test(l)) return false;
          return true;
        })
        .map((l) => l.replace(/<[^>]+>/g, "").trim())
        .filter(Boolean);

      if (lines.length > 0) {
        cleanedBlocks.push(lines.join(" "));
      }
    }
    normalized = cleanedBlocks.join("\n");
  } else {
    // Strip markdown bold/italic formatting lightly while keeping # headings for title detection
    normalized = normalized
      .replace(/\*\*(.+?)\*\*/g, "$1")
      .replace(/__(.+?)__/g, "$1")
      .replace(/`([^`]+)`/g, "$1");
  }

  if (options?.autoInsertParagraphPause) {
    const sec = options.pauseSec ?? 2.5;
    normalized = normalized.replace(/\n{2,}/g, `\n[Nghỉ ${sec}s]\n`);
  } else {
    normalized = normalized.replace(/\n{3,}/g, "\n\n");
  }

  return normalized.trim();
}
