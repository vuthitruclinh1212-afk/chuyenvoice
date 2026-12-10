import dotenv from "dotenv";
dotenv.config();

import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client required for speechMetadata and speechConfig in @google/genai 3.x
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const VALID_VOICES = ["Puck", "Charon", "Fenrir", "Kore", "Zephyr"] as const;

// In-memory LRU cache for synthesized TTS segments to prevent redundant API calls and 429 rate limits
const TTS_CACHE_MAX = 120;
const ttsAudioCache = new Map<string, { audioBase64: string; appliedStyle: string }>();

function getCachedTts(key: string) {
  const hit = ttsAudioCache.get(key);
  if (hit) {
    // Refresh LRU order
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, hit);
  }
  return hit;
}

function setCachedTts(key: string, value: { audioBase64: string; appliedStyle: string }) {
  if (ttsAudioCache.size >= TTS_CACHE_MAX) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (oldestKey) ttsAudioCache.delete(oldestKey);
  }
  ttsAudioCache.set(key, value);
}

// Paced request queue so concurrent or rapid-fire TTS requests never exceed per-second burst limits
let lastTtsCallTimestamp = 0;
let ttsQueuePromise: Promise<any> = Promise.resolve();
const MIN_TTS_INTERVAL_MS = 1100;

function enqueuePacedTts<T>(task: () => Promise<T>): Promise<T> {
  const next = ttsQueuePromise.then(async () => {
    const now = Date.now();
    const elapsed = now - lastTtsCallTimestamp;
    if (elapsed < MIN_TTS_INTERVAL_MS) {
      await sleep(MIN_TTS_INTERVAL_MS - elapsed);
    }
    lastTtsCallTimestamp = Date.now();
    return task();
  });
  ttsQueuePromise = next.catch(() => {});
  return next;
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

function formatCleanApiError(error: any, fallbackMessage: string): { status: number; message: string } {
  const status = typeof error?.status === "number" ? error.status : 500;
  const raw = typeof error?.message === "string" ? error.message : "";

  if (status === 429 || raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Đã đạt giới hạn tần suất gọi API miễn phí (429 Resource Exhausted). Vui lòng đợi khoảng 15–30 giây rồi bấm thử lại, hoặc chọn API Key có bật thanh toán (Paid Tier) trong mục Settings > Secrets để tăng hạn mức tạo giọng nói.",
    };
  }

  if (status === 403 || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: status === 403 ? 403 : 400,
      message:
        "API Key không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra lại API Key trong bảng Settings > Secrets.",
    };
  }

  if (status === 503 || raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return {
      status: 503,
      message:
        "Máy chủ giọng nói AI đang có lượng truy cập cao đột biến (503). Vui lòng đợi vài giây rồi bấm thử lại.",
    };
  }

  if (!raw) return { status, message: fallbackMessage };
  try {
    if (raw.trim().startsWith("{")) {
      const parsed = JSON.parse(raw);
      if (parsed?.error?.message) {
        return { status, message: parsed.error.message };
      }
    }
  } catch {
    // ignore JSON parse failure
  }
  return { status, message: raw };
}

function buildLanguageInstruction(lang: string): string {
  switch (lang) {
    case "vi":
      return "Native, crystal-clear standard Vietnamese pronunciation with accurate 6 tones, natural phrasing, and warm studio clarity.";
    case "zh":
      return "Native, crystal-clear standard Mandarin Chinese (Putonghua) pronunciation with accurate 4 tones and expressive studio articulation.";
    case "en":
    default:
      return "Native, crystal-clear expressive English pronunciation with natural studio articulation and prosody.";
  }
}

function buildSpeedInstruction(speed: number): string {
  if (speed <= 0.75) {
    return "Very slow, deliberate, paused speaking pace.";
  }
  if (speed < 0.95) {
    return "Slightly slow, calm, unhurried speaking pace.";
  }
  if (speed >= 1.4) {
    return "Rapid, energetic, fast-paced speaking delivery.";
  }
  if (speed > 1.08) {
    return "Brisk, lively, slightly faster than average speaking pace.";
  }
  return "Natural, balanced conversational speaking pace.";
}

