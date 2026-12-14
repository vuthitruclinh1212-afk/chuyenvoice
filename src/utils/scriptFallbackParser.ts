import { AnalyzedScriptResult, LanguageCode, ScriptCharacter, ScriptSegment, VoiceId } from "../types/studio";

const FEMALE_KEYWORDS = [
  "nữ", "nu", "female", "giọng nữ", "vai nữ",
  "lan", "mai", "hương", "huong", "linh", "thảo", "thao", "hà", "ha", "ngọc", "ngoc",
  "trang", "vy", "yến", "yen", "nhung", "hạnh", "hanh", "nga", "thúy", "thuy", "ân",
  "cô", "bà", "chị", "em gái", "mẹ", "nàng",
  "elena", "sarah", "emma", "olivia", "sophia", "anna", "alice", "mary", "lisa", "jessica", "rachel", "claire", "lady", "woman", "girl", "mother", "sister",
  "苏晴", "小雨", "芳", "娜", "敏", "静", "丽", "淑", "婷", "晴", "雪", "女", "姐", "妈", "姑娘", "女士", "小姐"
];

const MALE_KEYWORDS = [
  "nam", "male", "giọng nam", "vai nam",
  "minh", "hoàng", "hoang", "hùng", "hung", "tuấn", "tuan", "dũng", "dung",
  "hải", "hai", "long", "khang", "bảo", "bao", "quân", "quan", "đức", "duc", "thắng",
  "anh", "ông", "chú", "bác", "cậu", "cha", "bố", "chàng",
  "alex", "david", "john", "michael", "james", "robert", "william", "daniel", "mark", "paul", "kevin", "brian", "man", "boy", "father", "brother",
  "林峰", "陈伟", "张", "伟", "强", "磊", "军", "勇", "杰", "峰", "浩", "男", "哥", "爸", "先生", "公子"
];

export const SILENCE_TAG_REGEX = /\[(?:nghỉ|nghi|pause|silence|chờ|cho|im lặng|im lang)\s*(\d+(?:[.,]\d+)?)\s*(?:s|sec|giây|giay)?\]/gi;

export function detectLineLanguage(text: string): LanguageCode {
  if (/[\u4e00-\u9fff]/.test(text)) {
    return "zh";
  }
  if (/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(text)) {
    return "vi";
  }
  return "en";
}

