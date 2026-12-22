import { GoogleGenAI } from "@google/genai";

/**
 * Self-contained Vercel ESM & Express API handler for Gemini 3.8 TTS.
 * NOTE: Intentionally uses ZERO relative runtime imports outside `/api` so Vercel's
 * Node ESM Serverless Runtime (`"type": "module"`) NEVER fails with ERR_MODULE_NOT_FOUND.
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
type VoiceSynthesisMode = "auto_multi" | "single";

interface ParsedTurnPayload {
  id?: string;
  characterKey?: string;
  speakerName?: string;
  gender?: "male" | "female";
  voiceName?: VoiceId;
  cleanText: string;
  emotionHint?: string;
  isTitle?: boolean;
  isNarrator?: boolean;
  postSilenceSec?: number;
  mixedLanguageHint?: string;
}

interface SpeechBatchPayload {
  type: "speech";
  turns: ParsedTurnPayload[];
  distinctVoices?: VoiceId[];
  primaryVoice?: VoiceId;
  secondaryVoice?: VoiceId;
}

interface SilenceBatchPayload {
  type: "silence";
  seconds: number;
  mutedTurn?: ParsedTurnPayload;
}

type BatchPiecePayload = SpeechBatchPayload | SilenceBatchPayload;

interface SubtitleCuePayload {
  index: number;
  speakerName: string;
  characterKey: string;
  gender: "male" | "female";
  voiceName?: VoiceId;
  text: string;
  startSec: number;
  endSec: number;
  isTitle?: boolean;
  muted?: boolean;
  postSilenceSec?: number;
}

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
 * and saves ~33% memory compared to Base64 strings).
 */
interface CachedTtsEntry {
  wavBuffer: Buffer;
  sampleRate: number;
  durationSec: number;
  cues: SubtitleCuePayload[];
  byteSize: number;
}

const MAX_CACHE_BYTES = 24 * 1024 * 1024;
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
  if (entry.byteSize > MAX_CACHE_BYTES / 2) return;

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

