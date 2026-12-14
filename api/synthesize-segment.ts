import { GoogleGenAI } from "@google/genai";
import {
  parseScriptUnified,
  VALID_VOICES,
  type ParsedTurn,
  type SynthesisBatchPiece,
} from "../src/shared/scriptParser";
import type { ShadowingMuteMode, SubtitleCue, VoiceId, VoiceSynthesisMode } from "../src/types/studio";

/**
 * Case-insensitive lookup for the Gemini API key in process.env.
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

/**
 * Byte-budgeted binary Buffer LRU cache (max 24 MB total RAM, avoids Serverless OOM
 * and saves ~33% memory compared to storing Base64 strings).
 */
interface CachedTtsEntry {
  wavBuffer: Buffer;
  sampleRate: number;
  durationSec: number;
  cues: SubtitleCue[];
  byteSize: number;
}

const MAX_CACHE_BYTES = 24 * 1024 * 1024; // 24 MB ceiling
const MAX_CACHE_ENTRIES = 60;
const ttsAudioCache = new Map<string, CachedTtsEntry>();
let currentCacheBytes = 0;

function getCachedTts(key: string): CachedTtsEntry | undefined {
  const hit = ttsAudioCache.get(key);
  if (hit) {
    ttsAudioCache.delete(key);
    ttsAudioCache.set(key, hit);
  }
  return hit;
}

function setCachedTts(key: string, entry: CachedTtsEntry) {
  if (entry.byteSize > MAX_CACHE_BYTES / 2) return; // Don't cache single giant files

  const existing = ttsAudioCache.get(key);
  if (existing) {
    currentCacheBytes -= existing.byteSize;
    ttsAudioCache.delete(key);
  }

  while (
    (currentCacheBytes + entry.byteSize > MAX_CACHE_BYTES || ttsAudioCache.size >= MAX_CACHE_ENTRIES) &&
    ttsAudioCache.size > 0
  ) {
    const oldestKey = ttsAudioCache.keys().next().value;
    if (!oldestKey) break;
    const oldest = ttsAudioCache.get(oldestKey);
    if (oldest) currentCacheBytes -= oldest.byteSize;
    ttsAudioCache.delete(oldestKey);
  }

  ttsAudioCache.set(key, entry);
  currentCacheBytes += entry.byteSize;
}

/**
 * Extracts raw 16-bit mono PCM payload and sample rate from a base64 WAV returned by Gemini 3.8 TTS.
 * Safely skips trailing C2PA / metadata chunks after the `data` chunk.
 */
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

/**
 * Wraps concatenated 16-bit mono PCM buffers into a standard RIFF WAV Buffer.
 */
function wrapPcmBuffersToWavBuffer(pcmBuffers: Buffer[], sampleRate = 24000): Buffer {
  const totalDataBytes = pcmBuffers.reduce((sum, b) => sum + b.length, 0);
  const header = Buffer.alloc(44);
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;

  header.write("RIFF", 0, "ascii");
  header.writeUInt32LE(36 + totalDataBytes, 4);
  header.write("WAVE", 8, "ascii");
  header.write("fmt ", 12, "ascii");
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(numChannels, 22);
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(byteRate, 28);
  header.writeUInt16LE(blockAlign, 32);
  header.writeUInt16LE(bitsPerSample, 34);
  header.write("data", 36, "ascii");
  header.writeUInt32LE(totalDataBytes, 40);

  return Buffer.concat([header, ...pcmBuffers]);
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

function ensureTerminalPunctuation(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return trimmed;
  if (/[.!?…;。！？；]$/.test(trimmed)) {
    return trimmed;
  }
  return /[\u4e00-\u9fff]$/.test(trimmed) ? `${trimmed}。` : `${trimmed}.`;
}

function extractAllAudioPcmFromResponse(response: any): { pcm: Buffer; sampleRate: number } | null {
  const parts = response?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts) || parts.length === 0) return null;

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

function buildCompactTurnStyle(turn: ParsedTurn, baseStyle: string): string {
  const parts: string[] = [];
  if (turn.isTitle) parts.push("Clear title announcement");
  if (turn.emotionHint) parts.push(turn.emotionHint.slice(0, 24));
  if (baseStyle) parts.push(baseStyle);
  return parts.join(", ").slice(0, 56) || "Natural expressive";
}

