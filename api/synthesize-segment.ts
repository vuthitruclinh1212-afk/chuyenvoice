import { GoogleGenAI } from "@google/genai";

const VALID_VOICES = ["Puck", "Charon", "Fenrir", "Kore", "Zephyr"] as const;
type VoiceId = (typeof VALID_VOICES)[number];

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
  "nữ", "nu", "female", "giọng nữ", "vai nữ",
  "lan", "mai", "hương", "huong", "linh", "thảo", "thao", "hà", "ha", "ngọc", "ngoc",
  "trang", "vy", "yến", "yen", "nhung", "hạnh", "hanh", "nga", "thúy", "thuy", "ân",
  "cô", "bà", "chị", "em gái", "mẹ", "nàng",
  "elena", "sarah", "emma", "olivia", "sophia", "anna", "alice", "mary", "lisa", "jessica", "rachel", "claire", "woman", "girl", "mother", "sister",
  "苏晴", "小雨", "芳", "娜", "敏", "静", "丽", "淑", "婷", "晴", "雪", "女", "姐", "妈", "姑娘", "女士", "小姐"
];

const MALE_HINTS = [
  "nam", "male", "giọng nam", "vai nam",
  "minh", "hoàng", "hoang", "hùng", "hung", "tuấn", "tuan", "dũng", "dung",
  "hải", "hai", "long", "khang", "bảo", "bao", "quân", "quan", "đức", "duc", "thắng",
  "anh", "ông", "chú", "bác", "cậu", "cha", "bố", "chàng",
  "alex", "david", "john", "michael", "james", "robert", "william", "daniel", "mark", "paul", "kevin", "man", "boy", "father", "brother",
  "林峰", "陈伟", "张", "伟", "强", "磊", "军", "勇", "杰", "峰", "浩", "男", "哥", "爸", "先生"
];

const SILENCE_TAG_REGEX = /\[(?:nghỉ|nghi|pause|silence|chờ|cho|im lặng|im lang)\s*(\d+(?:[.,]\d+)?)\s*(?:s|sec|giây|giay)?\]/gi;

function inferGenderLocal(speakerName: string, textSample: string, defaultGender: "male" | "female"): "male" | "female" {
  const lowerName = speakerName.toLowerCase().trim();
  if (/^(nữ|nu|female|vai nữ|giọng nữ)$/i.test(lowerName)) return "female";
  if (/^(nam|male|vai nam|giọng nam)$/i.test(lowerName)) return "male";

  for (const kw of FEMALE_HINTS) {
    if (lowerName === kw || lowerName.includes(kw)) return "female";
  }
  for (const kw of MALE_HINTS) {
    if (lowerName === kw || lowerName.includes(kw)) return "male";
  }
  const lowerText = textSample.toLowerCase();
  if (/\b(em|cô|chị|nàng|she|her|她)\b/.test(lowerText) && !/\b(anh|ông|he|him|他)\b/.test(lowerText)) {
    return "female";
  }
  return defaultGender;
}