function isValidVoice(v: unknown): v is VoiceId {
  return typeof v === "string" && (VALID_VOICES as readonly string[]).includes(v);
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
    const timer = setTimeout(() => reject(new Error(timeoutMessage)), ms);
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
  const raw =
    typeof error?.message === "string"
      ? error.message
      : typeof error === "string"
      ? error
      : "";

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

function buildCompactTurnStyle(turn: ParsedTurnPayload, baseStyle: string): string {
  const parts: string[] = [];
  if (turn.isTitle) parts.push("Clear title announcement");
  if (turn.emotionHint) parts.push(String(turn.emotionHint).slice(0, 24));
  if (turn.mixedLanguageHint) parts.push(String(turn.mixedLanguageHint).slice(0, 56));
  if (baseStyle) parts.push(baseStyle);
  return parts.join(", ").slice(0, 120) || "Natural expressive";
}

/**
 * Lightweight fallback parser ONLY for direct raw-text requests (e.g. VoiceVault audition or curl tests).
 * Primary studio requests pass pre-parsed `batchPiece` from the unified client parser (`src/shared/scriptParser.ts`).
 */
function parseDirectTextFallback(
  rawText: string,
  opts: {
    mode: VoiceSynthesisMode;
    maleVoice: VoiceId;
    femaleVoice: VoiceId;
    singleVoice: VoiceId;
    defaultNarratorGender: "male" | "female";
  }
): BatchPiecePayload[] {
  const silenceRegex =
    /\[(?:nghỉ|nghi|pause|silence|chờ|cho|im lặng|im lang)\s*(\d+(?:[.,]\d+)?)\s*(?:s|sec|giây|giay)?\]/gi;
  const speakerRegex =
    /^\[?([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,26}?)\]?(?:\s*[(\[（]([^)\]）]{1,60})[)\]）])?\s*[:：]\s*(.+)$/;
  const femaleHints = /\b(nữ|nu|female|lan|mai|linh|hương|ngọc|thảo|hà|elena|sarah|emma|anna|alice|苏晴|小雨|女)\b/i;

  const pieces: BatchPiecePayload[] = [];
  const speakerVoiceMap = new Map<string, VoiceId>();
  let maleIdx = 0;
  let femaleIdx = 0;
  const malePool: VoiceId[] = Array.from(
    new Set<VoiceId>([opts.maleVoice, "Puck", "Fenrir", "Orus", "Alnilam", "Enceladus", "Charon"])
  );
  const femalePool: VoiceId[] = Array.from(
    new Set<VoiceId>([opts.femaleVoice, "Zephyr", "Aoede", "Leda", "Sulafat", "Kore"])
  );

  const pushChunk = (chunkText: string) => {
    const lines = chunkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const turns: ParsedTurnPayload[] = [];
    const distinctVoices: VoiceId[] = [];

    for (const line of lines) {
      let speakerName = "Người dẫn chuyện";
      let characterKey = "narrator";
      let gender: "male" | "female" = opts.defaultNarratorGender;
      let cleanText = line;
      let emotionHint = "";
      let isTitle = false;

      const titleMatch = line.match(/^\[(?:tựa đề|tua de|title)\]\s*(.+)$/i);
      if (titleMatch) {
        isTitle = true;
        speakerName = "Tựa đề";
        characterKey = "title";
        cleanText = titleMatch[1].trim();
      } else {
        const sp = line.match(speakerRegex);
        if (sp && !/^(lưu ý|ghi chú|chú ý|ví dụ|note|warning|tip|注意|提示)$/i.test(sp[1].trim())) {
          speakerName = sp[1].trim();
          characterKey = speakerName.toLowerCase().replace(/\s+/g, "-");
          emotionHint = (sp[2] || "").trim();
          cleanText = sp[3].trim();
          gender = femaleHints.test(speakerName) ? "female" : "male";
        }
      }

      if (!cleanText) continue;

      let voiceName: VoiceId = opts.singleVoice;
      if (opts.mode === "auto_multi") {
        if (!speakerVoiceMap.has(characterKey)) {
          const picked =
            gender === "female"
              ? femalePool[femaleIdx++ % femalePool.length]
              : malePool[maleIdx++ % malePool.length];
          speakerVoiceMap.set(characterKey, picked);
        }
        voiceName = speakerVoiceMap.get(characterKey)!;
      }

      if (!distinctVoices.includes(voiceName)) {
        distinctVoices.push(voiceName);
      }

      turns.push({
        characterKey,
        speakerName,
        gender,
        voiceName,
        cleanText,
        emotionHint,
        isTitle,
      });
    }

    if (turns.length > 0) {
      pieces.push({
        type: "speech",
        turns,
        distinctVoices: distinctVoices.slice(0, 2),
        primaryVoice: distinctVoices[0] || opts.singleVoice,
        secondaryVoice: distinctVoices[1],
      });
    }
  };

  let lastIdx = 0;
  let match: RegExpExecArray | null;
  while ((match = silenceRegex.exec(rawText)) !== null) {
    pushChunk(rawText.slice(lastIdx, match.index));
    const sec = Math.min(60, Math.max(0.2, parseFloat(match[1].replace(",", ".")) || 2));
    pieces.push({ type: "silence", seconds: sec });
    lastIdx = match.index + match[0].length;
  }
  pushChunk(rawText.slice(lastIdx));
  return pieces;
}