/**
 * Synthesizes ONE speech batch (1 single API call!) supporting:
 * - Any 2 distinct voices in multi-speaker mode (Male+Female, Male+Male, or Female+Female!)
 * - Pure text without reading speaker labels aloud
 * - Automatic model fallback between gemini-3.8-flash-tts and gemini-3.8-flash-lite-tts
 */
async function synthesizeSpeechPiece(
  ttsAi: GoogleGenAI,
  piece: Extract<SynthesisBatchPiece, { type: "speech" }>,
  config: {
    mode: VoiceSynthesisMode;
    singleVoice: VoiceId;
    compactStyle: string;
  }
): Promise<{ pcm: Buffer; sampleRate: number }> {
  const { mode, singleVoice, compactStyle } = config;
  const distinctVoices = piece.distinctVoices;
  const useMultiSpeaker =
    mode === "auto_multi" && distinctVoices.length === 2 && piece.turns.length > 1;

  let extractedAudio: { pcm: Buffer; sampleRate: number } | null = null;
  let lastErr: any = null;

  if (useMultiSpeaker) {
    const voice1: VoiceId = VALID_VOICES.includes(distinctVoices[0]) ? distinctVoices[0] : "Charon";
    const voice2: VoiceId = VALID_VOICES.includes(distinctVoices[1]) ? distinctVoices[1] : "Kore";

    const multiParts = piece.turns.map((t) => ({
      text: ensureTerminalPunctuation(t.cleanText),
      speechMetadata: {
        speaker: t.voiceName === voice2 ? "Speaker2" : "Speaker1",
        style: buildCompactTurnStyle(t, compactStyle),
      },
    }));

    const modelsToTry = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
    for (let i = 0; i < modelsToTry.length; i++) {
      if (i > 0) await sleep(1200);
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
                      speaker: "Speaker1",
                      voiceConfig: { prebuiltVoiceConfig: { voiceName: voice1 } },
                    },
                    {
                      speaker: "Speaker2",
                      voiceConfig: { prebuiltVoiceConfig: { voiceName: voice2 } },
                    },
                  ],
                },
              },
            },
          }),
          42000,
          "Multi-speaker TTS timeout"
        );
        extractedAudio = extractAllAudioPcmFromResponse(response);
        if (extractedAudio) break;
      } catch (err: any) {
        lastErr = err;
      }
    }
  }

  if (!extractedAudio) {
    const activeVoice: VoiceId =
      mode === "single"
        ? singleVoice
        : VALID_VOICES.includes(piece.primaryVoice)
        ? piece.primaryVoice
        : "Kore";

    // Preserve distinct parts per turn so different characters (even with same voice) get natural cadence breaks
    const singleParts = piece.turns.map((t) => ({
      text: ensureTerminalPunctuation(t.cleanText),
      speechMetadata: {
        style: buildCompactTurnStyle(t, compactStyle),
      },
    }));

    const singleAttempts = [
      { model: "gemini-3.8-flash-lite-tts", wait: 0 },
      { model: "gemini-3.8-flash-tts", wait: 1200 },
      { model: "gemini-3.8-flash-lite-tts", wait: 2400 },
    ];

    for (const attempt of singleAttempts) {
      if (attempt.wait > 0) await sleep(attempt.wait);
      try {
        const response = await withTimeout(
          ttsAi.models.generateContent({
            model: attempt.model,
            contents: [{ role: "user", parts: singleParts }],
            config: {
              responseModalities: ["AUDIO"],
              speechConfig: {
                voiceConfig: {
                  prebuiltVoiceConfig: { voiceName: activeVoice },
                },
              },
            },
          }),
          42000,
          "Single-speaker TTS timeout"
        );
        extractedAudio = extractAllAudioPcmFromResponse(response);
        if (extractedAudio) break;
      } catch (err: any) {
        lastErr = err;
      }
    }
  }

  if (!extractedAudio) {
    throw lastErr || new Error("Mô hình chưa trả về dữ liệu âm thanh.");
  }

  return extractedAudio;
}

/**
 * Distributes actual synthesized PCM duration across turns in a batch by speaking weight
 * so generated .SRT / .LRC subtitles stay tightly synced with real audio output.
 */