function detectTitleLine(
  line: string,
  lineIndex: number,
  totalLines: number
): { isTitle: boolean; cleanTitle: string } {
  const trimmed = line.trim();
  if (!trimmed) return { isTitle: false, cleanTitle: "" };

  const explicitTagMatch = trimmed.match(
    /^(?:\[(?:tựa đề|tua de|tiêu đề|tieu de|title)\]|#{1,3}|(?:tựa đề|tua de|tiêu đề|tieu de|title)\s*[:：])\s*(.+)$/i
  );
  if (explicitTagMatch) {
    return { isTitle: true, cleanTitle: explicitTagMatch[1].trim() };
  }

  const chapterMatch = trimmed.match(
    /^(?:chương|phần|tập|bài|mục|chapter|part|episode|section|第[一二三四五六七八九十百0-9]+[章回节部])\b.*$/i
  );
  if (chapterMatch && trimmed.length <= 120) {
    return { isTitle: true, cleanTitle: trimmed };
  }

  if (lineIndex === 0 && totalLines > 1 && trimmed.length <= 95) {
    const looksLikeSpeakerLine = /^(\[?[A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,24}\]?)\s*[:：]\s*.+$/.test(trimmed);
    const endsWithDialoguePunct = /[,;]$/.test(trimmed);
    if (!looksLikeSpeakerLine && !endsWithDialoguePunct) {
      return { isTitle: true, cleanTitle: trimmed };
    }
  }

  return { isTitle: false, cleanTitle: trimmed };
}

interface ParsedTurn {
  speakerTag: "Nam" | "Nu";
  cleanText: string;
  isTitle?: boolean;
}

type TimelinePiece =
  | { type: "silence"; seconds: number }
  | { type: "speech"; turns: ParsedTurn[]; hasBothGenders: boolean; singleGender: "male" | "female" };

/**
 * Splits raw text into speech chunks and exact silence blocks.
 * If no [Nghỉ Xs] tags and no titlePauseSec > 0 exist, produces ONE single speech block (1 API call total!).
 */
function buildTimelinePieces(
  rawText: string,
  options: {
    detectTitle: boolean;
    titleGender: "male" | "female";
    titlePauseSec: number;
    defaultNarratorGender: "male" | "female";
  }
): TimelinePiece[] {
  const { detectTitle, titleGender, titlePauseSec, defaultNarratorGender } = options;

  // Step 1: Pre-process lines to expand title pause tags if detectTitle && titlePauseSec > 0
  const rawLines = rawText.split(/\r?\n/);
  const nonEmptyLines = rawLines.map((l) => l.trim()).filter(Boolean);
  let nonEmptyIdx = 0;

  const processedLines: string[] = [];
  for (const line of rawLines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const withoutSilence = trimmed.replace(new RegExp(SILENCE_TAG_REGEX.source, "gi"), "").trim();
    if (detectTitle && withoutSilence) {
      const titleCheck = detectTitleLine(withoutSilence, nonEmptyIdx, nonEmptyLines.length);
      if (titleCheck.isTitle) {
        // Normalize explicit [Tựa đề] marker so downstream chunk parser recognizes it cleanly
        const normalizedTitleLine = `[Tựa đề] ${titleCheck.cleanTitle}`;
        // Preserve any explicit silence tags that might have been on the same line
        processedLines.push(normalizedTitleLine);
        if (titlePauseSec > 0) {
          processedLines.push(`[Nghỉ ${titlePauseSec}s]`);
        }
        nonEmptyIdx++;
        continue;
      }
    }

    processedLines.push(trimmed);
    nonEmptyIdx++;
  }

  const normalizedScript = processedLines.join("\n");

  // Step 2: Tokenize script into alternating text chunks and explicit silence blocks
  const pieces: TimelinePiece[] = [];
  const regex = new RegExp(SILENCE_TAG_REGEX.source, "gi");
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  const speakerGenderCache = new Map<string, "male" | "female">();
  const speakerRegex = /^\[?([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,28}?)\]?(?:\s*[(\[（]([^)\]）]+)[)\]）])?\s*[:：]\s*(.+)$/;

  const pushSpeechChunk = (chunkText: string) => {
    const lines = chunkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) return;

    const turns: ParsedTurn[] = [];
    let hasMale = false;
    let hasFemale = false;

    for (const line of lines) {
      let gender: "male" | "female" = defaultNarratorGender;
      let spoken = line;
      let isTitle = false;

      const explicitTitleMatch = line.match(/^\[Tựa đề\]\s*(.+)$/i);
      if (explicitTitleMatch) {
        isTitle = true;
        gender = titleGender;
        spoken = explicitTitleMatch[1].trim();
      } else {
        const spMatch = line.match(speakerRegex);
        if (spMatch) {
          const name = spMatch[1].trim();
          spoken = spMatch[3].trim();
          const isNarrator = /^(người dẫn chuyện|dẫn chuyện|narrator|旁白)$/i.test(name);
          if (isNarrator) {
            gender = defaultNarratorGender;
          } else {
            const key = name.toLowerCase();
            if (!speakerGenderCache.has(key)) {
              speakerGenderCache.set(key, inferGenderLocal(name, spoken, defaultNarratorGender));
            }
            gender = speakerGenderCache.get(key)!;
          }
        }
      }

      // Remove stage directions in parentheses like "(trầm ấm)"
      spoken = spoken
        .replace(/[(\[（][^)\]）]{1,35}[)\]）]/g, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (!spoken) continue;

      if (gender === "female") hasFemale = true;
      else hasMale = true;

      const tag: "Nam" | "Nu" = gender === "female" ? "Nu" : "Nam";

      // Merge consecutive turns of the same gender & non-title status to keep parts ultra compact
      const prev = turns[turns.length - 1];
      if (prev && prev.speakerTag === tag && !prev.isTitle && !isTitle) {
        prev.cleanText += " " + spoken;
      } else {
        turns.push({ speakerTag: tag, cleanText: spoken, isTitle });
      }
    }

    if (turns.length > 0) {
      pieces.push({
        type: "speech",
        turns,
        hasBothGenders: hasMale && hasFemale,
        singleGender: hasFemale && !hasMale ? "female" : "male",
      });
    }
  };

  while ((match = regex.exec(normalizedScript)) !== null) {
    const beforeText = normalizedScript.slice(lastIndex, match.index);
    pushSpeechChunk(beforeText);

    const rawSec = parseFloat(match[1].replace(",", "."));
    const clampedSec = Math.min(60, Math.max(0.2, Number.isFinite(rawSec) ? rawSec : 2));
    // Merge adjacent silence blocks
    const prevPiece = pieces[pieces.length - 1];
    if (prevPiece && prevPiece.type === "silence") {
      prevPiece.seconds = Math.min(60, prevPiece.seconds + clampedSec);
    } else {
      pieces.push({ type: "silence", seconds: clampedSec });
    }

    lastIndex = match.index + match[0].length;
  }

  const remainingText = normalizedScript.slice(lastIndex);
  pushSpeechChunk(remainingText);

  return pieces;
}

