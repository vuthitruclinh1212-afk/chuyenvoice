import { GoogleGenAI } from "@google/genai";

const VALID_VOICES = ["Puck", "Charon", "Fenrir", "Kore", "Zephyr"] as const;
type VoiceId = (typeof VALID_VOICES)[number];
type LanguageCode = "vi" | "en" | "zh";

/**
 * Case-insensitive lookup for the Gemini API key in process.env.
 * Supports GEMINI_API_KEY, Gemini_API_Key, gemini_api_key, GOOGLE_API_KEY, VITE_GEMINI_API_KEY, etc.
 */
export function resolveGeminiApiKey(): string | undefined {
  const directCandidates = [
    process.env.GEMINI_API_KEY,
    process.env.Gemini_API_Key,
    process.env.gemini_api_key,
    process.env.GOOGLE_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.API_KEY,
  ];
  for (const candidate of directCandidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }

  for (const [key, val] of Object.entries(process.env)) {
    const lower = key.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (
      (lower === "geminiapikey" ||
        lower === "googleapikey" ||
        lower === "vitegeminiapikey" ||
        lower.includes("geminiapi") ||
        lower.includes("geminikey")) &&
      typeof val === "string" &&
      val.trim().length > 0
    ) {
      return val.trim();
    }
  }
  return undefined;
}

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

