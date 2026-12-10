import { GoogleGenAI } from "@google/genai";

const VALID_VOICES = ["Puck", "Charon", "Fenrir", "Kore", "Zephyr"] as const;
type VoiceId = (typeof VALID_VOICES)[number];

/**
 * Case-insensitive lookup for the Gemini API key in process.env.
 * Supports GEMINI_API_KEY, Gemini_API_Key, gemini_api_key, GOOGLE_API_KEY, VITE_GEMINI_API_KEY, etc.
 */
function resolveGeminiApiKey(): string | undefined {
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

const TTS_CACHE_MAX = 80;
const ttsAudioCache = new Map<string, string>();

function getCachedTts(key: string): string | undefined {
  const hit = ttsAudioCache.get(key);
  if (hit) {
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, hit);
  }
  return hit;
}

function setCachedTts(key: string, audioBase64: string) {
  if (ttsAudioCache.size >= TTS_CACHE_MAX) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, audioBase64);
}

const FEMALE_HINTS = [
  "lan", "mai", "hương", "huong", "linh", "thảo", "thao", "hà", "ha", "ngọc", "ngoc",
  "trang", "vy", "yến", "yen", "nhung", "hạnh", "hanh", "nga", "thúy", "thuy", "ân",
  "cô", "bà", "chị", "em gái", "mẹ", "nàng", "nữ",
  "elena", "sarah", "emma", "olivia", "sophia", "anna", "alice", "mary", "lisa", "jessica", "rachel", "claire", "woman", "girl", "mother", "sister",
  "苏晴", "小雨", "芳", "娜", "敏", "静", "丽", "淑", "婷", "晴", "雪", "女", "姐", "妈", "姑娘", "女士", "小姐"
];

const MALE_HINTS = [
  "minh", "nam", "hoàng", "hoang", "hùng", "hung", "tuấn", "tuan", "dũng", "dung",
  "hải", "hai", "long", "khang", "bảo", "bao", "quân", "quan", "đức", "duc", "thắng",
  "anh", "ông", "chú", "bác", "cậu", "cha", "bố", "chàng",
  "alex", "david", "john", "michael", "james", "robert", "william", "daniel", "mark", "paul", "kevin", "man", "boy", "father", "brother",
  "林峰", "陈伟", "张", "伟", "强", "磊", "军", "勇", "杰", "峰", "浩", "男", "哥", "爸", "先生"
];

function inferGenderLocal(speakerName: string, textSample: string): "male" | "female" {
  const lowerName = speakerName.toLowerCase().trim();
  for (const kw of FEMALE_HINTS) {
    if (lowerName.includes(kw)) return "female";
  }
  for (const kw of MALE_HINTS) {
    if (lowerName.includes(kw)) return "male";
  }
  const lowerText = textSample.toLowerCase();
  if (/\b(em|cô|chị|nàng|she|her|她)\b/.test(lowerText) && !/\b(anh|ông|he|him|他)\b/.test(lowerText)) {
    return "female";
  }
  return "male";
}

interface ParsedTurn {
  speakerTag: "Nam" | "Nu";
  cleanText: string;
}

/**
 * Lightweight zero-token local parser that groups full text into Male ("Nam") and Female ("Nu")
 * turns so the entire script is synthesized in ONE SINGLE TTS API call.
 */
function buildCompactMultiSpeakerTurns(rawText: string): {
  turns: ParsedTurn[];
  hasBothGenders: boolean;
  singleGender: "male" | "female";
} {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const speakerGenderCache = new Map<string, "male" | "female">();
  const speakerRegex = /^([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,28}?)(?:\s*[(\[（]([^)\]）]+)[)\]）])?\s*[:：]\s*(.+)$/;

  const rawTurns: ParsedTurn[] = [];
  let hasMale = false;
  let hasFemale = false;

  for (const line of lines) {
    const match = line.match(speakerRegex);
    let gender: "male" | "female" = "male";
    let spoken = line;

    if (match) {
      const name = match[1].trim();
      spoken = match[3].trim();
      const isNarrator = /^(người dẫn chuyện|dẫn chuyện|narrator|旁白)$/i.test(name);
      if (isNarrator) {
        gender = "male";
      } else {
        const key = name.toLowerCase();
        if (!speakerGenderCache.has(key)) {
          speakerGenderCache.set(key, inferGenderLocal(name, spoken));
        }
        gender = speakerGenderCache.get(key)!;
      }
    }

    // Remove stage directions in parentheses like "(trầm ấm)" so they aren't spoken aloud
    spoken = spoken
      .replace(/[(\[（][^)\]）]{1,35}[)\]）]/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!spoken) continue;

    if (gender === "female") hasFemale = true;
    else hasMale = true;

    const tag: "Nam" | "Nu" = gender === "female" ? "Nu" : "Nam";

    // Merge consecutive lines of the same gender to minimize part count & token overhead
    const prev = rawTurns[rawTurns.length - 1];
    if (prev && prev.speakerTag === tag) {
      prev.cleanText += " " + spoken;
    } else {
      rawTurns.push({ speakerTag: tag, cleanText: spoken });
    }
  }

  return {
    turns: rawTurns,
    hasBothGenders: hasMale && hasFemale,
    singleGender: hasFemale && !hasMale ? "female" : "male",
  };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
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