function buildPitchInstruction(pitchSemitones: number): string {
  if (pitchSemitones <= -3) {
    return "Deep, low-pitched, resonant chest voice register.";
  }
  if (pitchSemitones < -0.5) {
    return "Slightly lower-pitched, warm vocal register.";
  }
  if (pitchSemitones >= 3) {
    return "Bright, noticeably higher-pitched, light vocal register.";
  }
  if (pitchSemitones > 0.5) {
    return "Slightly higher-pitched, clear and bright vocal register.";
  }
  return "Natural balanced vocal pitch.";
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "15mb" }));

  // 1. Analyze raw text into characters (Male/Female/Narrator), emotions, languages (VI/EN/ZH), pitch, speed, and dialogue segments
  app.post("/api/analyze-script", async (req, res) => {
    try {
      const { text } = req.body;
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Vui lòng nhập văn bản cần phân tích và chuyển giọng nói." });
      }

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
      let lastError: any = null;

      const analysisModels = ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", "gemini-4-hydrogen"];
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
            15000,
            "Timeout on script analysis"
          );
          if (response?.text) {
            break;
          }
        } catch (err: any) {
          lastError = err;
          if (attempt < analysisModels.length - 1) {
            await sleep(1200 * (attempt + 1));
          }
        }
      }

      if (!response?.text) {
        throw lastError || new Error("Máy chủ AI đang bận. Vui lòng thử lại sau vài giây.");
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

      return res.json(parsed);
    } catch (error: any) {
      const formatted = formatCleanApiError(
        error,
        "Không thể phân tích văn bản lúc này. Vui lòng thử lại sau giây lát."
      );
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // 2. Synthesize single segment audio with caching, paced queue, and multi-model exponential backoff
  app.post("/api/synthesize-segment", async (req, res) => {
    try {
      const { text, voiceName, stylePrompt, emotion, language = "vi", speed = 1.0, pitch = 0 } = req.body;

      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Nội dung câu thoại không được để trống." });
      }

      const selectedVoice = VALID_VOICES.includes(voiceName) ? voiceName : "Kore";
      const numericSpeed = typeof speed === "number" ? Math.min(2.0, Math.max(0.5, speed)) : 1.0;
      const numericPitch = typeof pitch === "number" ? Math.min(6, Math.max(-6, pitch)) : 0;

      const langDirective = buildLanguageInstruction(language);
      const speedDirective = buildSpeedInstruction(numericSpeed);
      const pitchDirective = buildPitchInstruction(numericPitch);
      const emotionDirective = stylePrompt || emotion || "Expressive, clear, natural human emotion.";

      const combinedStyle = `${langDirective} ${emotionDirective} ${pitchDirective} ${speedDirective}`;

      // Check server-side LRU cache first (keyed by voice, language, emotion, and text)
      const cacheKey = `${selectedVoice}|${language}|${emotionDirective}|${text.trim()}`;
      const cached = getCachedTts(cacheKey);
      if (cached) {
        return res.json({
          audioBase64: cached.audioBase64,
          mimeType: "audio/wav",
          appliedStyle: cached.appliedStyle,
          cached: true,
        });
      }

      // Alternate between high-throughput gemini-3.8-flash-lite-tts and flagship gemini-3.8-flash-tts
      // so separate model RPM buckets are used and exponential backoff recovers from 429/503 spikes
      const ttsModelPlan = [
        { model: "gemini-3.8-flash-lite-tts", backoffMs: 0 },
        { model: "gemini-3.8-flash-tts", backoffMs: 1800 },
        { model: "gemini-3.8-flash-lite-tts", backoffMs: 3500 },
        { model: "gemini-3.8-flash-tts", backoffMs: 6000 },
      ];

      let base64Audio: string | undefined;
      let lastErr: any = null;

      for (let i = 0; i < ttsModelPlan.length; i++) {
        const { model: modelName, backoffMs } = ttsModelPlan[i];
        if (backoffMs > 0) {
          await sleep(backoffMs);
        }

        try {
          const response = await enqueuePacedTts(() =>
            withTimeout(
              ttsAi.models.generateContent({
                model: modelName,
                contents: [
                  {
                    role: "user",
                    parts: [
                      {
                        text: text.trim(),
                        speechMetadata: {
                          style: combinedStyle,
                        },
                      },
                    ],
                  },
                ],
                config: {
                  responseModalities: ["AUDIO"],
                  speechConfig: {
                    voiceConfig: {
                      prebuiltVoiceConfig: { voiceName: selectedVoice },
                    },
                  },
                },
              }),
              22000,
              `Timeout on ${modelName}`
            )
          );

          base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
          if (base64Audio) {
            break;
          }
        } catch (err: any) {
          lastErr = err;
          // Do not fail immediately on 429/503; continue to next model & backoff slot
        }
      }

      if (!base64Audio) {
        throw lastErr || new Error("Mô hình chưa trả về dữ liệu âm thanh cho câu thoại này.");
      }

      setCachedTts(cacheKey, { audioBase64: base64Audio, appliedStyle: combinedStyle });

      return res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
        appliedStyle: combinedStyle,
      });
    } catch (error: any) {
      const formatted = formatCleanApiError(
        error,
        "Lỗi khi tạo giọng nói. Vui lòng thử lại hoặc kiểm tra API Key trong phần Settings > Secrets."
      );
      return res.status(formatted.status).json({ error: formatted.message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VoxStage Studio server running on http://localhost:${PORT}`);
  });
}

startServer();