function buildCuesForSpeechPiece(
  turns: ParsedTurn[],
  startOffsetSec: number,
  actualDurationSec: number,
  startCueIndex: number
): SubtitleCue[] {
  const weights = turns.map((t) => Math.max(4, t.cleanText.length + (t.isTitle ? 4 : 0)));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const cues: SubtitleCue[] = [];
  let cursor = startOffsetSec;

  turns.forEach((turn, idx) => {
    const share = (weights[idx] / totalWeight) * actualDurationSec;
    const endSec = idx === turns.length - 1 ? startOffsetSec + actualDurationSec : cursor + share;
    cues.push({
      index: startCueIndex + idx,
      speakerName: turn.speakerName,
      characterKey: turn.characterKey,
      gender: turn.gender,
      text: turn.cleanText,
      startSec: Math.round(cursor * 1000) / 1000,
      endSec: Math.round(endSec * 1000) / 1000,
      isTitle: turn.isTitle,
    });
    cursor = endSec;
  });

  return cues;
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
      batchPiece, // Optional pre-parsed single speech batch from client (keeps Vercel payload < 2.2 MB!)
      mode = "auto_multi",
      maleVoice = "Charon",
      femaleVoice = "Kore",
      singleVoice = "Kore",
      stylePrompt = "Natural, warm, expressive",
      detectTitle = true,
      titleGender = "male",
      titlePauseSec = 0,
      defaultNarratorGender = "male",
      characterVoiceMap = {},
      characterGenderMap = {},
      shadowingMute = "off",
      responseFormat = "binary", // "binary" (saves 33% bandwidth & avoids Vercel 413!) or "json"
    } = body;

    const chosenMale: VoiceId = VALID_VOICES.includes(maleVoice) ? maleVoice : "Charon";
    const chosenFemale: VoiceId = VALID_VOICES.includes(femaleVoice) ? femaleVoice : "Kore";
    const chosenSingle: VoiceId = VALID_VOICES.includes(singleVoice) ? singleVoice : "Kore";
    const safeMode: VoiceSynthesisMode = mode === "single" ? "single" : "auto_multi";
    const safeTitleGender: "male" | "female" = titleGender === "female" ? "female" : "male";
    const safeDefaultGender: "male" | "female" = defaultNarratorGender === "female" ? "female" : "male";
    const safeShadowing: ShadowingMuteMode =
      shadowingMute === "mute_male" || shadowingMute === "mute_female" ? shadowingMute : "off";
    const safeTitlePauseSec = Math.min(15, Math.max(0, Number(titlePauseSec) || 0));
    const compactStyle = String(stylePrompt || "Natural expressive").slice(0, 56);

    let pieces: SynthesisBatchPiece[] = [];
    let cacheKey = "";

    if (batchPiece && batchPiece.type === "speech" && Array.isArray(batchPiece.turns) && batchPiece.turns.length > 0) {
      pieces = [batchPiece as Extract<SynthesisBatchPiece, { type: "speech" }>];
      const turnsSig = batchPiece.turns
        .map((t: ParsedTurn) => `${t.voiceName}:${t.isTitle ? 1 : 0}:${t.emotionHint || ""}:${t.cleanText}`)
        .join("||");
      cacheKey = `batch|${safeMode}|${chosenSingle}|${compactStyle}|${turnsSig}`;
    } else {
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Vui lòng nhập văn bản cần chuyển thành giọng nói." });
      }

      const voiceMapSig = JSON.stringify(characterVoiceMap || {});
      const genderMapSig = JSON.stringify(characterGenderMap || {});
      cacheKey = `full|${safeMode}|${chosenMale}|${chosenFemale}|${chosenSingle}|${compactStyle}|${detectTitle}|${safeTitleGender}|${safeTitlePauseSec}|${safeDefaultGender}|${safeShadowing}|${voiceMapSig}|${genderMapSig}|${text.trim()}`;

      const cached = getCachedTts(cacheKey);
      if (cached) {
        return sendTtsResponse(res, {
          wavBuffer: cached.wavBuffer,
          sampleRate: cached.sampleRate,
          durationSec: cached.durationSec,
          cues: cached.cues,
          apiCallsUsed: 0,
          cached: true,
          responseFormat,
        });
      }

      const parsed = parseScriptUnified(text, {
        detectTitle: Boolean(detectTitle),
        titleGender: safeTitleGender,
        titlePauseSec: safeTitlePauseSec,
        defaultNarratorGender: safeDefaultGender,
        voiceMode: safeMode,
        maleVoice: chosenMale,
        femaleVoice: chosenFemale,
        singleVoice: chosenSingle,
        characterVoiceMap,
        characterGenderMap,
        shadowingMute: safeShadowing,
      });

      pieces = parsed.batchPieces;
    }

    if (pieces.length === 0) {
      return res.status(400).json({ error: "Văn bản không có nội dung hợp lệ để đọc." });
    }

    const cached = getCachedTts(cacheKey);
    if (cached) {
      return sendTtsResponse(res, {
        wavBuffer: cached.wavBuffer,
        sampleRate: cached.sampleRate,
        durationSec: cached.durationSec,
        cues: cached.cues,
        apiCallsUsed: 0,
        cached: true,
        responseFormat,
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

    const pcmBuffers: Buffer[] = [];
    const cues: SubtitleCue[] = [];
    let sampleRate = 24000;
    let apiCallsUsed = 0;
    let timelineCursorSec = 0;
    let cueCounter = 1;

    for (const piece of pieces) {
      if (piece.type === "silence") {
        const silentSamples = Math.round(piece.seconds * sampleRate);
        pcmBuffers.push(Buffer.alloc(silentSamples * 2));
        if (piece.mutedTurn) {
          cues.push({
            index: cueCounter++,
            speakerName: piece.mutedTurn.speakerName,
            characterKey: piece.mutedTurn.characterKey,
            gender: piece.mutedTurn.gender,
            text: `[Luyện nói] ${piece.mutedTurn.cleanText}`,
            startSec: Math.round(timelineCursorSec * 1000) / 1000,
            endSec: Math.round((timelineCursorSec + piece.seconds) * 1000) / 1000,
            muted: true,
          });
        }
        timelineCursorSec += piece.seconds;
      } else {
        if (apiCallsUsed > 0) {
          await sleep(550);
        }
        const extracted = await synthesizeSpeechPiece(ttsAi, piece, {
          mode: safeMode,
          singleVoice: chosenSingle,
          compactStyle,
        });
        apiCallsUsed++;
        sampleRate = extracted.sampleRate || 24000;
        const pieceDurationSec = extracted.pcm.length / 2 / sampleRate;
        pcmBuffers.push(extracted.pcm);

        const pieceCues = buildCuesForSpeechPiece(
          piece.turns,
          timelineCursorSec,
          pieceDurationSec,
          cueCounter
        );
        cues.push(...pieceCues);
        cueCounter += pieceCues.length;
        timelineCursorSec += pieceDurationSec;
      }
    }

    // 150ms clean trailing silence pad so playback & MP3 frame-delay never clip the final syllable
    const tailPadSamples = Math.round(sampleRate * 0.15);
    pcmBuffers.push(Buffer.alloc(tailPadSamples * 2));
    const totalDurationSec = timelineCursorSec + 0.15;

    const finalWavBuffer = wrapPcmBuffersToWavBuffer(pcmBuffers, sampleRate);
    setCachedTts(cacheKey, {
      wavBuffer: finalWavBuffer,
      sampleRate,
      durationSec: totalDurationSec,
      cues,
      byteSize: finalWavBuffer.byteLength,
    });

    return sendTtsResponse(res, {
      wavBuffer: finalWavBuffer,
      sampleRate,
      durationSec: totalDurationSec,
      cues,
      apiCallsUsed,
      cached: false,
      responseFormat,
    });
  } catch (error: any) {
    const formatted = formatCleanTtsError(error);
    return res.status(formatted.status).json({ error: formatted.message });
  }
}

function sendTtsResponse(
  res: any,
  payload: {
    wavBuffer: Buffer;
    sampleRate: number;
    durationSec: number;
    cues: SubtitleCue[];
    apiCallsUsed: number;
    cached: boolean;
    responseFormat: string;
  }
) {
  const { wavBuffer, sampleRate, durationSec, cues, apiCallsUsed, cached, responseFormat } = payload;

  if (responseFormat === "binary") {
    const metaJson = JSON.stringify({
      sampleRate,
      durationSec: Math.round(durationSec * 1000) / 1000,
      apiCallsUsed,
      cached,
      cues,
    });
    const metaBase64 = Buffer.from(metaJson, "utf8").toString("base64");
    res.setHeader("Content-Type", "audio/wav");
    res.setHeader("Content-Length", String(wavBuffer.byteLength));
    res.setHeader("X-Vox-Meta", metaBase64);
    res.setHeader("Access-Control-Expose-Headers", "X-Vox-Meta");
    return res.status(200).send(wavBuffer);
  }

  return res.status(200).json({
    audioBase64: wavBuffer.toString("base64"),
    mimeType: "audio/wav",
    sampleRate,
    durationSec: Math.round(durationSec * 1000) / 1000,
    apiCallsUsed,
    cached,
    cues,
  });
}