async function synthesizeSpeechPiece(
  ttsAi: GoogleGenAI,
  piece: SpeechBatchPayload,
  config: {
    mode: VoiceSynthesisMode;
    singleVoice: VoiceId;
    compactStyle: string;
  }
): Promise<{ pcm: Buffer; sampleRate: number }> {
  const { mode, singleVoice, compactStyle } = config;

  const derivedVoices: VoiceId[] = [];
  for (const t of piece.turns) {
    const v = isValidVoice(t.voiceName) ? t.voiceName : singleVoice;
    if (!derivedVoices.includes(v)) derivedVoices.push(v);
  }
  const distinctVoices =
    Array.isArray(piece.distinctVoices) && piece.distinctVoices.length > 0
      ? piece.distinctVoices.filter(isValidVoice)
      : derivedVoices;

  const useMultiSpeaker =
    mode === "auto_multi" && distinctVoices.length === 2 && piece.turns.length > 1;

  let extractedAudio: { pcm: Buffer; sampleRate: number } | null = null;
  let lastErr: any = null;

  if (useMultiSpeaker) {
    const voice1: VoiceId = distinctVoices[0];
    const voice2: VoiceId = distinctVoices[1];

    const multiParts = piece.turns.map((t, idx) => {
      const hasBreakAfter =
        idx < piece.turns.length - 1 && Boolean(t.postSilenceSec && t.postSilenceSec > 0);
      const spoken = ensureTerminalPunctuation(t.cleanText);
      return {
        text: hasBreakAfter ? `${spoken} <break time="3s"/>` : spoken,
        speechMetadata: {
          speaker: t.voiceName === voice2 ? "Speaker2" : "Speaker1",
          style: buildCompactTurnStyle(t, compactStyle),
        },
      };
    });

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
        : isValidVoice(piece.primaryVoice)
        ? piece.primaryVoice
        : distinctVoices[0] || singleVoice;

    const singleParts = piece.turns.map((t, idx) => {
      const hasBreakAfter =
        idx < piece.turns.length - 1 && Boolean(t.postSilenceSec && t.postSilenceSec > 0);
      const spoken = ensureTerminalPunctuation(t.cleanText);
      return {
        text: hasBreakAfter ? `${spoken} <break time="3s"/>` : spoken,
        speechMetadata: {
          style: buildCompactTurnStyle(t, compactStyle),
        },
      };
    });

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

function pcmBufferToInt16Array(pcm: Buffer): Int16Array {
  const sampleCount = Math.floor(pcm.length / 2);
  if (pcm.byteOffset % 2 === 0) {
    return new Int16Array(pcm.buffer, pcm.byteOffset, sampleCount);
  }
  const out = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    out[i] = pcm.readInt16LE(i * 2);
  }
  return out;
}

function computeServerTurnWeight(turn: ParsedTurnPayload): number {
  const txt = (turn.cleanText || "").trim();
  if (!txt) return 4;

  const cjkMatches = txt.match(/[\u4e00-\u9fff]/g);
  const cjkCount = cjkMatches ? cjkMatches.length : 0;
  const nonCjkText = txt.replace(/[\u4e00-\u9fff]/g, " ").trim();
  const words = nonCjkText ? nonCjkText.split(/\s+/).filter(Boolean) : [];
  const nonCjkCharCount = nonCjkText.replace(/\s+/g, "").length;

  // Weight pure spoken articulation (since silence pauses are stripped by Active-Speech timeline)
  const internalCommas = (txt.match(/[,;、，；：]/g) || []).length;
  const bodyWithoutLastChar = txt.length > 1 ? txt.slice(0, -1) : "";
  const internalSentences = (bodyWithoutLastChar.match(/[.!?。！？…]/g) || []).length;

  let units =
    cjkCount * 2.2 +
    words.length * 1.45 +
    nonCjkCharCount * 0.24 +
    internalCommas * 0.28 +
    internalSentences * 0.52;

  if (turn.isTitle) units = units * 1.1 + 1.5;
  if (turn.gender === "male") units *= 1.04;
  else if (turn.gender === "female") units *= 0.97;
  return Math.max(4, units);
}

interface ServerVoiceSig {
  medianF0: number | null;
  meanHf: number | null;
  voicedCount: number;
}

function extractServerVoiceSig(
  samples: Int16Array,
  sampleRate: number,
  anchorSample: number,
  direction: -1 | 1,
  minVoicedRms: number
): ServerVoiceSig {
  const win = Math.max(64, Math.floor(sampleRate * 0.025));
  const hop = Math.max(32, Math.floor(sampleRate * 0.0125));
  const maxScan = Math.floor(sampleRate * 1.2);
  const minLag = Math.max(4, Math.floor(sampleRate / 330));
  const maxLag = Math.min(win - 8, Math.floor(sampleRate / 68));

  const f0s: number[] = [];
  const hfs: number[] = [];
  let silentStreak = 0;

  for (let offset = 0; offset + win <= maxScan; offset += hop) {
    const start = direction === -1 ? anchorSample - offset - win : anchorSample + offset;
    if (start < 0 || start + win > samples.length) break;

    let sumSq = 0;
    let diffSq = 0;
    let prev = samples[start] / 32768;
    sumSq += prev * prev;

    for (let i = start + 1; i < start + win; i++) {
      const cur = samples[i] / 32768;
      sumSq += cur * cur;
      const d = cur - prev;
      diffSq += d * d;
      prev = cur;
    }

    const rms = Math.sqrt(sumSq / win);
    if (rms < minVoicedRms) {
      if (hfs.length >= 6) {
        silentStreak++;
        if (silentStreak >= 24) break;
      }
      continue;
    }
    silentStreak = 0;
    if (sumSq > 1e-8) hfs.push(diffSq / sumSq);

    if (maxLag > minLag + 4) {
      let r0 = 0;
      const nCompare = win - maxLag;
      for (let i = 0; i < nCompare; i += 2) {
        const v = samples[start + i] / 32768;
        r0 += v * v;
      }
      if (r0 > 1e-8) {
        let bestLag = -1;
        let bestCorr = 0;
        for (let lag = minLag; lag <= maxLag; lag += 2) {
          let r = 0;
          let rLag = 0;
          for (let i = 0; i < nCompare; i += 2) {
            const a = samples[start + i] / 32768;
            const b = samples[start + i + lag] / 32768;
            r += a * b;
            rLag += b * b;
          }
          const denom = Math.sqrt(r0 * rLag);
          const corr = denom > 1e-8 ? r / denom : 0;
          if (corr > bestCorr) {
            bestCorr = corr;
            bestLag = lag;
          }
        }
        if (bestLag > 0 && bestCorr >= 0.45) {
          f0s.push(sampleRate / bestLag);
        }
      }
    }
  }

  f0s.sort((a, b) => a - b);
  return {
    medianF0: f0s.length > 0 ? f0s[Math.floor(f0s.length / 2)] : null,
    meanHf: hfs.length > 0 ? hfs.reduce((a, b) => a + b, 0) / hfs.length : null,
    voicedCount: hfs.length,
  };
}

function alignTurnsToPcmBoundaries(
  pcm: Buffer,
  sampleRate: number,
  turns: ParsedTurnPayload[]
): number[] {
  const boundaryCount = Math.max(0, turns.length - 1);
  if (boundaryCount === 0) return [];

  const samples = pcmBufferToInt16Array(pcm);
  const totalSec = samples.length / sampleRate;
  if (samples.length === 0 || totalSec <= 0.1) {
    return Array.from({ length: boundaryCount }, (_, b) => ((b + 1) / turns.length) * totalSec);
  }

  const hop = Math.max(1, Math.floor(sampleRate * 0.01));
  const win = Math.max(hop, Math.floor(sampleRate * 0.02));
  const frameCount = Math.max(1, Math.floor((samples.length - win) / hop));
  const rmsArr = new Float32Array(frameCount);

  for (let f = 0; f < frameCount; f++) {
    const start = f * hop;
    let sumSq = 0;
    for (let i = start; i < start + win; i++) {
      const n = samples[i] / 32768;
      sumSq += n * n;
    }
    rmsArr[f] = Math.sqrt(sumSq / win);
  }

  const voicedRms: number[] = [];
  for (let f = 0; f < frameCount; f++) {
    if (rmsArr[f] > 0.005) voicedRms.push(rmsArr[f]);
  }
  voicedRms.sort((a, b) => a - b);
  const p50Voiced = voicedRms.length > 0 ? voicedRms[Math.floor(voicedRms.length * 0.5)] : 0.04;
  const quietThreshold = Math.max(0.007, Math.min(0.022, p50Voiced * 0.23));
  const minVoicedRms = Math.max(0.012, p50Voiced * 0.36);

  const rawRuns: { startFrame: number; endFrame: number }[] = [];
  let runStart = -1;
  for (let f = 0; f < frameCount; f++) {
    if (rmsArr[f] <= quietThreshold) {
      if (runStart === -1) runStart = f;
    } else if (runStart !== -1) {
      if (f - runStart >= 3) rawRuns.push({ startFrame: runStart, endFrame: f });
      runStart = -1;
    }
  }
  if (runStart !== -1 && frameCount - runStart >= 3) {
    rawRuns.push({ startFrame: runStart, endFrame: frameCount });
  }

  const mergedRuns: { startFrame: number; endFrame: number }[] = [];
  for (const run of rawRuns) {
    const prev = mergedRuns[mergedRuns.length - 1];
    if (prev && run.startFrame - prev.endFrame <= 3) {
      let bridgeMax = 0;
      for (let f = prev.endFrame; f < run.startFrame; f++) {
        if (rmsArr[f] > bridgeMax) bridgeMax = rmsArr[f];
      }
      if (bridgeMax < quietThreshold * 2.2) {
        prev.endFrame = run.endFrame;
        continue;
      }
    }
    mergedRuns.push({ ...run });
  }

  // Build Active-Speech-Only cumulative timeline (strips leading/trailing silence & >=120ms pauses)
  const isGapFrame = new Uint8Array(frameCount);
  let firstVoicedFrame = 0;
  while (firstVoicedFrame < frameCount && rmsArr[firstVoicedFrame] <= quietThreshold) {
    isGapFrame[firstVoicedFrame] = 1;
    firstVoicedFrame++;
  }
  let lastVoicedFrame = frameCount - 1;
  while (lastVoicedFrame > firstVoicedFrame && rmsArr[lastVoicedFrame] <= quietThreshold) {
    isGapFrame[lastVoicedFrame] = 1;
    lastVoicedFrame--;
  }
  for (const run of mergedRuns) {
    if (run.endFrame - run.startFrame >= 12) {
      for (let f = run.startFrame; f < run.endFrame; f++) {
        isGapFrame[f] = 1;
      }
    }
  }

  const frameSec = hop / sampleRate;
  const cumActiveSec = new Float32Array(frameCount + 1);
  for (let f = 0; f < frameCount; f++) {
    cumActiveSec[f + 1] = cumActiveSec[f] + (isGapFrame[f] ? 0 : frameSec);
  }
  const rawTotalActive = cumActiveSec[frameCount];
  const totalActiveSec = rawTotalActive > 0.1 ? rawTotalActive : totalSec;

  const weights = turns.map((t) => computeServerTurnWeight(t));
  const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
  const expectedTurnActiveSec = weights.map((w) => (w / totalWeight) * totalActiveSec);
  const estActiveSec: number[] = [];
  let accActive = 0;
  for (let b = 0; b < boundaryCount; b++) {
    accActive += expectedTurnActiveSec[b];
    estActiveSec.push(accActive);
  }

  const activeSecToSample = (targetActive: number): number => {
    if (rawTotalActive <= 0.1) {
      return Math.max(0, Math.min(samples.length, Math.round((targetActive / totalActiveSec) * samples.length)));
    }
    let lo = 0;
    let hi = frameCount;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cumActiveSec[mid] < targetActive) lo = mid + 1;
      else hi = mid;
    }
    return Math.max(0, Math.min(samples.length, lo * hop));
  };

  const edgeMarginFrames = Math.min(Math.floor(frameCount * 0.08), 22);
  interface ServerValley {
    startSample: number;
    endSample: number;
    centerSample: number;
    activeSpeechSec: number;
    durationSec: number;
    minRms: number;
    leftSig: ServerVoiceSig | null;
    rightSig: ServerVoiceSig | null;
  }
  const allValleys: ServerValley[] = [];

  for (const run of mergedRuns) {
    if (run.startFrame <= edgeMarginFrames || run.endFrame >= frameCount - edgeMarginFrames) {
      continue;
    }
    let minRms = Infinity;
    for (let f = run.startFrame; f < run.endFrame; f++) {
      if (rmsArr[f] < minRms) minRms = rmsArr[f];
    }
    const coreThresh = Math.min(quietThreshold, minRms * 2.4 + 0.0015);
    let coreSum = 0;
    let coreCount = 0;
    for (let f = run.startFrame; f < run.endFrame; f++) {
      if (rmsArr[f] <= coreThresh) {
        coreSum += f;
        coreCount++;
      }
    }
    const coreMidFrame = coreCount > 0 ? coreSum / coreCount : (run.startFrame + run.endFrame) / 2;
    const startSample = run.startFrame * hop;
    const endSample = Math.min(samples.length, run.endFrame * hop + win);
    const rawCenter = Math.round(coreMidFrame * hop + win * 0.5);
    const innerPad = Math.min(
      Math.floor((endSample - startSample) * 0.25),
      Math.floor(sampleRate * 0.02)
    );
    const centerSample = Math.max(startSample + innerPad, Math.min(endSample - innerPad, rawCenter));
    const centerFrame = Math.max(0, Math.min(frameCount, Math.round(centerSample / hop)));
    allValleys.push({
      startSample,
      endSample,
      centerSample,
      activeSpeechSec:
        rawTotalActive > 0.1 ? cumActiveSec[centerFrame] : (centerSample / samples.length) * totalActiveSec,
      durationSec: (endSample - startSample) / sampleRate,
      minRms,
      leftSig: null,
      rightSig: null,
    });
  }

  let valleys = allValleys.filter((v) => v.durationSec >= 0.12);
  if (valleys.length < boundaryCount) {
    valleys = allValleys.filter((v) => v.durationSec >= 0.04);
  }

  const needsAcoustics = turns.some(
    (t, idx) =>
      idx < turns.length - 1 &&
      (t.gender !== turns[idx + 1].gender ||
        (t.voiceName && turns[idx + 1].voiceName && t.voiceName !== turns[idx + 1].voiceName) ||
        t.characterKey !== turns[idx + 1].characterKey)
  );
  if (needsAcoustics) {
    for (const val of valleys) {
      if (val.durationSec >= 0.12) {
        val.leftSig = extractServerVoiceSig(samples, sampleRate, val.startSample, -1, minVoicedRms);
        val.rightSig = extractServerVoiceSig(samples, sampleRate, val.endSample, 1, minVoicedRms);
      }
    }
  }

  const maxActiveDriftSec = Math.max(1.8, Math.min(5.5, totalActiveSec * 0.28));

  if (valleys.length >= boundaryCount) {
    const V = valleys.length;
    const B = boundaryCount;
    const INF = 1e12;
    const dp: number[][] = Array.from({ length: B }, () => new Array<number>(V).fill(INF));
    const prevIdx: number[][] = Array.from({ length: B }, () => new Array<number>(V).fill(-1));

    const scoreValley = (b: number, v: number): number => {
      const val = valleys[v];
      const activeDistSec = Math.abs(val.activeSpeechSec - estActiveSec[b]);
      let distCost: number;
      if (activeDistSec <= 1.0) {
        distCost = activeDistSec * 1.35;
      } else if (activeDistSec <= maxActiveDriftSec) {
        distCost = 1.0 * 1.35 + (activeDistSec - 1.0) * 2.5;
      } else {
        distCost =
          1.0 * 1.35 + (maxActiveDriftSec - 1.0) * 2.5 + (activeDistSec - maxActiveDriftSec) * 4.6;
      }

      let durTerm = 0;
      if (val.durationSec < 0.22) durTerm = 2.2;
      else if (val.durationSec < 0.45) durTerm = -(val.durationSec * 1.2);
      else if (val.durationSec < 0.85) durTerm = -(0.54 + (val.durationSec - 0.45) * 2.2);
      else durTerm = -(1.42 + Math.min(1.4, val.durationSec - 0.85) * 1.8);

      if ((turns[b].postSilenceSec || 0) > 0) {
        if (val.durationSec >= 1.25) durTerm -= 1.8;
        else if (val.durationSec >= 0.75) durTerm -= 0.9;
      }

      let speakerTerm = 0;
      const curTurn = turns[b];
      const nextTurn = turns[b + 1];
      const genderChanged = curTurn.gender !== nextTurn.gender;
      const voiceChanged =
        Boolean(curTurn.voiceName && nextTurn.voiceName && curTurn.voiceName !== nextTurn.voiceName) ||
        curTurn.characterKey !== nextTurn.characterKey;

      if (genderChanged || voiceChanged) {
        const l = val.leftSig;
        const r = val.rightSig;
        if (l && r && l.voicedCount >= 3 && r.voicedCount >= 3) {
          let shiftScore = 0;
          let f0OctaveDiff: number | null = null;
          if (l.medianF0 && r.medianF0 && l.medianF0 > 0 && r.medianF0 > 0) {
            f0OctaveDiff = Math.abs(Math.log2(r.medianF0 / l.medianF0));
            shiftScore += Math.min(1.25, f0OctaveDiff * 1.45);
          }
          if (l.meanHf !== null && r.meanHf !== null) {
            shiftScore += Math.min(0.65, Math.abs(Math.log((r.meanHf + 0.012) / (l.meanHf + 0.012))) * 0.4);
          }
          if (genderChanged) {
            speakerTerm -= shiftScore * 3.8;
            if (f0OctaveDiff !== null && f0OctaveDiff < 0.22) speakerTerm += 2.4;
          } else {
            speakerTerm -= shiftScore * 1.25;
          }
        }
      }

      return distCost + val.minRms * 12.0 + durTerm + speakerTerm;
    };

    for (let v = 0; v <= V - B; v++) {
      const spanDiff0 = Math.abs(valleys[v].activeSpeechSec - expectedTurnActiveSec[0]);
      dp[0][v] = scoreValley(0, v) + spanDiff0 * 0.65;
    }
    for (let b = 1; b < B; b++) {
      for (let v = b; v <= V - (B - b); v++) {
        const unary = scoreValley(b, v);
        let bestPrev = -1;
        let bestScore = INF;
        for (let pv = b - 1; pv < v; pv++) {
          if (dp[b - 1][pv] >= INF * 0.5) continue;
          if (valleys[v].centerSample - valleys[pv].centerSample < sampleRate * 0.22) continue;
          const spanActive = valleys[v].activeSpeechSec - valleys[pv].activeSpeechSec;
          if (spanActive < 0.12 && valleys[v].centerSample - valleys[pv].centerSample < sampleRate * 0.35) {
            continue;
          }
          const spanCost = Math.abs(spanActive - expectedTurnActiveSec[b]) * 0.65;
          const cand = dp[b - 1][pv] + unary + spanCost;
          if (cand < bestScore) {
            bestScore = cand;
            bestPrev = pv;
          }
        }
        if (bestPrev !== -1) {
          dp[b][v] = bestScore;
          prevIdx[b][v] = bestPrev;
        }
      }
    }

    let bestEndV = -1;
    let bestEndScore = INF;
    for (let v = B - 1; v < V; v++) {
      if (dp[B - 1][v] < bestEndScore) {
        bestEndScore = dp[B - 1][v];
        bestEndV = v;
      }
    }
    if (bestEndV !== -1) {
      const outSec = new Array<number>(B);
      let curV = bestEndV;
      for (let b = B - 1; b >= 0; b--) {
        outSec[b] = valleys[curV].centerSample / sampleRate;
        curV = prevIdx[b][curV];
      }
      return outSec;
    }
  }

  return estActiveSec.map((a) => activeSecToSample(a) / sampleRate);
}

