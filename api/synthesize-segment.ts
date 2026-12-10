import { GoogleGenAI } from "@google/genai";

const VALID_VOICES = ["Puck", "Charon", "Fenrir", "Kore", "Zephyr"] as const;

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

const TTS_CACHE_MAX = 120;
const ttsAudioCache = new Map<string, { audioBase64: string; appliedStyle: string }>();

function getCachedTts(key: string) {
  const hit = ttsAudioCache.get(key);
  if (hit) {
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

let lastTtsCallTimestamp = 0;
let ttsQueuePromise: Promise<any> = Promise.resolve();
const MIN_TTS_INTERVAL_MS = 1100;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

function formatCleanTtsError(error: any): { status: number; message: string } {
  const rawStatus = typeof error?.status === "number" ? error.status : 500;
  const raw = typeof error?.message === "string" ? error.message : "";

  if (rawStatus === 429 || raw.includes("429") || raw.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message:
        "Đã đạt giới hạn tần suất gọi API miễn phí (429 Resource Exhausted). Vui lòng đợi khoảng 15–30 giây rồi bấm thử lại, hoặc chọn API Key có bật thanh toán (Paid Tier).",
    };
  }

  if (rawStatus === 403 || raw.includes("PERMISSION_DENIED") || raw.includes("API_KEY_INVALID")) {
    return {
      status: 400,
      message:
        "API Key không hợp lệ hoặc không có quyền truy cập. Vui lòng kiểm tra lại giá trị GEMINI_API_KEY trong Settings > Secrets (hoặc Environment Variables trên Vercel).",
    };
  }

  if (rawStatus === 503 || raw.includes("503") || raw.includes("UNAVAILABLE")) {
    return {
      status: 429,
      message:
        "Máy chủ giọng nói AI đang có lượng truy cập cao đột biến. Vui lòng đợi vài giây rồi bấm thử lại.",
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
          "Chưa tìm thấy biến môi trường GEMINI_API_KEY (hoặc Gemini_API_Key) trên máy chủ. Lưu ý trên Vercel: sau khi thêm biến môi trường trong Project Settings > Environment Variables, bạn bắt buộc phải vào tab Deployments > bấm biểu tượng 3 chấm > chọn Redeploy thì biến mới có hiệu lực.",
      });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { text, voiceName, stylePrompt, emotion, language = "vi", speed = 1.0, pitch = 0 } = body;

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

    const cacheKey = `${selectedVoice}|${language}|${emotionDirective}|${text.trim()}`;
    const cached = getCachedTts(cacheKey);
    if (cached) {
      return res.status(200).json({
        audioBase64: cached.audioBase64,
        mimeType: "audio/wav",
        appliedStyle: cached.appliedStyle,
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

    const ttsModelPlan = [
      { model: "gemini-3.8-flash-lite-tts", backoffMs: 0, useSpeechMetadata: true },
      { model: "gemini-3.8-flash-tts", backoffMs: 1500, useSpeechMetadata: true },
      { model: "gemini-3.8-flash-lite-tts", backoffMs: 3000, useSpeechMetadata: false },
      { model: "gemini-3.8-flash-tts", backoffMs: 5000, useSpeechMetadata: true },
    ];

    let base64Audio: string | undefined;
    let lastErr: any = null;

    for (let i = 0; i < ttsModelPlan.length; i++) {
      const { model: modelName, backoffMs, useSpeechMetadata } = ttsModelPlan[i];
      if (backoffMs > 0) {
        await sleep(backoffMs);
      }

      try {
        const partPayload: any = useSpeechMetadata
          ? {
              text: text.trim(),
              speechMetadata: {
                style: combinedStyle,
              },
            }
          : {
              text: text.trim(),
            };

        const response = await enqueuePacedTts(() =>
          withTimeout(
            ttsAi.models.generateContent({
              model: modelName,
              contents: [
                {
                  role: "user",
                  parts: [partPayload],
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
      }
    }

    if (!base64Audio) {
      throw lastErr || new Error("Mô hình chưa trả về dữ liệu âm thanh cho câu thoại này.");
    }

    setCachedTts(cacheKey, { audioBase64: base64Audio, appliedStyle: combinedStyle });

    return res.status(200).json({
      audioBase64: base64Audio,
      mimeType: "audio/wav",
      appliedStyle: combinedStyle,
    });
  } catch (error: any) {
    const formatted = formatCleanTtsError(error);
    return res.status(formatted.status).json({ error: formatted.message });
  }
}
