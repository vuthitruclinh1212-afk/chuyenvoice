import { GoogleGenAI, Type } from "@google/genai";

/**
 * Self-contained Vercel ESM & Express API handler for Advanced Voice Studio:
 * - action: "clone_voice" -> analyzes 10-30s voice recording with Gemini multimodal audio understanding
 * - action: "synthesize_profile" -> synthesizes text matching a cloned or blended voice profile
 * - action: "speech_to_speech" -> converts user mic recording to AI target voice preserving timing, pauses & emotion
 *
 * NOTE: Zero relative runtime imports outside `/api` for Vercel ESM safety.
 */

const VALID_VOICES = [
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
type VoiceId = (typeof VALID_VOICES)[number];

const VOICE_TRAITS: Record<VoiceId, { gender: "male" | "female"; pitchHint: number; traits: string }> = {
  Charon: { gender: "male", pitchHint: -1.5, traits: "deep, resonant baritone, calm and mysterious" },
  Puck: { gender: "male", pitchHint: 1.0, traits: "bright, youthful, agile and conversational" },
  Fenrir: { gender: "male", pitchHint: -0.8, traits: "commanding, powerful, crisp dramatic projection" },
  Orus: { gender: "male", pitchHint: 0.0, traits: "articulate, studio-clean broadcast anchor" },
  Enceladus: { gender: "male", pitchHint: -0.5, traits: "soft, breathy, warm late-night intimate storytelling" },
  Alnilam: { gender: "male", pitchHint: 0.6, traits: "clear, uplifting, confident resonant timbre" },
  Kore: { gender: "female", pitchHint: 0.0, traits: "crystal clear, expressive, balanced emotional warmth" },
  Zephyr: { gender: "female", pitchHint: -0.6, traits: "gentle, smooth, velvety nocturnal warmth" },
  Aoede: { gender: "female", pitchHint: 0.4, traits: "melodic, lyrical, graceful narrative flow" },
  Leda: { gender: "female", pitchHint: 1.5, traits: "bright, energetic, sparkling youthful tone" },
  Sulafat: { gender: "female", pitchHint: -0.3, traits: "warm, comforting, approachable organic timbre" },
};

function isValidVoice(v: unknown): v is VoiceId {
  return typeof v === "string" && (VALID_VOICES as readonly string[]).includes(v);
}

function resolveGeminiApiKey(): string | undefined {
  const candidates = [
    process.env.GEMINI_API_KEY,
    process.env.Gemini_API_Key,
    process.env.gemini_api_key,
    process.env.GOOGLE_API_KEY,
    process.env.VITE_GEMINI_API_KEY,
    process.env.API_KEY,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && c.trim().length > 0) return c.trim();
  }
  return undefined;
}

function extractPcmFromWavBase64(base64Wav: string): { pcm: Buffer; sampleRate: number } {
  const buf = Buffer.from(base64Wav, "base64");
  let sampleRate = 24000;
  let dataOffset = 44;
  let dataLength = Math.max(0, buf.length - 44);

  if (buf.length >= 44 && buf.toString("ascii", 0, 4) === "RIFF") {
    let offset = 12;
    while (offset + 8 <= buf.length) {
      const id = buf.toString("ascii", offset, offset + 4);
      const size = buf.readUInt32LE(offset + 4);
      if (id === "fmt ") {
        sampleRate = buf.readUInt32LE(offset + 12) || 24000;
      } else if (id === "data") {
        dataOffset = offset + 8;
        dataLength = Math.min(size, buf.length - dataOffset);
        break;
      }
      offset += 8 + size + (size % 2);
    }
  } else {
    dataOffset = 0;
    dataLength = buf.length;
  }

  return {
    pcm: buf.subarray(dataOffset, dataOffset + dataLength),
    sampleRate,
  };
}

function wrapPcmToWavBuffer(pcm: Buffer, sampleRate = 24000): Buffer {
  const header = Buffer.alloc(44);
  const byteRate = sampleRate * 2;
  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]);
}

function extractAllAudioPcmFromResponse(response: any): { pcm: Buffer; sampleRate: number } | null {
  const parts = response?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return null;
  const pcmList: Buffer[] = [];
  let sampleRate = 24000;
  for (const part of parts) {
    const data = part?.inlineData?.data;
    if (typeof data === "string" && data.length > 0) {
      const extracted = extractPcmFromWavBase64(data);
      if (extracted.pcm.length > 0) {
        sampleRate = extracted.sampleRate || sampleRate;
        pcmList.push(extracted.pcm);
      }
    }
  }
  if (pcmList.length === 0) return null;
  return {
    pcm: pcmList.length === 1 ? pcmList[0] : Buffer.concat(pcmList),
    sampleRate,
  };
}