function buildCuesForSpeechPiece(
  turns: ParsedTurnPayload[],
  startOffsetSec: number,
  actualDurationSec: number,
  startCueIndex: number,
  pcm?: Buffer,
  sampleRate = 24000
): SubtitleCuePayload[] {
  const boundarySecs =
    pcm && turns.length > 1
      ? alignTurnsToPcmBoundaries(pcm, sampleRate, turns)
      : (() => {
          const weights = turns.map((t) => computeServerTurnWeight(t));
          const totalWeight = weights.reduce((a, b) => a + b, 0) || 1;
          const out: number[] = [];
          let acc = 0;
          for (let i = 0; i < turns.length - 1; i++) {
            acc += (weights[i] / totalWeight) * actualDurationSec;
            out.push(acc);
          }
          return out;
        })();

  const cues: SubtitleCuePayload[] = [];
  let cursor = startOffsetSec;

  turns.forEach((turn, idx) => {
    const endSec =
      idx === turns.length - 1
        ? startOffsetSec + actualDurationSec
        : startOffsetSec + boundarySecs[idx];
    cues.push({
      index: startCueIndex + idx,
      speakerName: turn.speakerName || "Người dẫn chuyện",
      characterKey: turn.characterKey || "narrator",
      gender: turn.gender === "female" ? "female" : "male",
      ...(turn.voiceName ? { voiceName: turn.voiceName } : {}),
      text: turn.cleanText,
      startSec: Math.round(cursor * 1000) / 1000,
      endSec: Math.round(endSec * 1000) / 1000,
      isTitle: Boolean(turn.isTitle),
      ...(turn.postSilenceSec && turn.postSilenceSec > 0
        ? { postSilenceSec: Math.min(60, Math.round(turn.postSilenceSec * 10) / 10) }
        : {}),
    });
    cursor = endSec;
  });

  return cues;
}