/**
 * Extracts raw 16-bit mono PCM payload and sample rate from a base64 WAV returned by Gemini 3.8 TTS.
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
 * Wraps concatenated 16-bit mono PCM buffers into a standard RIFF WAV Base64 string.
 */
function wrapPcmBuffersToWavBase64(pcmBuffers: Buffer[], sampleRate = 24000): string {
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

  return Buffer.concat([header, ...pcmBuffers]).toString("base64");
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

/**
 * Extracts and concatenates PCM from ALL audio parts in a Gemini TTS response
 * (protects against multi-part audio responses where reading only parts[0] would drop the tail).
 */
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

/**
 * Keeps normal passages (<= 1500 chars) in ONE single API call, while safely splitting
 * very long passages at sentence boundaries so the TTS model never hits its per-turn audio cap.
 */
function splitLongSpeechPieceIfNeeded(
  piece: Extract<TimelinePiece, { type: "speech" }>,
  maxChars = 1500
): Extract<TimelinePiece, { type: "speech" }>[] {
  const totalChars = piece.turns.reduce((sum, t) => sum + t.cleanText.length, 0);
  if (totalChars <= maxChars) {
    return [piece];
  }

  const expandedTurns: ParsedTurn[] = [];
  for (const turn of piece.turns) {
    if (turn.cleanText.length <= maxChars) {
      expandedTurns.push(turn);
      continue;
    }
    const sentences = turn.cleanText.match(/[^.!?。！？\n]+[.!?。！？]?/g) || [turn.cleanText];
    let current = "";
    for (const s of sentences) {
      const trimmedS = s.trim();
      if (!trimmedS) continue;
      if (current.length + trimmedS.length + 1 > maxChars && current.length > 0) {
        expandedTurns.push({ ...turn, cleanText: current.trim() });
        current = trimmedS;
      } else {
        current = current ? `${current} ${trimmedS}` : trimmedS;
      }
    }
    if (current.trim()) {
      expandedTurns.push({ ...turn, cleanText: current.trim() });
    }
  }

  const subPieces: Extract<TimelinePiece, { type: "speech" }>[] = [];
  let batch: ParsedTurn[] = [];
  let batchChars = 0;

  const flushBatch = () => {
    if (batch.length === 0) return;
    const hasMale = batch.some((t) => t.speakerTag === "Nam");
    const hasFemale = batch.some((t) => t.speakerTag === "Nu");
    subPieces.push({
      type: "speech",
      turns: batch,
      hasBothGenders: hasMale && hasFemale,
      singleGender: hasFemale && !hasMale ? "female" : "male",
    });
    batch = [];
    batchChars = 0;
  };

  for (const t of expandedTurns) {
    if (batchChars + t.cleanText.length > maxChars && batch.length > 0) {
      flushBatch();
    }
    batch.push(t);
    batchChars += t.cleanText.length;
  }
  flushBatch();

  return subPieces;
}

async function synthesizeSpeechPiece(
  ttsAi: GoogleGenAI,
  piece: Extract<TimelinePiece, { type: "speech" }>,
  config: {
    mode: "auto_multi" | "single";
    chosenMale: VoiceId;
    chosenFemale: VoiceId;
    chosenSingle: VoiceId;
    compactStyle: string;
  }
): Promise<{ pcm: Buffer; sampleRate: number }> {
  const { mode, chosenMale, chosenFemale, chosenSingle, compactStyle } = config;
  const useMultiSpeaker = mode === "auto_multi" && piece.hasBothGenders && piece.turns.length > 1;

  let extractedAudio: { pcm: Buffer; sampleRate: number } | null = null;
  let lastErr: any = null;

  if (useMultiSpeaker) {
    const multiParts = piece.turns.map((t) => ({
      text: ensureTerminalPunctuation(t.cleanText),
      speechMetadata: {
        speaker: t.speakerTag === "Nu" ? "Speaker2" : "Speaker1",
        style: t.isTitle ? `Clear studio title announcement, ${compactStyle}` : compactStyle,
      },
    }));

    const modelsToTry = ["gemini-3.8-flash-tts", "gemini-3.8-flash-lite-tts"];
    for (let i = 0; i < modelsToTry.length; i++) {
      if (i > 0) await sleep(1400);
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
                      voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenMale } },
                    },
                    {
                      speaker: "Speaker2",
                      voiceConfig: { prebuiltVoiceConfig: { voiceName: chosenFemale } },
                    },
                  ],
                },
              },
            },
          }),
          40000,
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
    const cleanFullText = ensureTerminalPunctuation(
      piece.turns.map((t) => ensureTerminalPunctuation(t.cleanText)).join(" ")
    );
    const isSingleTitleOnly = piece.turns.length === 1 && Boolean(piece.turns[0].isTitle);
    const activeVoice: VoiceId =
      mode === "single"
        ? chosenSingle
        : piece.singleGender === "female"
        ? chosenFemale
        : chosenMale;

    const singleAttempts = [
      { model: "gemini-3.8-flash-lite-tts", wait: 0 },
      { model: "gemini-3.8-flash-tts", wait: 1400 },
      { model: "gemini-3.8-flash-lite-tts", wait: 2800 },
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
                    speechMetadata: {
                      style: isSingleTitleOnly
                        ? `Clear studio title announcement, ${compactStyle}`
                        : compactStyle,
                    },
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
          40000,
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
      detectTitle = true,
      titleGender = "male",
      titlePauseSec = 0,
      defaultNarratorGender = "male",
    } = body;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Vui lòng nhập văn bản cần chuyển thành giọng nói." });
    }

    const chosenMale: VoiceId = VALID_VOICES.includes(maleVoice) ? maleVoice : "Charon";
    const chosenFemale: VoiceId = VALID_VOICES.includes(femaleVoice) ? femaleVoice : "Kore";
    const chosenSingle: VoiceId = VALID_VOICES.includes(singleVoice) ? singleVoice : "Kore";
    const safeTitleGender: "male" | "female" = titleGender === "female" ? "female" : "male";
    const safeDefaultGender: "male" | "female" = defaultNarratorGender === "female" ? "female" : "male";
    const safeTitlePauseSec = Math.min(15, Math.max(0, Number(titlePauseSec) || 0));

    const compactStyle = String(stylePrompt || "Natural expressive").slice(0, 60);

    const cacheKey = `${mode}|${chosenMale}|${chosenFemale}|${chosenSingle}|${compactStyle}|${detectTitle}|${safeTitleGender}|${safeTitlePauseSec}|${safeDefaultGender}|${text.trim()}`;
    const cachedAudio = getCachedTts(cacheKey);
    if (cachedAudio) {
      return res.status(200).json({
        audioBase64: cachedAudio,
        mimeType: "audio/wav",
        cached: true,
      });
    }

    const rawPieces = buildTimelinePieces(text, {
      detectTitle: Boolean(detectTitle),
      titleGender: safeTitleGender,
      titlePauseSec: safeTitlePauseSec,
      defaultNarratorGender: safeDefaultGender,
    });

    if (rawPieces.length === 0) {
      return res.status(400).json({ error: "Văn bản không có nội dung hợp lệ để đọc." });
    }

    // Expand only pieces that exceed 1500 characters so normal texts stay 1 single call
    const pieces: TimelinePiece[] = [];
    for (const piece of rawPieces) {
      if (piece.type === "silence") {
        pieces.push(piece);
      } else {
        pieces.push(...splitLongSpeechPieceIfNeeded(piece, 1500));
      }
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
    let sampleRate = 24000;
    let apiCallsUsed = 0;

    for (const piece of pieces) {
      if (piece.type === "silence") {
        const silentSamples = Math.round(piece.seconds * sampleRate);
        pcmBuffers.push(Buffer.alloc(silentSamples * 2));
      } else {
        if (apiCallsUsed > 0) {
          await sleep(600);
        }
        const extracted = await synthesizeSpeechPiece(ttsAi, piece, {
          mode: mode === "single" ? "single" : "auto_multi",
          chosenMale,
          chosenFemale,
          chosenSingle,
          compactStyle,
        });
        apiCallsUsed++;
        sampleRate = extracted.sampleRate || 24000;
        pcmBuffers.push(extracted.pcm);
      }
    }

    // Add 150ms clean trailing silence pad so audio playback & MP3 encoding never clip the final syllable
    pcmBuffers.push(Buffer.alloc(Math.round(sampleRate * 0.15) * 2));

    const finalWavBase64 = wrapPcmBuffersToWavBase64(pcmBuffers, sampleRate);
    setCachedTts(cacheKey, finalWavBase64);

    return res.status(200).json({
      audioBase64: finalWavBase64,
      mimeType: "audio/wav",
      apiCallsUsed,
    });
  } catch (error: any) {
    const formatted = formatCleanTtsError(error);
    return res.status(formatted.status).json({ error: formatted.message });
  }
}