export function isExplicitTitleLine(line: string, lineIndex: number, totalLines: number): { isTitle: boolean; cleanTitle: string } {
  const trimmed = line.trim();
  if (!trimmed) return { isTitle: false, cleanTitle: "" };

  // Explicit markers: [Tựa đề], [Tiêu đề], [Title], # Heading, Tựa đề:, Tiêu đề:, Title:
  const explicitTagMatch = trimmed.match(/^(?:\[(?:tựa đề|tua de|tiêu đề|tieu de|title)\]|#{1,3}|(?:tựa đề|tua de|tiêu đề|tieu de|title)\s*[:：])\s*(.+)$/i);
  if (explicitTagMatch) {
    return { isTitle: true, cleanTitle: explicitTagMatch[1].trim() };
  }

  // Chapter / Part headings: Chương 1: ..., Phần 2 - ..., Chapter 1: ..., 第一章 ...
  const chapterMatch = trimmed.match(/^(?:chương|phần|tập|bài|mục|chapter|part|episode|section|第[一二三四五六七八九十百0-9]+[章回节部])\b.*$/i);
  if (chapterMatch && trimmed.length <= 120) {
    return { isTitle: true, cleanTitle: trimmed };
  }

  // Standalone first line heuristic: short line (<= 95 chars), no dialogue colon, not ending with comma, and there is body text after it
  if (lineIndex === 0 && totalLines > 1 && trimmed.length <= 95) {
    const looksLikeSpeakerLine = /^(\[?[A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,24}\]?)\s*[:：]\s*.+$/.test(trimmed);
    const looksLikePureSilence = new RegExp(`^${SILENCE_TAG_REGEX.source}$`, "i").test(trimmed);
    const endsWithDialoguePunct = /[,;]$/.test(trimmed);
    if (!looksLikeSpeakerLine && !looksLikePureSilence && !endsWithDialoguePunct) {
      return { isTitle: true, cleanTitle: trimmed };
    }
  }

  return { isTitle: false, cleanTitle: trimmed };
}

export interface LiveScriptPreviewStats {
  detectedTitles: string[];
  maleTurns: number;
  femaleTurns: number;
  silenceCount: number;
  totalSilenceSec: number;
  estimatedApiCalls: number;
}

/**
 * Computes zero-token real-time preview stats for the editor footer
 * so the user sees detected titles, genders, exact silence duration, and API call count.
 */
export function inspectScriptLive(
  rawText: string,
  detectTitle: boolean,
  titlePauseSec: number
): LiveScriptPreviewStats {
  const trimmed = rawText.trim();
  if (!trimmed) {
    return {
      detectedTitles: [],
      maleTurns: 0,
      femaleTurns: 0,
      silenceCount: 0,
      totalSilenceSec: 0,
      estimatedApiCalls: 0,
    };
  }

  // Count explicit silence tags
  let silenceCount = 0;
  let totalSilenceSec = 0;
  const regex = new RegExp(SILENCE_TAG_REGEX.source, "gi");
  let m: RegExpExecArray | null;
  while ((m = regex.exec(trimmed)) !== null) {
    const sec = Math.min(60, Math.max(0.2, parseFloat(m[1].replace(",", "."))));
    if (Number.isFinite(sec)) {
      silenceCount++;
      totalSilenceSec += sec;
    }
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const detectedTitles: string[] = [];
  let maleTurns = 0;
  let femaleTurns = 0;

  const speakerRegex = /^\[?([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,28}?)\]?(?:\s*[(\[（]([^)\]）]+)[)\]）])?\s*[:：]\s*(.+)$/;

  lines.forEach((line, idx) => {
    // Strip silence tags to inspect actual speech text
    const textWithoutSilence = line.replace(new RegExp(SILENCE_TAG_REGEX.source, "gi"), "").trim();
    if (!textWithoutSilence) return;

    if (detectTitle) {
      const titleCheck = isExplicitTitleLine(textWithoutSilence, idx, lines.length);
      if (titleCheck.isTitle) {
        detectedTitles.push(titleCheck.cleanTitle);
        if (titlePauseSec > 0) {
          silenceCount++;
          totalSilenceSec += titlePauseSec;
        }
        return;
      }
    }

    const spMatch = textWithoutSilence.match(speakerRegex);
    if (spMatch) {
      const name = spMatch[1].trim();
      const gender = inferGender(name, spMatch[3]);
      if (gender === "female") femaleTurns++;
      else maleTurns++;
    } else {
      maleTurns++;
    }
  });

  // Estimate actual TTS API calls: split by silence markers + optional title pause
  let workingText = trimmed;
  if (detectTitle && titlePauseSec > 0 && detectedTitles.length > 0) {
    // Each title with pause creates a split boundary
    const splitParts = workingText
      .split(new RegExp(SILENCE_TAG_REGEX.source, "gi"))
      .filter((part, i) => i % 2 === 0 && part.trim().length > 0);
    const estimatedApiCalls = Math.max(1, splitParts.length + detectedTitles.length);
    return {
      detectedTitles,
      maleTurns,
      femaleTurns,
      silenceCount,
      totalSilenceSec: Number(totalSilenceSec.toFixed(1)),
      estimatedApiCalls,
    };
  }

  const textChunks = workingText
    .split(new RegExp(SILENCE_TAG_REGEX.source, "gi"))
    .filter((part, i) => i % 2 === 0 && part.trim().length > 0);

  return {
    detectedTitles,
    maleTurns,
    femaleTurns,
    silenceCount,
    totalSilenceSec: Number(totalSilenceSec.toFixed(1)),
    estimatedApiCalls: Math.max(1, textChunks.length),
  };
}

function inferGender(name: string, sampleText: string): "male" | "female" {
  const lowerName = name.toLowerCase().trim();
  if (/^(nữ|nu|female|vai nữ|giọng nữ)$/i.test(lowerName)) return "female";
  if (/^(nam|male|vai nam|giọng nam)$/i.test(lowerName)) return "male";

  for (const kw of FEMALE_KEYWORDS) {
    if (lowerName === kw || lowerName.includes(kw)) return "female";
  }
  for (const kw of MALE_KEYWORDS) {
    if (lowerName === kw || lowerName.includes(kw)) return "male";
  }
  const lowerText = sampleText.toLowerCase();
  if (/\b(em|cô|chị|nàng|she|her|她)\b/.test(lowerText) && !/\b(anh|ông|he|him|他)\b/.test(lowerText)) {
    return "female";
  }
  return "male";
}

function mapNoteToEmotion(note: string): { emotion: string; stylePrompt: string } {
  const n = note.toLowerCase();
  if (/vui|hào hứng|cười|hạnh phúc|cheer|enthusias|happy|excited|笑|高兴|热情|兴奋/.test(n)) {
    return {
      emotion: "Hào hứng & Vui tươi",
      stylePrompt: "Enthusiastic, cheerful, bright and smiling tone with uplifting energy.",
    };
  }
  if (/buồn|trầm|xúc động|nghẹn|khóc|thở dài|sad|soft|emotion|温和|深情|感动|伤心/.test(n)) {
    return {
      emotion: "Trầm lắng & Xúc động",
      stylePrompt: "Soft, deeply emotional, reflective and heartfelt tone with gentle pacing.",
    };
  }
  if (/dịu dàng|nhẹ nhàng|thì thầm|ấm áp|gentle|tender|whisper|轻柔|微笑|温柔/.test(n)) {
    return {
      emotion: "Dịu dàng & Thì thầm",
      stylePrompt: "Gentle, intimate, soft-spoken soothing delivery.",
    };
  }
  if (/ngạc nhiên|bất ngờ|tò mò|hỏi|surpris|curious|wait|惊讶|好奇/.test(n)) {
    return {
      emotion: "Ngạc nhiên & Tò mò",
      stylePrompt: "Surprised, intrigued, curious and expressive inflection.",
    };
  }
  if (/tức giận|căng thẳng|kịch tính|gắt|hét|angry|intense|urgent|dramatic|紧张|愤怒/.test(n)) {
    return {
      emotion: "Căng thẳng & Kịch tính",
      stylePrompt: "Intense, dramatic, urgent cinematic tone with heightened emotion.",
    };
  }
  if (/nghiêm|kiên định|quyết đoán|chuyên nghiệp|tự tin|firm|confident|serious|沉稳|坚定/.test(n)) {
    return {
      emotion: "Nghiêm nghị & Quyết đoán",
      stylePrompt: "Firm, authoritative, confident and serious tone with crisp pronunciation.",
    };
  }
  return {
    emotion: "Tự nhiên & Truyền cảm",
    stylePrompt: "Natural, warm, expressive human delivery with clear studio articulation.",
  };
}

/**
 * Deterministic multi-speaker script analyzer used as an instant resilient fallback.
 */
export function parseScriptLocally(rawText: string): AnalyzedScriptResult {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const charMap = new Map<string, ScriptCharacter>();
  const segments: ScriptSegment[] = [];
  const detectedLangSet = new Set<LanguageCode>();

  const maleVoices: VoiceId[] = ["Charon", "Puck", "Fenrir"];
  const femaleVoices: VoiceId[] = ["Kore", "Zephyr"];
  let maleCount = 0;
  let femaleCount = 0;

  const getOrCreateCharacter = (
    name: string,
    roleType: "narrator" | "character",
    sampleText: string
  ): ScriptCharacter => {
    const key = name.toLowerCase();
    const existing = charMap.get(key);
    if (existing) return existing;

    const gender: "male" | "female" =
      roleType === "narrator" ? "male" : inferGender(name, sampleText);
    const voiceName: VoiceId =
      gender === "female"
        ? femaleVoices[femaleCount++ % femaleVoices.length]
        : maleVoices[maleCount++ % maleVoices.length];

    const newChar: ScriptCharacter = {
      id: `char_${charMap.size + 1}`,
      name,
      gender,
      roleType,
      voiceName,
      personaDescription:
        roleType === "narrator"
          ? "Giọng dẫn chuyện trầm ấm, rõ ràng và giàu chiều sâu"
          : gender === "female"
          ? "Giọng nữ trong trẻo, tự nhiên và giàu biểu cảm"
          : "Giọng nam đĩnh đạc, sắc nét và truyền cảm",
      defaultSpeed: 1.0,
      defaultPitch: 0,
      defaultEmotion: "Tự nhiên & Truyền cảm",
    };

    charMap.set(key, newChar);
    return newChar;
  };

  const speakerRegex = /^\[?([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,28}?)\]?(?:\s*[(\[（]([^)\]）]+)[)\]）])?\s*[:：]\s*(.+)$/;

  lines.forEach((line, idx) => {
    const cleanedLine = line.replace(new RegExp(SILENCE_TAG_REGEX.source, "gi"), "").trim();
    if (!cleanedLine) return;

    const match = cleanedLine.match(speakerRegex);
    let speakerName = "Người dẫn chuyện";
    let roleType: "narrator" | "character" = "narrator";
    let stageNote = "";
    let spokenText = cleanedLine;

    if (match) {
      speakerName = match[1].trim();
      stageNote = (match[2] || "").trim();
      spokenText = match[3].trim();
      const isNarratorName = /^(người dẫn chuyện|dẫn chuyện|narrator|旁白)$/i.test(speakerName);
      roleType = isNarratorName ? "narrator" : "character";
    } else {
      const inlineNoteMatch = cleanedLine.match(/^[(\[（]([^)\]）]+)[)\]）]\s*(.+)$/);
      if (inlineNoteMatch) {
        stageNote = inlineNoteMatch[1].trim();
        spokenText = inlineNoteMatch[2].trim();
      }
    }

    const inlineNotes: string[] = [];
    if (stageNote) inlineNotes.push(stageNote);
    spokenText = spokenText
      .replace(/[(\[（]([^)\]）]{1,35})[)\]）]/g, (_m, note) => {
        inlineNotes.push(note);
        return " ";
      })
      .replace(/\s+/g, " ")
      .trim();

    if (!spokenText) return;

    const lang = detectLineLanguage(spokenText);
    detectedLangSet.add(lang);

    const char = getOrCreateCharacter(speakerName, roleType, spokenText);
    const { emotion, stylePrompt } = mapNoteToEmotion(inlineNotes.join(" "));

    segments.push({
      id: `seg_${idx + 1}`,
      characterId: char.id,
      speakerName: char.name,
      text: spokenText,
      language: lang,
      emotion,
      stylePrompt,
      speed: char.defaultSpeed,
      pitch: char.defaultPitch,
      status: "idle",
    });
  });

  const characters = Array.from(charMap.values());
  const detectedLanguages = Array.from(detectedLangSet);

  return {
    suggestedTitle: "ban-thu-long-tieng-ai",
    summary: `Kịch bản gồm ${characters.length} vai diễn và ${segments.length} câu thoại.`,
    detectedLanguages: detectedLanguages.length > 0 ? detectedLanguages : ["vi"],
    characters,
    segments,
  };
}