function sendTtsResponse(
  res: any,
  payload: {
    wavBuffer: Buffer;
    sampleRate: number;
    durationSec: number;
    cues: SubtitleCuePayload[];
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
      batchPiece,
      mode = "auto_multi",
      maleVoice = "Charon",
      femaleVoice = "Kore",
      singleVoice = "Kore",
      stylePrompt = "Natural, warm, expressive",
      defaultNarratorGender = "male",
      responseFormat = "binary",
    } = body;

    const chosenMale: VoiceId = isValidVoice(maleVoice) ? maleVoice : "Charon";
    const chosenFemale: VoiceId = isValidVoice(femaleVoice) ? femaleVoice : "Kore";
    const chosenSingle: VoiceId = isValidVoice(singleVoice) ? singleVoice : "Kore";
    const safeMode: VoiceSynthesisMode = mode === "single" ? "single" : "auto_multi";
    const safeDefaultGender: "male" | "female" = defaultNarratorGender === "female" ? "female" : "male";
    const compactStyle = String(stylePrompt || "Natural expressive").slice(0, 56);

    let pieces: BatchPiecePayload[] = [];
    let cacheKey = "";

    if (
      batchPiece &&
      batchPiece.type === "speech" &&
      Array.isArray(batchPiece.turns) &&
      batchPiece.turns.length > 0
    ) {
      const sanitizedTurns: ParsedTurnPayload[] = batchPiece.turns
        .filter((t: any) => t && typeof t.cleanText === "string" && t.cleanText.trim().length > 0)
        .map((t: any) => ({
          characterKey: String(t.characterKey || "narrator"),
          speakerName: String(t.speakerName || "Người dẫn chuyện"),
          gender: t.gender === "female" ? "female" : "male",
          voiceName: isValidVoice(t.voiceName) ? t.voiceName : chosenSingle,
          cleanText: String(t.cleanText).trim(),
          emotionHint: typeof t.emotionHint === "string" ? t.emotionHint : "",
          isTitle: Boolean(t.isTitle),
          isNarrator: Boolean(t.isNarrator),
          postSilenceSec:
            typeof t.postSilenceSec === "number" && t.postSilenceSec > 0
              ? Math.min(60, Math.round(t.postSilenceSec * 10) / 10)
              : undefined,
          ...(typeof t.mixedLanguageHint === "string" && t.mixedLanguageHint.trim()
            ? { mixedLanguageHint: t.mixedLanguageHint.trim().slice(0, 80) }
            : {}),
        }));

      if (sanitizedTurns.length === 0) {
        return res.status(400).json({ error: "Cụm kịch bản không có nội dung hợp lệ để đọc." });
      }

      pieces = [
        {
          type: "speech",
          turns: sanitizedTurns,
          distinctVoices: Array.isArray(batchPiece.distinctVoices)
            ? batchPiece.distinctVoices.filter(isValidVoice)
            : undefined,
          primaryVoice: isValidVoice(batchPiece.primaryVoice) ? batchPiece.primaryVoice : undefined,
          secondaryVoice: isValidVoice(batchPiece.secondaryVoice)
            ? batchPiece.secondaryVoice
            : undefined,
        },
      ];
      const turnsSig = sanitizedTurns
        .map(
          (t) =>
            `${t.voiceName}:${t.isTitle ? 1 : 0}:${t.postSilenceSec && t.postSilenceSec > 0 ? 1 : 0}:${t.emotionHint || ""}:${t.mixedLanguageHint || ""}:${t.cleanText}`
        )
        .join("||");
      cacheKey = `batch|${safeMode}|${chosenSingle}|${compactStyle}|${turnsSig}`;
    } else {
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Vui lòng nhập văn bản cần chuyển thành giọng nói." });
      }
      cacheKey = `direct|${safeMode}|${chosenMale}|${chosenFemale}|${chosenSingle}|${compactStyle}|${safeDefaultGender}|${text.trim()}`;
      pieces = parseDirectTextFallback(text, {
        mode: safeMode,
        maleVoice: chosenMale,
        femaleVoice: chosenFemale,
        singleVoice: chosenSingle,
        defaultNarratorGender: safeDefaultGender,
      });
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
    const cues: SubtitleCuePayload[] = [];
    let sampleRate = 24000;
    let apiCallsUsed = 0;
    let timelineCursorSec = 0;
    let cueCounter = 1;

    for (const piece of pieces) {
      if (piece.type === "silence") {
        const silentSamples = Math.round(piece.seconds * sampleRate);
        pcmBuffers.push(Buffer.alloc(silentSamples * 2));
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
          cueCounter,
          extracted.pcm,
          sampleRate
        );
        cues.push(...pieceCues);
        cueCounter += pieceCues.length;
        timelineCursorSec += pieceDurationSec;
      }
    }

    // 150ms clean trailing silence pad so playback & MP3 encoding never clip the final syllable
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
    return res.status(formatted.status).json({ error: String(formatted.message) });
  }
}