function formatCleanTtsError(error: any): { status: number; message: string } {
  const rawStatus = typeof error?.status === "number" ? error.status : 500;
  const raw = typeof error?.message === "string" ? error.message : "";

  if (rawStatus === 429 || raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "API Key đã chạm giới hạn tần suất gọi miễn phí (429). Vui lòng đợi khoảng 15–20 giây rồi bấm tạo lại.",
    };
  }

  if (rawStatus === 403 || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 400,
      message:
        "API Key không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra lại GEMINI_API_KEY.",
    };
  }

  if (rawStatus === 503 || raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return {
      status: 429,
      message:
        "Máy chủ giọng nói AI đang bận tạm thời (503). Vui lòng bấm thử lại sau vài giây.",
    };
  }

  return {
    status: 500,
    message: raw || "Lỗi khi tạo giọng nói. Vui lòng thử lại sau giây lát.",
  };
}

export default async function handler(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const apiKey = resolveGeminiApiKey();
    if (!apiKey) {
      return res.status(400).json({
        error:
          "Chưa tìm thấy biến môi trường GEMINI_API_KEY (hoặc Gemini_API_Key) trên máy chủ. Nếu dùng Vercel, hãy bấm Redeploy sau khi thêm biến môi trường.",
      });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const {
      text,
      mode = "auto_multi", // "auto_multi" | "single"
      maleVoice = "Charon",
      femaleVoice = "Kore",
      singleVoice = "Kore",
      stylePrompt = "Natural, clear, expressive",
    } = body;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Vui lòng nhập văn bản cần chuyển thành giọng nói." });
    }

    const chosenMale: VoiceId = VALID_VOICES.includes(maleVoice) ? maleVoice : "Charon";
    const chosenFemale: VoiceId = VALID_VOICES.includes(femaleVoice) ? femaleVoice : "Kore";
    const chosenSingle: VoiceId = VALID_VOICES.includes(singleVoice) ? singleVoice : "Kore";

    // Ultra-compact style string (< 8 words) to save maximum input tokens
    const compactStyle = String(stylePrompt || "Natural expressive").slice(0, 60);

    const cacheKey = `${mode}|${chosenMale}|${chosenFemale}|${chosenSingle}|${compactStyle}|${text.trim()}`;
    const cachedAudio = getCachedTts(cacheKey);
    if (cachedAudio) {
      return res.status(200).json({
        audioBase64: cachedAudio,
        mimeType: "audio/wav",
        cached: true,
      });
    }

    const ttsAi = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const parsed = buildCompactMultiSpeakerTurns(text);
    const useMultiSpeaker = mode === "auto_multi" && parsed.hasBothGenders && parsed.turns.length > 1;

    let base64Audio: string | undefined;
    let lastErr: any = null;

    if (useMultiSpeaker) {
      // ONE single API call for the entire multi-speaker dialogue using multiSpeakerVoiceConfig
      const multiParts = parsed.turns.map((t) => ({
        text: `${t.speakerTag}: ${t.cleanText}`,
        speechMetadata: {
          speaker: t.speakerTag,
          style: compactStyle,
        },
      }));

      const modelsToTry = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
      for (let i = 0; i < modelsToTry.length; i++) {
        if (i > 0) await sleep(1500);
        try {
          const response = await withTimeout(
            ttsAi.models.generateContent({
              model: modelsToTry[i],
              contents: [{ role: "user", parts: multiParts }],
              config: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  multiSpeakerVoiceConfig: {
                    speakerVoiceConfigs: [
                      {
                        speaker: "Nam",
                        voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenMale } },
                      },
                      {
                        speaker: "Nu",
                        voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenFemale } },
                      },
                    ],
                  },
                },
              },
            }),
            35000,
            "Multi-speaker TTS timeout"
          );
          base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (base64Audio) break;
        } catch (err: any) {
          lastErr = err;
        }
      }
    }

    // If single speaker mode (or fallback if multi-speaker call hit a temporary limit),
    // synthesize the entire text in ONE single-speaker call
    if (!base64Audio) {
      const cleanFullText =
        parsed.turns.length > 0
          ? parsed.turns.map((t) => t.cleanText).join(" ")
          : text.trim();

      const activeVoice: VoiceId =
        mode === "single"
          ? chosenSingle
          : parsed.singleGender === "female"
          ? chosenFemale
          : chosenMale;

      const singleAttempts = [
        { model: "gemini-3.8-flash-lite-tts", wait: 0 },
        { model: "gemini-3.8-flash-tts", wait: 1500 },
        { model: "gemini-3.8-flash-lite-tts", wait: 3000 },
      ];

      for (const attempt of singleAttempts) {
        if (attempt.wait > 0) await sleep(attempt.wait);
        try {
          const response = await withTimeout(
            ttsAi.models.generateContent({
              model: attempt.model,
              contents: [
                {
                  role: "user",
                  parts: [
                    {
                      text: cleanFullText,
                      speechMetadata: { style: compactStyle },
                    },
                  ],
                },
              ],
              config: {
                responseModalities: ["AUDIO"],
                speechConfig: {
                  voiceConfig: {
                    prebuiltVoiceConfig: { voiceName: activeVoice },
                  },
                },
              },
            }),
            35000,
            "Single-speaker TTS timeout"
          );
          base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (base64Audio) break;
        } catch (err: any) {
          lastErr = err;
        }
      }
    }

    if (!base64Audio) {
      throw lastErr || new Error("Mô hình chưa trả về dữ liệu âm thanh.");
    }

    setCachedTts(cacheKey, base64Audio);

    return res.status(200).json({
      audioBase64: base64Audio,
      mimeType: "audio/wav",
      modeUsed: useMultiSpeaker ? "multi_speaker_1_call" : "single_speaker_1_call",
    });
  } catch (error: any) {
    const formatted = formatCleanTtsError(error);
    return res.status(formatted.status).json({ error: formatted.message });
  }
}