function detectLineLanguage(text: string): LanguageCode {
  if (/[\u4e00-\u9fff]/.test(text)) return "zh";
  if (/[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđ]/i.test(text)) return "vi";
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

function fallbackAnalyzeScript(rawText: string) {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const charMap = new Map<string, any>();
  const segments: any[] = [];
  const detectedLangSet = new Set<LanguageCode>();

  const maleVoices: VoiceId[] = ["Charon", "Puck", "Fenrir"];
  const femaleVoices: VoiceId[] = ["Kore", "Zephyr"];
  let maleCount = 0;
  let femaleCount = 0;

  const getOrCreateCharacter = (name: string, roleType: "narrator" | "character", sampleText: string) => {
    const key = name.toLowerCase();
    const existing = charMap.get(key);
    if (existing) return existing;

    const gender: "male" | "female" = roleType === "narrator" ? "male" : inferGender(name, sampleText);
    const voiceName: VoiceId =
      gender === "female"
        ? femaleVoices[femaleCount++ % femaleVoices.length]
        : maleVoices[maleCount++ % maleVoices.length];

    const newChar = {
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
      const inlineNoteMatch = line.match(/^[(\[（]([^)\]）]+)[)\]）]\s*(.+)$/);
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

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default async function handler(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { text } = body;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Vui lòng nhập văn bản cần phân tích và chuyển giọng nói." });
    }

    const apiKey = resolveGeminiApiKey();
    if (!apiKey) {
      return res.status(200).json(fallbackAnalyzeScript(text));
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const prompt = `Bạn là đạo diễn âm thanh và chuyên gia phân tích kịch bản lồng tiếng đa ngôn ngữ (Tiếng Việt, Tiếng Anh, Tiếng Trung).
Hãy phân tích văn bản người dùng cung cấp và bóc tách thành danh sách các vai diễn (nhân vật / người dẫn chuyện) cùng từng câu thoại theo đúng thứ tự xuất hiện.

QUY TẮC:
1. Nhận diện vai diễn (characters):
   - Lời dẫn hoặc đoạn mô tả không thuộc lời thoại nhân vật -> gán cho vai "Người dẫn chuyện" (roleType: "narrator").
   - Lời thoại nhân vật -> suy luận giới tính ("male" hoặc "female") dựa trên tên, đại từ xưng hô và ngữ cảnh (roleType: "character").
   - Phân bổ giọng đọc (voiceName) khác nhau cho các vai:
     + Giọng NAM ("male"): chọn từ ["Charon", "Puck", "Fenrir"] ("Charon" trầm ấm đĩnh đạc, "Puck" trẻ trung linh hoạt, "Fenrir" dày mạnh mẽ).
     + Giọng NỮ ("female"): chọn từ ["Kore", "Zephyr"] ("Kore" trong trẻo truyền cảm, "Zephyr" dịu dàng ấm áp).
   - defaultSpeed: từ 0.85 đến 1.15 (mặc định 1.0).
   - defaultPitch: từ -3 đến 3 (mặc định 0).
   - defaultEmotion: chọn 1 trong ["Tự nhiên & Truyền cảm", "Hào hứng & Vui tươi", "Trầm lắng & Xúc động", "Nghiêm nghị & Quyết đoán", "Ngạc nhiên & Tò mò", "Căng thẳng & Kịch tính", "Dịu dàng & Thì thầm"].
2. Xử lý câu thoại (segments):
   - Trường "text" CHỈ CHỨA đúng phần lời sẽ được đọc thành tiếng. KHÔNG đưa tên người nói ở đầu câu (như "Minh:", "Lan:") hoặc ghi chú trong ngoặc (như "(trầm ấm)") vào "text".
   - Chuyển sắc thái trong ngoặc vào "emotion" (tiếng Việt) và "stylePrompt" (tiếng Anh, ví dụ: "Warm, emotional, clear studio articulation").
   - Trường "language": mã ngôn ngữ của câu ("vi", "en", hoặc "zh").

Trả về DUY NHẤT 1 đối tượng JSON đúng cấu trúc sau:
{
  "suggestedTitle": "ten-file-khong-dau",
  "summary": "Tóm tắt 1 câu bằng tiếng Việt",
  "detectedLanguages": ["vi"],
  "characters": [
    {
      "id": "char_1",
      "name": "Tên vai",
      "gender": "male",
      "roleType": "narrator",
      "voiceName": "Charon",
      "personaDescription": "Mô tả chất giọng",
      "defaultSpeed": 1.0,
      "defaultPitch": 0,
      "defaultEmotion": "Tự nhiên & Truyền cảm"
    }
  ],
  "segments": [
    {
      "id": "seg_1",
      "characterId": "char_1",
      "speakerName": "Tên vai",
      "text": "Nội dung câu đọc",
      "language": "vi",
      "emotion": "Tự nhiên & Truyền cảm",
      "stylePrompt": "Warm, clear narrative delivery"
    }
  ]
}

VĂN BẢN CẦN PHÂN TÍCH:
${text.trim()}`;

    let response: any = null;
    const analysisModels = ["gemini-3.5-flash-lite", "gemini-4-hydrogen"];

    for (let attempt = 0; attempt < analysisModels.length; attempt++) {
      try {
        response = await withTimeout(
          ai.models.generateContent({
            model: analysisModels[attempt],
            contents: prompt,
            config: {
              responseMimeType: "application/json",
            },
          }),
          14000,
          "Timeout on script analysis"
        );
        if (response?.text) {
          break;
        }
      } catch (_err) {
        if (attempt < analysisModels.length - 1) {
          await sleep(700);
        }
      }
    }

    if (!response?.text) {
      return res.status(200).json(fallbackAnalyzeScript(text));
    }

    const rawJson = (response.text ?? "{}").trim();
    const parsed = JSON.parse(rawJson);

    if (Array.isArray(parsed.characters)) {
      parsed.characters = parsed.characters.map((char: any, idx: number) => {
        const isFemale = char.gender === "female";
        let voice = char.voiceName;
        if (!VALID_VOICES.includes(voice)) {
          voice = isFemale ? (idx % 2 === 0 ? "Kore" : "Zephyr") : (idx % 2 === 0 ? "Charon" : "Puck");
        }
        const speed = typeof char.defaultSpeed === "number" ? Math.min(1.5, Math.max(0.75, char.defaultSpeed)) : 1.0;
        const pitch = typeof char.defaultPitch === "number" ? Math.min(6, Math.max(-6, Math.round(char.defaultPitch))) : 0;
        return {
          id: char.id || `char_${idx + 1}`,
          name: char.name || `Vai ${idx + 1}`,
          gender: isFemale ? "female" : "male",
          roleType: char.roleType === "narrator" ? "narrator" : "character",
          voiceName: voice,
          personaDescription: char.personaDescription || "Giọng đọc phòng thu rõ ràng, truyền cảm",
          defaultSpeed: Number(speed.toFixed(2)),
          defaultPitch: pitch,
          defaultEmotion: char.defaultEmotion || "Tự nhiên & Truyền cảm",
        };
      });
    }

    return res.status(200).json(parsed);
  } catch (_error: any) {
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      if (body?.text) {
        return res.status(200).json(fallbackAnalyzeScript(body.text));
      }
    } catch {
      // ignore
    }
    return res.status(500).json({
      error: "Không thể phân tích văn bản lúc này. Vui lòng thử lại sau giây lát.",
    });
  }
}