async function synthesizePartsWithFallback(
  ttsAi: GoogleGenAI,
  voiceName: VoiceId,
  parts: { text: string; speechMetadata?: { style?: string } }[]
): Promise<{ pcm: Buffer; sampleRate: number }> {
  const models = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
  let lastErr: any = null;
  for (let i = 0; i < models.length; i++) {
    try {
      const res = await ttsAi.models.generateContent({
        model: models[i],
        contents: [{ role: "user", parts }],
        config: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName },
            },
          },
        },
      });
      const audio = extractAllAudioPcmFromResponse(res);
      if (audio) return audio;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error("Không tạo được âm thanh từ mô hình TTS.");
}

function formatStudioError(error: any): { status: number; message: string } {
  const rawStatus = typeof error?.status === "number" ? error.status : 500;
  const msg = String(error?.message || error || "");
  if (rawStatus === 429 || msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
    return {
      status: 429,
      message: "API Key đã chạm giới hạn tần suất tạm thời (429). Vui lòng đợi vài giây rồi thử lại.",
    };
  }
  return {
    status: rawStatus >= 400 && rawStatus < 600 ? rawStatus : 500,
    message: msg || "Lỗi xử lý phòng thu giọng nói AI.",
  };
}

export default async function handler(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const apiKey = resolveGeminiApiKey();
    if (!apiKey) {
      return res.status(400).json({ error: "Thiếu GEMINI_API_KEY trên máy chủ." });
    }

    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { action } = body;

    const ai = new GoogleGenAI({
      apiKey,
      apiVersion: "v1beta",
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });

    // 1. VOICE CLONE ANALYZER (from 10-30s sample recording)
    if (action === "clone_voice") {
      const { audioBase64, mimeType = "audio/wav" } = body;
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "Vui lòng tải lên hoặc thu âm đoạn giọng mẫu." });
      }

      const analysisPrompt = `Analyze the speaker's voice in this audio clip carefully so a TTS engine can emulate their vocal timbre, cadence, resonance, pitch register, warmth, breathiness, and accent.
Pick the single closest base voice from this exact catalog:
${VALID_VOICES.map((v) => `- ${v} (${VOICE_TRAITS[v].gender}): ${VOICE_TRAITS[v].traits}`).join("\n")}

Return strict JSON matching the schema.`;

      const resp = await ai.models.generateContent({
        model: "gemini-helium",
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { data: audioBase64, mimeType } },
              { text: analysisPrompt },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              gender: { type: Type.STRING, enum: ["male", "female"] },
              closestBaseVoice: { type: Type.STRING, enum: [...VALID_VOICES] },
              estimatedPitchShiftSemitones: { type: Type.NUMBER },
              speakingRate: { type: Type.NUMBER },
              voicePersonaPrompt: { type: Type.STRING },
              profileSummaryVi: { type: Type.STRING },
            },
            required: [
              "gender",
              "closestBaseVoice",
              "estimatedPitchShiftSemitones",
              "speakingRate",
              "voicePersonaPrompt",
              "profileSummaryVi",
            ],
          },
        },
      });

      const parsed = JSON.parse(resp.text || "{}");
      const baseVoice: VoiceId = isValidVoice(parsed.closestBaseVoice)
        ? parsed.closestBaseVoice
        : parsed.gender === "male"
        ? "Charon"
        : "Kore";
      const pitchShift = Math.max(
        -4,
        Math.min(4, Number(parsed.estimatedPitchShiftSemitones) || 0)
      );
      const speed = Math.max(0.8, Math.min(1.25, Number(parsed.speakingRate) || 1.0));

      return res.status(200).json({
        gender: parsed.gender === "male" ? "male" : "female",
        baseVoice,
        pitchShiftSemitones: Math.round(pitchShift * 10) / 10,
        speedFactor: Math.round(speed * 100) / 100,
        stylePrompt: String(parsed.voicePersonaPrompt || VOICE_TRAITS[baseVoice].traits).slice(0, 140),
        summaryVi:
          String(parsed.profileSummaryVi || "") ||
          `Giọng mô phỏng gần nhất với nền ${baseVoice}, độ cao ${pitchShift >= 0 ? "+" : ""}${pitchShift.toFixed(1)} st.`,
      });
    }

    // 2. SYNTHESIZE CUSTOM CLONED OR BLENDED VOICE PROFILE
    if (action === "synthesize_profile") {
      const { text, baseVoice = "Kore", secondaryVoice, blendRatio = 60, stylePrompt = "" } = body;
      const cleanText = String(text || "").trim();
      if (!cleanText) {
        return res.status(400).json({ error: "Vui lòng nhập câu thoại để đọc thử bằng hồ sơ giọng." });
      }

      const primary: VoiceId = isValidVoice(baseVoice) ? baseVoice : "Kore";
      let combinedStyle = String(stylePrompt || VOICE_TRAITS[primary].traits);

      if (secondaryVoice && isValidVoice(secondaryVoice) && secondaryVoice !== primary) {
        const pctA = Math.max(10, Math.min(90, Math.round(Number(blendRatio) || 60)));
        const pctB = 100 - pctA;
        combinedStyle = `Blend ${pctA}% (${VOICE_TRAITS[primary].traits}) with ${pctB}% (${VOICE_TRAITS[secondaryVoice].traits})`;
      }

      const sentences = cleanText
        .split(/\r?\n+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const parts = sentences.map((s) => ({
        text: /[.!?…;。！？；]$/.test(s) ? s : `${s}.`,
        speechMetadata: { style: combinedStyle.slice(0, 120) },
      }));

      const audio = await synthesizePartsWithFallback(ai, primary, parts);
      const wav = wrapPcmToWavBuffer(audio.pcm, audio.sampleRate);

      return res.status(200).json({
        audioBase64: wav.toString("base64"),
        sampleRate: audio.sampleRate,
        durationSec: Math.round((audio.pcm.length / 2 / audio.sampleRate) * 1000) / 1000,
        apiCallsUsed: 1,
      });
    }

    // 3. SPEECH-TO-SPEECH (MIC RECORDING -> AI TARGET VOICE PRESERVING RHYTHM, PAUSES & EMOTION)
    if (action === "speech_to_speech") {
      const { audioBase64, mimeType = "audio/wav", targetVoice = "Charon", preserveEmotion = true } = body;
      if (!audioBase64 || typeof audioBase64 !== "string") {
        return res.status(400).json({ error: "Thiếu dữ liệu ghi âm từ micro." });
      }

      const chosenVoice: VoiceId = isValidVoice(targetVoice) ? targetVoice : "Charon";
      const transcribePrompt = `Listen to this voice recording carefully. Transcribe accurately in the original language(s) spoken, split into natural phrase/breath segments, measure approximate pause gap (in seconds, 0 if continuous) after each segment, and describe the speaker's vocal emotion, emphasis, and pacing in concise English for TTS direction. Return strict JSON matching the schema.`;

      const analysisResp = await ai.models.generateContent({
        model: "gemini-helium",
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { data: audioBase64, mimeType } },
              { text: transcribePrompt },
            ],
          },
        ],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              overallCadenceStyle: { type: Type.STRING },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    text: { type: Type.STRING },
                    emotionStyle: { type: Type.STRING },
                    pauseAfterSec: { type: Type.NUMBER },
                  },
                  required: ["text", "emotionStyle", "pauseAfterSec"],
                },
              },
            },
            required: ["overallCadenceStyle", "segments"],
          },
        },
      });

      const parsed = JSON.parse(analysisResp.text || "{}");
      const rawSegments = Array.isArray(parsed.segments) ? parsed.segments : [];
      const segments: { text: string; emotionStyle: string; pauseAfterSec: number }[] = rawSegments
        .filter((s: any) => s && typeof s.text === "string" && s.text.trim().length > 0)
        .map((s: any) => ({
          text: String(s.text).trim(),
          emotionStyle: String(s.emotionStyle || "natural expressive").slice(0, 80),
          pauseAfterSec: Math.max(0, Math.min(8, Number(s.pauseAfterSec) || 0)),
        }));

      if (segments.length === 0) {
        return res.status(400).json({
          error: "Không nhận diện được lời nói rõ ràng từ đoạn ghi âm. Hãy thử ghi âm gần micro hơn.",
        });
      }

      const parts = segments.map((seg, idx: number) => {
        const spoken = /[.!?…;。！？；]$/.test(seg.text) ? seg.text : `${seg.text}.`;
        const hasBreak = idx < segments.length - 1 && seg.pauseAfterSec >= 0.6;
        return {
          text: hasBreak ? `${spoken} <break time="${Math.min(3, Math.max(0.8, seg.pauseAfterSec)).toFixed(1)}s"/>` : spoken,
          speechMetadata: {
            style: preserveEmotion
              ? `${seg.emotionStyle}, ${String(parsed.overallCadenceStyle || "").slice(0, 40)}`.slice(0, 110)
              : "Natural studio delivery",
          },
        };
      });

      const audio = await synthesizePartsWithFallback(ai, chosenVoice, parts);
      const wav = wrapPcmToWavBuffer(audio.pcm, audio.sampleRate);

      return res.status(200).json({
        audioBase64: wav.toString("base64"),
        sampleRate: audio.sampleRate,
        durationSec: Math.round((audio.pcm.length / 2 / audio.sampleRate) * 1000) / 1000,
        transcript: segments.map((s) => s.text).join(" "),
        segments,
        apiCallsUsed: 2,
      });
    }

    return res.status(400).json({ error: "Hành động không hợp lệ cho voice-studio." });
  } catch (error: any) {
    const formatted = formatStudioError(error);
    return res.status(formatted.status).json({ error: formatted.message });
  }
}
