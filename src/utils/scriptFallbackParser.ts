import { AnalyzedScriptResult, LanguageCode, ScriptCharacter, ScriptSegment, VoiceId } from "../types/studio";

const FEMALE_KEYWORDS = [
  "lan", "mai", "hương", "huong", "linh", "thảo", "thao", "hà", "ha", "ngọc", "ngoc",
  "trang", "vy", "yến", "yen", "nhung", "hạnh", "hanh", "nga", "thúy", "thuy", "ân",
  "cô", "bà", "chị", "em gái", "mẹ", "nàng", "nữ",
  "elena", "sarah", "emma", "olivia", "sophia", "anna", "alice", "mary", "lisa", "jessica", "rachel", "claire", "lady", "woman", "girl", "mother", "sister",
  "苏晴", "小雨", "芳", "娜", "敏", "静", "丽", "淑", "婷", "晴", "雪", "女", "姐", "妈", "姑娘", "女士", "小姐"
];

const MALE_KEYWORDS = [
  "minh", "nam", "hoàng", "hoang", "hùng", "hung", "tuấn", "tuan", "dũng", "dung",
  "hải", "hai", "long", "khang", "bảo", "bao", "quân", "quan", "đức", "duc", "thắng",
  "anh", "ông", "chú", "bác", "cậu", "cha", "bố", "chàng",
  "alex", "david", "john", "michael", "james", "robert", "william", "daniel", "mark", "paul", "kevin", "brian", "man", "boy", "father", "brother",
  "林峰", "陈伟", "张", "伟", "强", "磊", "军", "勇", "杰", "峰", "浩", "男", "哥", "爸", "先生", "公子"
];

export function detectLineLanguage(text: string): LanguageCode {
  if (/[\u4e00-\u9fff]/.test(text)) {
    return "zh";
  }
  if (/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(text)) {
    return "vi";
  }
  return "en";
}

function inferGender(name: string, sampleText: string): "male" | "female" {
  const lowerName = name.toLowerCase().trim();
  for (const kw of FEMALE_KEYWORDS) {
    if (lowerName.includes(kw)) return "female";
  }
  for (const kw of MALE_KEYWORDS) {
    if (lowerName.includes(kw)) return "male";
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
 * Deterministic multi-speaker script analyzer used as an instant resilient fallback
 * whenever the cloud LLM is rate-limited or unreachable.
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

  // Match patterns like: "Minh (trầm ấm): Lời thoại..." or "林峰（温和）：..." or "Alex: Hello"
  const speakerRegex = /^([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,28}?)(?:\s*[(\[（]([^)\]）]+)[)\]）])?\s*[:：]\s*(.+)$/;

  lines.forEach((line, idx) => {
    const match = line.match(speakerRegex);
    let speakerName = "Người dẫn chuyện";
    let roleType: "narrator" | "character" = "narrator";
    let stageNote = "";
    let spokenText = line;

    if (match) {
      speakerName = match[1].trim();
      stageNote = (match[2] || "").trim();
      spokenText = match[3].trim();
      const isNarratorName = /^(người dẫn chuyện|dẫn chuyện|narrator|旁白)$/i.test(speakerName);
      roleType = isNarratorName ? "narrator" : "character";
    } else {
      // Check if inline stage note exists at start of line, e.g. "(trầm ấm) Đêm thu..."
      const inlineNoteMatch = line.match(/^[(\[（]([^)\]）]+)[)\]）]\s*(.+)$/);
      if (inlineNoteMatch) {
        stageNote = inlineNoteMatch[1].trim();
        spokenText = inlineNoteMatch[2].trim();
      }
    }

    // Strip any remaining bracketed stage cues from spokenText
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
