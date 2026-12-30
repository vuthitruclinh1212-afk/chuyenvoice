import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Sparkles,
  Mic,
  Sliders,
  AudioLines,
  Layers,
  Repeat,
  Headphones,
  BarChart3,
  Loader2,
} from "lucide-react";
import {
  ACOUSTIC_PRESET_DEFAULTS,
  AcousticFineTune,
  AcousticPresetId,
  AmbientBgmId,
  CustomVoiceProfile,
  EMOTION_PRESETS,
  ExportQualityKey,
  HistoryRecordMeta,
  ShadowingMuteMode,
  StudioProSubTab,
  StudioTab,
  SubtitleCue,
  SynthesizedChunk,
  VoiceId,
  VoiceSynthesisMode,
} from "./types/studio";
import { SAMPLE_SCRIPTS } from "./data/sampleScripts";
import { parseScriptUnified, type SynthesisBatchPiece } from "./shared/scriptParser";
import {
  applyBackgroundMixToWav,
  convertWavBufferToExportAsync,
  processMasterChunksAsync,
  triggerBlobDownload,
} from "./utils/audioEngine";
import { decodeUploadedAudioToMonoFloat, getBuiltinSfxWavBuffer } from "./utils/ambientSfxEngine";
import { recordUsageEvent } from "./utils/usageTracker";
import { applyAcousticPresetToWav } from "./utils/webAudioStudio";
import { generateLrcContent, generateSrtContent } from "./utils/subtitleExporter";
import {
  deleteHistoryRecord,
  loadHistoryMetadataList,
  renameHistoryRecord,
  saveHistoryRecord,
  updateHistoryCuesRecord,
  updateHistoryScriptRecord,
} from "./utils/historyStorage";
import { SIREN_ASSETS } from "./assets/sirenAssets";
import { SirenCrestLogo } from "./components/SirenChrome";
import { TidalHarpWorkspace } from "./components/TidalHarpWorkspace";
import { ScriptOrchestratorPanel } from "./components/ScriptOrchestratorPanel";
import { MasterDeckHandle, MasterExportDeck } from "./components/MasterExportDeck";
import { ConversionHistoryPanel } from "./components/ConversionHistoryPanel";
import { OrbitalCastConstellation } from "./components/OrbitalCastConstellation";
import {
  MasterAcousticSubtitleTab,
  VoiceVaultTab,
} from "./components/SecondaryStudioTabs";
import { AdvancedVoiceStudioTab } from "./components/AdvancedVoiceStudioTab";
import { MultiTrackTimelineTab } from "./components/MultiTrackTimelineTab";
import { DictationTrainerTab } from "./components/DictationTrainerTab";
import { UsageBudgetTab } from "./components/UsageBudgetTab";

interface BinaryTtsResponse {
  wavBuffer: ArrayBuffer;
  sampleRate: number;
  durationSec: number;
  apiCallsUsed: number;
  cached: boolean;
  cues: SubtitleCue[];
}

function decodeBase64Utf8Json<T>(base64Str: string): T | null {
  try {
    const binary = window.atob(base64Str);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const jsonStr = new TextDecoder("utf-8").decode(bytes);
    return JSON.parse(jsonStr) as T;
  } catch {
    return null;
  }
}

function extractReadableError(input: unknown, fallback: string): string {
  if (!input) return fallback;
  if (typeof input === "string") {
    const trimmed = input.trim();
    return trimmed && trimmed !== "[object Object]" ? trimmed : fallback;
  }
  if (typeof input === "object") {
    const obj = input as Record<string, unknown>;
    if (typeof obj.message === "string" && obj.message.trim()) {
      return obj.message.trim();
    }
    if (obj.error) {
      return extractReadableError(obj.error, fallback);
    }
    if (typeof obj.code === "string" && obj.code.trim()) {
      return `Lỗi máy chủ (${obj.code.trim()}). Vui lòng thử lại sau giây lát.`;
    }
  }
  return fallback;
}

async function fetchBinaryTtsBatch(payload: Record<string, unknown>): Promise<BinaryTtsResponse> {
  const res = await fetch("/api/synthesize-segment", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "audio/wav, application/json",
    },
    body: JSON.stringify({ ...payload, responseFormat: "binary" }),
  });

  const contentType = (res.headers.get("content-type") || "").toLowerCase();

  if (!res.ok) {
    const raw = await res.text();
    let msg = `Máy chủ trả về lỗi (${res.status}).`;
    if (contentType.includes("application/json") || raw.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(raw);
        msg = extractReadableError(parsed?.error ?? parsed, msg);
      } catch {}
    } else if (res.status === 413) {
      msg = "Đoạn văn bản vượt quá giới hạn kích thước phản hồi (413). Hãy chèn thêm [Nghỉ 2s] để chia nhỏ.";
    } else if (res.status === 502 || res.status === 503 || res.status === 504) {
      msg = "Máy chủ tạm thời quá tải hoặc đang khởi động lại. Vui lòng thử lại sau vài giây.";
    }
    throw new Error(msg);
  }

  if (contentType.includes("audio/wav")) {
    const wavBuffer = await res.arrayBuffer();
    const metaHeader = res.headers.get("x-vox-meta");
    const meta = metaHeader
      ? decodeBase64Utf8Json<{
          sampleRate?: number;
          durationSec?: number;
          apiCallsUsed?: number;
          cached?: boolean;
          cues?: SubtitleCue[];
        }>(metaHeader)
      : null;

    return {
      wavBuffer,
      sampleRate: meta?.sampleRate || 24000,
      durationSec: meta?.durationSec || Math.max(0, (wavBuffer.byteLength - 44) / 2 / 24000),
      apiCallsUsed: meta?.apiCallsUsed ?? 1,
      cached: Boolean(meta?.cached),
      cues: Array.isArray(meta?.cues) ? meta.cues : [],
    };
  }

  // Fallback JSON compatibility
  const data = await res.json();
  if (!data?.audioBase64) {
    throw new Error(data?.error || "Không nhận được dữ liệu âm thanh từ máy chủ.");
  }
  const binaryString = window.atob(data.audioBase64);
  const bytes = new Uint8Array(new ArrayBuffer(binaryString.length));
  for (let i = 0; i < binaryString.length; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return {
    wavBuffer: bytes.buffer,
    sampleRate: data.sampleRate || 24000,
    durationSec: data.durationSec || Math.max(0, (bytes.byteLength - 44) / 2 / 24000),
    apiCallsUsed: data.apiCallsUsed ?? 1,
    cached: Boolean(data.cached),
    cues: Array.isArray(data.cues) ? data.cues : [],
  };
}

export default function App() {
  const [activeTab, setActiveTab] = useState<StudioTab>("script");

  // Script & Director Settings
  const [scriptText, setScriptText] = useState<string>(SAMPLE_SCRIPTS[0].content);
  const [fileName, setFileName] = useState<string>(SAMPLE_SCRIPTS[0].suggestedFileName);
  const [voiceMode, setVoiceMode] = useState<VoiceSynthesisMode>("auto_multi");
  const [autoNativeForeignPronunciation, setAutoNativeForeignPronunciation] =
    useState<boolean>(true);
  const [studioProSubTab, setStudioProSubTab] = useState<StudioProSubTab>("voice_clone");
  const [maleVoice, setMaleVoice] = useState<VoiceId>("Charon");
  const [femaleVoice, setFemaleVoice] = useState<VoiceId>("Kore");
  const [singleVoice, setSingleVoice] = useState<VoiceId>("Kore");
  const [selectedEmotionIdx, setSelectedEmotionIdx] = useState<number>(0);

  const [detectTitle, setDetectTitle] = useState<boolean>(true);
  const [titleGender, setTitleGender] = useState<"male" | "female">("male");
  const [titlePauseSec, setTitlePauseSec] = useState<number>(2.5);
  const [defaultNarratorGender, setDefaultNarratorGender] = useState<"male" | "female">("male");

  // Per-character custom voice & gender overrides (supports 3+ characters!)
  const [characterVoiceMap, setCharacterVoiceMap] = useState<Record<string, VoiceId>>({});
  const [characterGenderMap, setCharacterGenderMap] = useState<Record<string, "male" | "female">>({});

  // Master Console DSP, 0-Token BGM & Export Settings (all 0-token local!)
  const [globalSpeed, setGlobalSpeed] = useState<number>(1.0);
  const [globalPitch, setGlobalPitch] = useState<number>(0);
  const [pauseBetweenMs, setPauseBetweenMs] = useState<number>(0);
  const [shadowingMute, setShadowingMute] = useState<ShadowingMuteMode>("off");
  const [acousticPreset, setAcousticPreset] = useState<AcousticPresetId>("clean_studio");
  const [acousticFineTune, setAcousticFineTune] = useState<AcousticFineTune>(() => ({
    ...ACOUSTIC_PRESET_DEFAULTS.clean_studio,
  }));
  const [bgmId, setBgmId] = useState<AmbientBgmId>("none");
  const [bgmVolume, setBgmVolume] = useState<number>(0.22);
  const [autoDucking, setAutoDucking] = useState<boolean>(true);
  const [customBgmSamples, setCustomBgmSamples] = useState<Float32Array | null>(null);
  const [customBgmName, setCustomBgmName] = useState<string | null>(null);
  const [exportQuality, setExportQuality] = useState<ExportQualityKey>("mp3_320");

  // Synthesized Raw Audio State & Processed Master State
  const [rawChunks, setRawChunks] = useState<SynthesizedChunk[]>([]);
  const [baseCues, setBaseCues] = useState<SubtitleCue[]>([]);
  const [baseDurationSec, setBaseDurationSec] = useState<number>(0);

  const [masterWavBuffer, setMasterWavBuffer] = useState<ArrayBuffer | null>(null);
  const [masterWavBlob, setMasterWavBlob] = useState<Blob | null>(null);
  const [masterAudioUrl, setMasterAudioUrl] = useState<string | null>(null);
  const [masterDurationSec, setMasterDurationSec] = useState<number>(0);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [playbackTimeSec, setPlaybackTimeSec] = useState<number>(0);
  const [isMasterPlaying, setIsMasterPlaying] = useState<boolean>(false);

  const handleChangeAcousticPreset = useCallback((nextPreset: AcousticPresetId) => {
    setAcousticPreset(nextPreset);
    setAcousticFineTune({ ...ACOUSTIC_PRESET_DEFAULTS[nextPreset] });
  }, []);

  // Operational States
  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [generationProgressText, setGenerationProgressText] = useState<string>("");
  const [isProcessingDsp, setIsProcessingDsp] = useState<boolean>(false);
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);
  const [savedJustNow, setSavedJustNow] = useState<boolean>(false);

  // Lightweight IndexedDB History Metadata (no heavy blobs stored in React state!)
  const [historyRecords, setHistoryRecords] = useState<HistoryRecordMeta[]>([]);

  // Client-side per-batch cache (0 extra tokens on unchanged batches!)
  const speechBatchCacheRef = useRef<Map<string, BinaryTtsResponse>>(new Map());
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const masterDeckRef = useRef<MasterDeckHandle | null>(null);
  const masterUrlRef = useRef<string | null>(null);
  const dspRequestVersionRef = useRef<number>(0);
  const bgParallaxRef = useRef<HTMLDivElement | null>(null);

  // Load lightweight history list on mount
  useEffect(() => {
    loadHistoryMetadataList().then(setHistoryRecords);
    return () => {
      if (masterUrlRef.current) {
        URL.revokeObjectURL(masterUrlRef.current);
      }
    };
  }, []);

  // Subtle GPU-accelerated background parallax (<= 12px, disabled on < 900px & reduced-motion)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
    if (reducedMotion) return;

    let raf = 0;
    let targetX = 0;
    let targetY = 0;

    const applyParallax = () => {
      raf = 0;
      if (bgParallaxRef.current) {
        bgParallaxRef.current.style.transform = `translate3d(${targetX.toFixed(1)}px, ${targetY.toFixed(
          1
        )}px, 0) scale(1.03)`;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      if (window.innerWidth < 900) return;
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2; // -1..1
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      targetX = Math.max(-12, Math.min(12, -nx * 10));
      targetY = Math.max(-12, Math.min(12, -ny * 10));
      if (!raf) {
        raf = requestAnimationFrame(applyParallax);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // Always parse full dialogue with minimal API calls; shadowing mute runs locally (0 tokens!) after synthesis
  const parsedScript = useMemo(
    () =>
      parseScriptUnified(scriptText, {
        detectTitle,
        titleGender,
        titlePauseSec,
        defaultNarratorGender,
        voiceMode,
        maleVoice,
        femaleVoice,
        singleVoice,
        characterVoiceMap,
        characterGenderMap,
        shadowingMute: "off",
        autoNativeForeignPronunciation,
      }),
    [
      scriptText,
      detectTitle,
      titleGender,
      titlePauseSec,
      defaultNarratorGender,
      voiceMode,
      maleVoice,
      femaleVoice,
      singleVoice,
      characterVoiceMap,
      characterGenderMap,
      autoNativeForeignPronunciation,
    ]
  );

  // Non-blocking Web Worker DSP + Web Audio Acoustic Mastering Pipeline
  useEffect(() => {
    if (rawChunks.length === 0) return;

    const myVersion = ++dspRequestVersionRef.current;
    const timer = window.setTimeout(async () => {
      setIsProcessingDsp(true);
      try {
        // Step 1: Zero-token Shadowing Mute + WSOLA Speed + Anti-aliased Pitch + PauseBetweenMs in background Web Worker
        const dspOut = await processMasterChunksAsync(
          rawChunks,
          globalSpeed,
          globalPitch,
          pauseBetweenMs,
          shadowingMute
        );
        if (myVersion !== dspRequestVersionRef.current) return;

        // Step 2: 0-Token Web Audio API Studio Acoustic Preset (OfflineAudioContext)
        const acousticOut = await applyAcousticPresetToWav(
          dspOut.wavBuffer,
          acousticPreset,
          acousticFineTune
        );
        if (myVersion !== dspRequestVersionRef.current) return;

        // Step 3: 0-Token Built-in / Uploaded Background Music + Sidechain Auto-Ducking
        const finalMaster = applyBackgroundMixToWav(acousticOut.wavBuffer, {
          bgmId,
          bgmVolume,
          autoDucking,
          customBgmSamples,
        });

        // Revoke previous Blob URL to prevent memory leak
        if (masterUrlRef.current) {
          URL.revokeObjectURL(masterUrlRef.current);
        }
        const nextUrl = URL.createObjectURL(finalMaster.wavBlob);
        masterUrlRef.current = nextUrl;

        setMasterWavBuffer(finalMaster.wavBuffer);
        setMasterWavBlob(finalMaster.wavBlob);
        setMasterAudioUrl(nextUrl);
        setMasterDurationSec(finalMaster.durationSec);
        setWaveformPeaks(dspOut.waveformPeaks);
      } catch (err) {
        console.warn("DSP pipeline error:", err);
      } finally {
        if (myVersion === dspRequestVersionRef.current) {
          setIsProcessingDsp(false);
        }
      }
    }, 120);

    return () => window.clearTimeout(timer);
  }, [
    rawChunks,
    globalSpeed,
    globalPitch,
    pauseBetweenMs,
    shadowingMute,
    acousticPreset,
    acousticFineTune,
    bgmId,
    bgmVolume,
    autoDucking,
    customBgmSamples,
  ]);

  // Helper: Insert quick tag into script
  const handleInsertQuickTag = (snippet: string, placeAtStart = false) => {
    const el = textareaRef.current;
    if (placeAtStart) {
      setScriptText((prev) => `${snippet}${prev.trimStart()}`);
      return;
    }
    if (!el) {
      setScriptText((prev) => `${prev.trimEnd()}\n${snippet}`);
      return;
    }
    const start = el.selectionStart ?? scriptText.length;
    const end = el.selectionEnd ?? scriptText.length;
    const before = scriptText.slice(0, start);
    const after = scriptText.slice(end);
    const needsLeadNewline = before.length > 0 && !before.endsWith("\n");
    const insertion = `${needsLeadNewline ? "\n" : ""}${snippet}`;
    const updated = before + insertion + after;
    setScriptText(updated);

    requestAnimationFrame(() => {
      el.focus();
      const pos = before.length + insertion.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const handleAddRoleTemplate = (name: string, gender: "male" | "female") => {
    const key = name.toLowerCase().replace(/\s+/g, "-");
    setCharacterGenderMap((prev) => ({ ...prev, [key]: gender }));
    handleInsertQuickTag(`${name}: `);
  };

  const handleAssignCharacterVoice = (charKey: string, voice: VoiceId) => {
    setCharacterVoiceMap((prev) => ({ ...prev, [charKey]: voice }));
  };

  const handleToggleCharacterGender = (charKey: string, gender: "male" | "female") => {
    setCharacterGenderMap((prev) => ({ ...prev, [charKey]: gender }));
    // Also pick an appropriate default voice for the new gender if not explicitly customized
    setCharacterVoiceMap((prev) => ({
      ...prev,
      [charKey]: gender === "female" ? femaleVoice : maleVoice,
    }));
  };

  // Main Synthesis Action: Token-Minimal + Vercel 4.5MB Payload-Safe + Per-Batch Caching!
  const handleGenerateVoice = async () => {
    if (parsedScript.batchPieces.length === 0) {
      setErrorMessage("Vui lòng nhập nội dung kịch bản trước khi lồng tiếng.");
      return;
    }

    setErrorMessage(null);
    setStatusBanner(null);
    setIsGenerating(true);

    const stylePrompt =
      EMOTION_PRESETS[selectedEmotionIdx]?.stylePrompt || "Natural, warm, expressive";

    try {
      const pieces = parsedScript.batchPieces;
      const speechPiecesCount = pieces.filter((p) => p.type === "speech").length;
      const builtChunks: SynthesizedChunk[] = [];
      const builtCues: SubtitleCue[] = [];
      let cursorSec = 0;
      let cueIndex = 1;
      let apiCallsMade = 0;
      let cacheHits = 0;
      let speechIdx = 0;

      for (let i = 0; i < pieces.length; i++) {
        const piece = pieces[i];

        if (piece.type === "silence") {
          builtChunks.push({
            id: `chunk-silence-${i}`,
            kind: "silence",
            sampleRate: 24000,
            durationSec: piece.seconds,
            cues: [],
          });
          if (piece.mutedTurn) {
            builtCues.push({
              index: cueIndex++,
              speakerName: piece.mutedTurn.speakerName,
              characterKey: piece.mutedTurn.characterKey,
              gender: piece.mutedTurn.gender,
              text: `[Luyện nói] ${piece.mutedTurn.cleanText}`,
              startSec: Math.round(cursorSec * 1000) / 1000,
              endSec: Math.round((cursorSec + piece.seconds) * 1000) / 1000,
              muted: true,
            });
          }
          cursorSec += piece.seconds;
          continue;
        }

        if (piece.type === "sfx") {
          const sfxWav = getBuiltinSfxWavBuffer(piece.sfxId, 24000);
          builtChunks.push({
            id: `chunk-sfx-${i}`,
            kind: "sfx",
            sampleRate: 24000,
            durationSec: piece.durationSec,
            wavBuffer: sfxWav,
            sfxId: piece.sfxId,
            cues: [],
          });
          builtCues.push({
            index: cueIndex++,
            speakerName: "SFX",
            characterKey: "sfx",
            gender: "male",
            text: `[${piece.label}]`,
            startSec: Math.round(cursorSec * 1000) / 1000,
            endSec: Math.round((cursorSec + piece.durationSec) * 1000) / 1000,
            isSfx: true,
            sfxId: piece.sfxId,
          });
          cursorSec += piece.durationSec;
          continue;
        }

        speechIdx++;
        setGenerationProgressText(
          speechPiecesCount > 1
            ? `Đang lồng tiếng cụm ${speechIdx}/${speechPiecesCount} (tối ưu payload)...`
            : "Đang lồng tiếng toàn bộ kịch bản (1 lượt gọi API)..."
        );

        const speechPiece = piece as Extract<SynthesisBatchPiece, { type: "speech" }>;
        const batchSig = [
          voiceMode,
          singleVoice,
          stylePrompt,
          ...speechPiece.turns.map(
            (t) =>
              `${t.voiceName}|${t.isTitle ? 1 : 0}|${t.postSilenceSec && t.postSilenceSec > 0 ? 1 : 0}|${t.emotionHint}|${t.mixedLanguageHint || ""}|${t.cleanText}`
          ),
        ].join("::");

        let result = speechBatchCacheRef.current.get(batchSig);
        if (result) {
          cacheHits++;
        } else {
          if (apiCallsMade > 0) {
            await new Promise((r) => setTimeout(r, 650));
          }
          result = await fetchBinaryTtsBatch({
            batchPiece: speechPiece,
            mode: voiceMode,
            maleVoice,
            femaleVoice,
            singleVoice,
            stylePrompt,
          });
          speechBatchCacheRef.current.set(batchSig, result);
          apiCallsMade += result.apiCallsUsed;
          if (result.cached) cacheHits++;
        }

        const cuesWithCurrentPauses = result.cues.map((c, idx) => {
          const turnPause = speechPiece.turns[idx]?.postSilenceSec;
          const postSilenceSec =
            typeof turnPause === "number" && turnPause > 0
              ? turnPause
              : typeof c.postSilenceSec === "number" && c.postSilenceSec > 0
              ? c.postSilenceSec
              : undefined;
          return postSilenceSec ? { ...c, postSilenceSec } : { ...c, postSilenceSec: undefined };
        });

        let chunkPauseOffset = 0;
        const chunkCues = cuesWithCurrentPauses.map((c) => {
          const start = cursorSec + chunkPauseOffset + c.startSec;
          const end = cursorSec + chunkPauseOffset + c.endSec;
          if (c.postSilenceSec && c.postSilenceSec > 0) {
            chunkPauseOffset += c.postSilenceSec;
          }
          return {
            ...c,
            index: cueIndex++,
            startSec: Math.round(start * 1000) / 1000,
            endSec: Math.round(end * 1000) / 1000,
          };
        });
        builtCues.push(...chunkCues);

        const genders = new Set(speechPiece.turns.map((t) => t.gender));
        builtChunks.push({
          id: `chunk-speech-${i}`,
          kind: "speech",
          sampleRate: result.sampleRate,
          durationSec: result.durationSec,
          wavBuffer: result.wavBuffer,
          speakerGender:
            genders.size > 1 ? "mixed" : genders.has("female") ? "female" : "male",
          // Store chunk-local cues (0..durationSec) so silence splicing & role muting align accurately per chunk!
          cues: cuesWithCurrentPauses,
        });

        cursorSec += result.durationSec + chunkPauseOffset;
      }

      setRawChunks(builtChunks);
      setBaseCues(builtCues);
      setBaseDurationSec(cursorSec);

      const summaryNote =
        apiCallsMade === 0 && cacheHits > 0
          ? `Đã tái sử dụng bộ nhớ đệm (0 Token mới tiêu thụ)! Bấm nút Lưu ở thanh phát bên dưới nếu muốn giữ bản thu này trong Thư Viện.`
          : `Hoàn tất lồng tiếng trong ${apiCallsMade} lượt gọi API${
              cacheHits > 0 ? ` (${cacheHits} đoạn dùng lại từ đệm)` : ""
            }. Mọi chỉnh sửa tốc độ, cao độ, âm học đều tốn 0 Token — bấm Lưu ở thanh phát để đưa vào Thư Viện.`;
      setStatusBanner(summaryNote);

      recordUsageEvent({
        charsConverted: apiCallsMade > 0 ? parsedScript.charCount : 0,
        audioDurationSec: cursorSec / Math.max(0.25, globalSpeed),
        apiCalls: apiCallsMade,
        cacheHits,
      });
    } catch (err: any) {
      setErrorMessage(
        extractReadableError(err, "Lỗi khi tổng hợp giọng nói. Vui lòng thử lại.")
      );
    } finally {
      setIsGenerating(false);
      setGenerationProgressText("");
    }
  };

  // Manual Save Current Master (after user tweaks Speed / Pitch / Acoustic Preset)
  const handleSaveMasterToHistory = async () => {
    if (!masterWavBlob) return;
    setErrorMessage(null);

    const newMeta: HistoryRecordMeta = {
      id: `take-${Date.now()}`,
      fileName: fileName.trim() || `voxstage-${Date.now()}`,
      createdAt: new Date().toISOString(),
      durationSec: masterDurationSec,
      characterCount: parsedScript.characters.length,
      segmentCount: parsedScript.turnCount,
      languages: parsedScript.detectedLanguages,
      globalSpeed,
      globalPitch,
      pauseBetweenMs,
      acousticPreset,
      scriptPreview: scriptText.replace(/\s+/g, " ").trim().slice(0, 140),
      scriptText,
      studioSettings: {
        voiceMode,
        maleVoice,
        femaleVoice,
        singleVoice,
        selectedEmotionIdx,
        detectTitle,
        titleGender,
        titlePauseSec,
        defaultNarratorGender,
        characterVoiceMap,
        characterGenderMap,
      },
      charactersSummary: parsedScript.characters.map((c) => `${c.name} (${c.voiceName})`),
      waveformPeaks,
      byteSize: masterWavBlob.size,
      cues: baseCues,
    };

    const res = await saveHistoryRecord(newMeta, masterWavBlob);
    if (res.ok) {
      setHistoryRecords((prev) => [newMeta, ...prev]);
      setSavedJustNow(true);
      setTimeout(() => setSavedJustNow(false), 2200);
    } else if (res.error) {
      setErrorMessage(res.error);
    }
  };

  // Download Master (MP3 320 / MP3 192 / WAV Lossless) with truthful fallback extension!
  const handleDownloadMaster = async () => {
    if (!masterWavBuffer || !masterWavBlob) return;
    setIsExporting(true);
    setErrorMessage(null);

    try {
      if (exportQuality === "wav_lossless") {
        triggerBlobDownload(masterWavBlob, fileName, "wav");
        return;
      }

      const kbps = exportQuality === "mp3_192" ? 192 : 320;
      const result = await convertWavBufferToExportAsync(masterWavBuffer, "mp3", kbps);
      triggerBlobDownload(result.blob, fileName, result.actualFormat);
      if (result.didFallback) {
        setStatusBanner(
          "Bộ mã hóa MP3 không khả dụng trên trình duyệt nên tệp đã được xuất đúng chuẩn WAV (.wav)."
        );
      }
    } catch (err: any) {
      setErrorMessage(extractReadableError(err, "Lỗi khi xuất tệp âm thanh."));
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadSrt = () => {
    if (baseCues.length === 0) return;
    const srt = generateSrtContent(baseCues, baseDurationSec, masterDurationSec, true);
    const blob = new Blob([srt], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, fileName, "srt");
  };

  const handleDownloadLrc = () => {
    if (baseCues.length === 0) return;
    const lrc = generateLrcContent(
      baseCues,
      baseDurationSec,
      masterDurationSec,
      parsedScript.detectedTitle || fileName
    );
    const blob = new Blob([lrc], { type: "text/plain;charset=utf-8" });
    triggerBlobDownload(blob, fileName, "lrc");
  };

  const handleRenameHistory = async (id: string, newName: string) => {
    await renameHistoryRecord(id, newName);
    setHistoryRecords((prev) =>
      prev.map((r) => (r.id === id ? { ...r, fileName: newName } : r))
    );
  };

  const handleUpdateHistoryScript = async (id: string, newScriptText: string) => {
    const updated = await updateHistoryScriptRecord(id, newScriptText);
    if (updated) {
      setHistoryRecords((prev) =>
        prev.map((r) =>
          r.id === id
            ? { ...r, scriptText: updated.scriptText, scriptPreview: updated.scriptPreview }
            : r
        )
      );
    }
  };

  const handleUpdateBaseCues = (nextBaseCues: SubtitleCue[]) => {
    setBaseCues(nextBaseCues);
    if (baseDurationSec <= 0) {
      const fallbackDur =
        masterDurationSec > 0
          ? masterDurationSec
          : nextBaseCues[nextBaseCues.length - 1]?.endSec || 0;
      if (fallbackDur > 0) {
        setBaseDurationSec(fallbackDur);
      }
    }
  };

  const handleUpdateHistoryCues = async (id: string, nextCues: SubtitleCue[]) => {
    const ok = await updateHistoryCuesRecord(id, nextCues);
    if (ok) {
      setHistoryRecords((prev) =>
        prev.map((r) => (r.id === id ? { ...r, cues: nextCues } : r))
      );
    }
  };

  const handleLoadHistoryScriptToEditor = (
    record: HistoryRecordMeta,
    scriptOverride?: string
  ) => {
    const textToLoad =
      typeof scriptOverride === "string" && scriptOverride.trim().length > 0
        ? scriptOverride
        : record.scriptText || record.scriptPreview || "";
    setScriptText(textToLoad);
    setFileName(record.fileName);

    if (record.studioSettings) {
      const s = record.studioSettings;
      setVoiceMode(s.voiceMode);
      setMaleVoice(s.maleVoice);
      setFemaleVoice(s.femaleVoice);
      setSingleVoice(s.singleVoice);
      setSelectedEmotionIdx(s.selectedEmotionIdx);
      setDetectTitle(s.detectTitle);
      setTitleGender(s.titleGender);
      setTitlePauseSec(s.titlePauseSec);
      setDefaultNarratorGender(s.defaultNarratorGender);
      setCharacterVoiceMap(s.characterVoiceMap || {});
      setCharacterGenderMap(s.characterGenderMap || {});
    } else {
      setCharacterVoiceMap({});
      setCharacterGenderMap({});
    }

    setErrorMessage(null);
    setStatusBanner(`Đã nạp kịch bản "${record.fileName}" từ Lịch Sử vào trình soạn thảo.`);
    setActiveTab("script");
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
  };

  const handleDeleteHistory = async (id: string) => {
    await deleteHistoryRecord(id);
    setHistoryRecords((prev) => prev.filter((r) => r.id !== id));
  };

  const handleUploadCustomBgm = async (file: File) => {
    setErrorMessage(null);
    try {
      const decoded = await decodeUploadedAudioToMonoFloat(file, 24000);
      setCustomBgmSamples(decoded.samples);
      setCustomBgmName(file.name);
      setBgmId("custom");
      setStatusBanner(`Đã nạp nhạc nền "${file.name}" (${decoded.durationSec.toFixed(1)}s · 0 Token).`);
    } catch {
      setErrorMessage("Không thể đọc file nhạc nền. Hãy chọn định dạng WAV, MP3, M4A hoặc OGG hợp lệ.");
    }
  };

  const handleApplyProfileToStudio = (profile: CustomVoiceProfile) => {
    if (profile.gender === "female") {
      setFemaleVoice(profile.baseVoice);
    } else {
      setMaleVoice(profile.baseVoice);
    }
    if (voiceMode === "single") {
      setSingleVoice(profile.baseVoice);
    }
    const clampedPitch = Math.max(-6, Math.min(6, Math.round(profile.pitchShiftSemitones)));
    const clampedSpeed = Math.max(0.5, Math.min(2.0, Math.round(profile.speedFactor * 20) / 20));
    setGlobalPitch(clampedPitch);
    setGlobalSpeed(clampedSpeed);
    setStatusBanner(
      `Đã áp dụng cấu hình giọng "${profile.name}" (nền ${profile.baseVoice}, cao độ ${
        clampedPitch >= 0 ? `+${clampedPitch}` : clampedPitch
      } st) vào Phòng Thu.`
    );
  };

  // #12 Pro Keyboard Shortcuts: Ctrl/Cmd+Enter (Generate), Space (Play/Pause), Left/Right (Seek 3s / Shift+5s)
  const latestShortcutsRef = useRef({
    canGenerate: false,
    onGenerate: handleGenerateVoice,
  });
  latestShortcutsRef.current = {
    canGenerate: !isGenerating && parsedScript.turnCount > 0,
    onGenerate: handleGenerateVoice,
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault();
        if (latestShortcutsRef.current.canGenerate) {
          latestShortcutsRef.current.onGenerate();
        }
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName?.toUpperCase() || "";
      const isTyping =
        tag === "INPUT" ||
        tag === "TEXTAREA" ||
        tag === "SELECT" ||
        Boolean(active?.isContentEditable);
      if (isTyping) return;

      if (e.code === "Space" || e.key === " ") {
        if (masterDeckRef.current) {
          e.preventDefault();
          masterDeckRef.current.togglePlayPause();
        }
      } else if (e.key === "ArrowLeft") {
        if (masterDeckRef.current) {
          e.preventDefault();
          masterDeckRef.current.seekBy(e.shiftKey ? -5 : -3);
        }
      } else if (e.key === "ArrowRight") {
        if (masterDeckRef.current) {
          e.preventDefault();
          masterDeckRef.current.seekBy(e.shiftKey ? 5 : 3);
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const navItems: { id: StudioTab; label: string }[] = [
    { id: "script", label: "Kịch Bản" },
    { id: "cast", label: "Dàn Diễn Viên" },
    { id: "master", label: "Bàn Trộn Master" },
    { id: "history", label: `Lịch Sử & Ngủ (${historyRecords.length})` },
    { id: "voices", label: "Kho Giọng Ca" },
    { id: "studio_pro", label: "Phòng Thu Pro" },
  ];

  const studioProTabs: {
    id: StudioProSubTab;
    label: string;
    icon: React.FC<{ className?: string }>;
  }[] = [
    { id: "voice_clone", label: "Nhân Bản Giọng", icon: Mic },
    { id: "voice_blend", label: "Trộn Hai Giọng %", icon: Sliders },
    { id: "voice_mic_sts", label: "Đổi Giọng Micro", icon: AudioLines },
    { id: "multitrack", label: "Biên Tập Đa Tầng", icon: Layers },
    { id: "passive_loop", label: "Nghe Thụ Động 1h", icon: Repeat },
    { id: "dictation", label: "Luyện Nghe Chép", icon: Headphones },
    { id: "usage_budget", label: "Thống Kê API", icon: BarChart3 },
  ];

  return (
    <div
      style={{ isolation: "isolate" }}
      className="relative bg-[#071e30] text-[#f4fbff] flex flex-col min-h-screen overflow-x-hidden"
    >
      {/* TẦNG 0 (z-0): Luminous Sunlit Underwater Amphitheater Stage (or Nocturnal Ocean God-Rays for Cast Tab) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div
          ref={bgParallaxRef}
          className="w-full h-full will-change-transform transition-transform duration-300 ease-out"
          style={{ transform: "translate3d(0px, 0px, 0) scale(1.03)" }}
        >
          <img
            src={
              activeTab === "cast"
                ? SIREN_ASSETS.nocturnalCastBg
                : activeTab === "master"
                ? SIREN_ASSETS.masterConsoleBg
                : activeTab === "history"
                ? SIREN_ASSETS.archiveCrystalOceanBg
                : activeTab === "voices"
                ? SIREN_ASSETS.vaultCelestialMirrorBg
                : SIREN_ASSETS.amphitheaterBg
            }
            alt=""
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover object-center select-none transition-all duration-500 ${
              activeTab === "voices"
                ? "brightness-[1.18] contrast-[1.08] saturate-[1.16]"
                : activeTab === "cast" || activeTab === "master" || activeTab === "history"
                ? "brightness-[1.08] contrast-[1.06] saturate-[1.12]"
                : "brightness-[1.06] contrast-[1.03] saturate-[1.08]"
            }`}
          />
          {activeTab === "voices" && (
            <img
              src={SIREN_ASSETS.vaultStardustShimmer}
              alt=""
              referrerPolicy="no-referrer"
              style={{ mixBlendMode: "screen" }}
              className="pointer-events-none select-none absolute inset-0 w-full h-full object-cover object-top opacity-80"
            />
          )}
        </div>
        {/* Luminous turquoise skylight wash + volumetric god-rays from top-center */}
        <div
          className="absolute inset-0 transition-opacity duration-500"
          style={{
            background:
              activeTab === "cast"
                ? "radial-gradient(ellipse 58% 48% at 44% 0%, rgba(165, 243, 252, 0.34) 0%, rgba(56, 189, 248, 0.14) 44%, transparent 78%), linear-gradient(180deg, rgba(4, 24, 38, 0.08) 0%, rgba(4, 20, 34, 0.14) 62%, rgba(2, 12, 22, 0.42) 100%)"
                : activeTab === "master"
                ? "radial-gradient(ellipse 62% 48% at 50% 0%, rgba(103, 232, 249, 0.24) 0%, rgba(14, 116, 144, 0.12) 48%, transparent 78%), linear-gradient(180deg, rgba(3, 18, 30, 0.14) 0%, rgba(3, 16, 28, 0.22) 60%, rgba(2, 10, 18, 0.62) 100%)"
                : activeTab === "history"
                ? "radial-gradient(ellipse 68% 50% at 45% 20%, rgba(56, 189, 248, 0.16) 0%, rgba(14, 116, 144, 0.08) 50%, transparent 80%), linear-gradient(180deg, rgba(4, 22, 38, 0.14) 0%, rgba(3, 18, 32, 0.12) 60%, rgba(2, 12, 22, 0.38) 100%)"
                : activeTab === "voices"
                ? "radial-gradient(ellipse 72% 42% at 50% 0%, rgba(56, 212, 235, 0.28) 0%, rgba(14, 116, 144, 0.12) 46%, transparent 78%), linear-gradient(180deg, rgba(7, 50, 72, 0.16) 0%, rgba(5, 30, 48, 0.06) 52%, rgba(2, 12, 22, 0.24) 100%)"
                : "radial-gradient(ellipse 68% 44% at 50% 0%, rgba(165, 243, 252, 0.24) 0%, rgba(34, 211, 238, 0.08) 48%, transparent 78%), linear-gradient(180deg, rgba(6, 26, 44, 0.14) 0%, rgba(7, 30, 48, 0.12) 55%, rgba(4, 18, 32, 0.56) 100%)",
          }}
        />
        {/* Translucent dark vignette overlay: darker at outer edges, fading lighter toward center */}
        <div
          className="absolute inset-0"
          style={{
            background:
              activeTab === "history"
                ? "radial-gradient(ellipse 80% 74% at 50% 48%, rgba(2, 12, 22, 0.04) 0%, rgba(2, 10, 20, 0.22) 58%, rgba(1, 8, 16, 0.48) 100%)"
                : activeTab === "voices"
                ? "radial-gradient(ellipse 86% 80% at 50% 48%, rgba(2, 12, 22, 0) 0%, rgba(2, 10, 20, 0.12) 64%, rgba(1, 8, 16, 0.34) 100%)"
                : "radial-gradient(ellipse 75% 70% at 50% 48%, rgba(0, 0, 0, 0.16) 0%, rgba(0, 0, 0, 0.42) 52%, rgba(0, 0, 0, 0.74) 84%, rgba(0, 0, 0, 0.86) 100%)",
          }}
        />
      </div>

      {/* TẦNG 1 HEADER (60px): Siren Harp Crest Left | Frosted Sea-Glass Pill Nav Center | Counter & Quick CTA Right */}
      <header className="sticky top-0 z-40 shrink-0 border-b border-[rgba(165,243,252,0.22)] bg-[#082438]/58 backdrop-blur-xl shadow-[0_6px_28px_rgba(3,18,32,0.28)]">
        <div className="max-w-[1540px] mx-auto px-3 sm:px-6 h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Brand Crest Lockup */}
          <button
            type="button"
            onClick={() => setActiveTab("script")}
            className="flex items-center gap-2.5 text-left shrink-0 whitespace-nowrap cursor-pointer group"
          >
            <SirenCrestLogo className="w-9 h-9 sm:w-10 sm:h-10 shrink-0 transition-transform group-hover:scale-105 drop-shadow-[0_0_14px_rgba(125,211,252,0.45)]" />
            <div className="leading-none">
              <div className="flex items-center gap-1.5">
                <span className="font-display text-lg sm:text-xl xl:text-[22px] font-semibold tracking-[0.08em] text-[#f4fbff] uppercase">
                  VOXSTAGE
                </span>
                <span className="text-[#a5f3fc] text-xs">•</span>
                <span className="hidden sm:inline font-display text-base xl:text-lg font-medium tracking-[0.08em] text-[#cffafe] uppercase">
                  TIDAL HARP
                </span>
              </div>
              <span className="hidden xl:block font-mono text-[9.5px] tracking-[0.2em] text-[#a5f3fc]/80 uppercase mt-0.5">
                PHÒNG THU LỒNG TIẾNG ĐA VAI · ĐẠI DƯƠNG ÁNH SÁNG
              </span>
            </div>
          </button>

          {/* Center Frosted Sea-Glass Pill Navigation */}
          <nav
            className="hidden lg:flex items-center gap-1 px-1.5 py-1 rounded-full bg-[#0b314b]/65 border border-[rgba(165,243,252,0.28)] shadow-[inset_0_1px_0_rgba(255,255,255,0.2)] min-w-0 overflow-x-auto"
            aria-label="Điều hướng phòng thu"
          >
            {navItems.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative px-3 xl:px-3.5 py-1.5 rounded-full text-xs xl:text-[12.5px] font-medium tracking-wide whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    active
                      ? "bg-gradient-to-r from-[#22d3ee]/28 via-[#a5f3fc]/24 to-[#c4b5fd]/24 text-[#ffffff] border border-[rgba(186,230,253,0.55)] shadow-[0_0_16px_rgba(56,189,248,0.28)]"
                      : "text-[#bfe3f6] hover:text-[#ffffff] hover:bg-[#104263]/55 border border-transparent"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Right: Live Character Counter + Compact Header Generate CTA */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden xl:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#0b314b]/70 border border-[rgba(165,243,252,0.28)] font-mono text-[11px] text-[#cffafe] tabular-nums whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-[#5eead4] shadow-[0_0_8px_#5eead4]" />
              {parsedScript.charCount.toLocaleString("vi-VN")} ký tự
            </span>

            <button
              type="button"
              disabled={isGenerating || parsedScript.turnCount === 0}
              onClick={handleGenerateVoice}
              className="siren-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs tracking-wide whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[#052336]" />
                  <span>Đang tạo...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-3.5 h-3.5 text-[#052336]" />
                  <span>Tạo Giọng Đọc</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Tablet & Mobile Scrollable Frosted Nav Bar */}
        <div className="flex lg:hidden items-center gap-1.5 overflow-x-auto px-4 pb-2">
          {navItems.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                  active
                    ? "bg-gradient-to-r from-[#22d3ee]/30 to-[#c4b5fd]/25 text-[#ffffff] border border-[rgba(186,230,253,0.55)]"
                    : "text-[#bfe3f6] bg-[#0b314b]/65 border border-[rgba(165,243,252,0.18)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* MAIN STUDIO WORKSPACE (z-10 Radial Tidal Harp Stage + z-20 Bioluminescent Dual-Ribbon Deck) */}
      <main className="relative z-10 flex-1 max-w-[1540px] w-full mx-auto px-3 sm:px-6 pt-3 pb-4 flex flex-col gap-5">
        {activeTab === "script" && (
          <TidalHarpWorkspace
            characters={parsedScript.characters}
            voiceMode={voiceMode}
            onChangeVoiceMode={setVoiceMode}
            maleVoice={maleVoice}
            onChangeMaleVoice={setMaleVoice}
            femaleVoice={femaleVoice}
            onChangeFemaleVoice={setFemaleVoice}
            singleVoice={singleVoice}
            onChangeSingleVoice={setSingleVoice}
            selectedEmotionIdx={selectedEmotionIdx}
            onChangeEmotionIdx={setSelectedEmotionIdx}
            detectTitle={detectTitle}
            onChangeDetectTitle={setDetectTitle}
            titleGender={titleGender}
            onChangeTitleGender={setTitleGender}
            titlePauseSec={titlePauseSec}
            onChangeTitlePauseSec={setTitlePauseSec}
            defaultNarratorGender={defaultNarratorGender}
            onChangeDefaultNarratorGender={setDefaultNarratorGender}
            onAssignCharacterVoice={handleAssignCharacterVoice}
            onToggleCharacterGender={handleToggleCharacterGender}
            onAddRoleTemplate={handleAddRoleTemplate}
            estimatedApiCalls={parsedScript.estimatedApiCalls}
            globalSpeed={globalSpeed}
            onChangeGlobalSpeed={setGlobalSpeed}
            globalPitch={globalPitch}
            onChangeGlobalPitch={setGlobalPitch}
            pauseBetweenMs={pauseBetweenMs}
            onChangePauseBetweenMs={setPauseBetweenMs}
            shadowingMute={shadowingMute}
            onChangeShadowingMute={setShadowingMute}
            acousticPreset={acousticPreset}
            onChangeAcousticPreset={handleChangeAcousticPreset}
            bgmId={bgmId}
            onChangeBgmId={setBgmId}
            bgmVolume={bgmVolume}
            onChangeBgmVolume={setBgmVolume}
            autoDucking={autoDucking}
            onChangeAutoDucking={setAutoDucking}
            customBgmName={customBgmName}
            onUploadCustomBgm={handleUploadCustomBgm}
            isGenerating={isGenerating}
          >
            <ScriptOrchestratorPanel
              scriptText={scriptText}
              onChangeScriptText={setScriptText}
              parsed={parsedScript}
              titlePauseSec={titlePauseSec}
              selectedEmotionIdx={selectedEmotionIdx}
              onChangeEmotionIdx={setSelectedEmotionIdx}
              voiceMode={voiceMode}
              onChangeVoiceMode={setVoiceMode}
              autoNativeForeignPronunciation={autoNativeForeignPronunciation}
              onChangeAutoNativeForeignPronunciation={setAutoNativeForeignPronunciation}
              shadowingMute={shadowingMute}
              isGenerating={isGenerating}
              generationProgressText={generationProgressText}
              errorMessage={errorMessage}
              statusBanner={statusBanner}
              onGenerate={handleGenerateVoice}
              onSelectSampleScript={(content, suggestedName) => {
                setScriptText(content);
                setFileName(suggestedName);
                setCharacterVoiceMap({});
                setCharacterGenderMap({});
              }}
              onInsertQuickTag={handleInsertQuickTag}
              textareaRef={textareaRef}
              hasMasterAudio={Boolean(masterAudioUrl)}
              masterDurationSec={masterDurationSec}
              baseDurationSec={baseDurationSec}
              playbackTimeSec={playbackTimeSec}
              cues={baseCues}
              onSeekAudio={(timeSec) => {
                masterDeckRef.current?.seekTo(timeSec, true);
              }}
            />
          </TidalHarpWorkspace>
        )}

        {activeTab === "cast" && (
          <OrbitalCastConstellation
            characters={parsedScript.characters}
            tracks={parsedScript.tracks}
            estimatedTotalSec={parsedScript.estimatedTotalSec}
            voiceMode={voiceMode}
            onChangeVoiceMode={setVoiceMode}
            maleVoice={maleVoice}
            onChangeMaleVoice={setMaleVoice}
            femaleVoice={femaleVoice}
            onChangeFemaleVoice={setFemaleVoice}
            singleVoice={singleVoice}
            onChangeSingleVoice={setSingleVoice}
            onAssignCharacterVoice={handleAssignCharacterVoice}
            onToggleCharacterGender={handleToggleCharacterGender}
            onAddRoleTemplate={handleAddRoleTemplate}
            selectedEmotionIdx={selectedEmotionIdx}
            onChangeEmotionIdx={setSelectedEmotionIdx}
            globalSpeed={globalSpeed}
            onChangeGlobalSpeed={setGlobalSpeed}
            globalPitch={globalPitch}
            onChangeGlobalPitch={setGlobalPitch}
            pauseBetweenMs={pauseBetweenMs}
            acousticPreset={acousticPreset}
            estimatedApiCalls={parsedScript.estimatedApiCalls}
            masterAudioUrl={masterAudioUrl}
            masterDurationSec={masterDurationSec}
            baseDurationSec={baseDurationSec}
            cues={baseCues}
            isGenerating={isGenerating}
            onGenerateVoice={handleGenerateVoice}
            onBackToScript={() => setActiveTab("script")}
          />
        )}

        {activeTab === "master" && (
          <MasterAcousticSubtitleTab
            acousticPreset={acousticPreset}
            onChangeAcousticPreset={handleChangeAcousticPreset}
            fineTune={acousticFineTune}
            onChangeFineTune={setAcousticFineTune}
            onResetFineTune={() =>
              setAcousticFineTune({ ...ACOUSTIC_PRESET_DEFAULTS[acousticPreset] })
            }
            cues={baseCues}
            baseDurationSec={baseDurationSec}
            masterDurationSec={masterDurationSec}
            playbackTimeSec={playbackTimeSec}
            waveformPeaks={waveformPeaks}
            hasMasterAudio={Boolean(masterAudioUrl)}
            isPlaying={isMasterPlaying}
            isProcessingDsp={isProcessingDsp}
            onTogglePlay={() => masterDeckRef.current?.togglePlayPause()}
            onDownloadSrt={handleDownloadSrt}
            onDownloadLrc={handleDownloadLrc}
            onSeekAudio={(timeSec) => {
              masterDeckRef.current?.seekTo(timeSec, true);
            }}
            onUpdateBaseCues={handleUpdateBaseCues}
          />
        )}

        {activeTab === "history" && (
          <ConversionHistoryPanel
            records={historyRecords}
            onRename={handleRenameHistory}
            onUpdateScript={handleUpdateHistoryScript}
            onLoadScriptToEditor={handleLoadHistoryScriptToEditor}
            onDelete={handleDeleteHistory}
          />
        )}

        {activeTab === "voices" && (
          <VoiceVaultTab
            maleVoice={maleVoice}
            femaleVoice={femaleVoice}
            characters={parsedScript.characters}
            onAssignCharacterVoice={(charKey, voice) => {
              handleAssignCharacterVoice(charKey, voice);
              const char = parsedScript.characters.find((c) => c.key === charKey);
              setStatusBanner(
                char
                  ? `Đã gán giọng ${voice} cho vai ${char.name}.`
                  : `Đã gán giọng ${voice} cho nhân vật.`
              );
            }}
            onAssignDefaultMale={(v) => {
              setMaleVoice(v);
              setStatusBanner(`Đã đặt ${v} làm giọng Nam mặc định.`);
            }}
            onAssignDefaultFemale={(v) => {
              setFemaleVoice(v);
              setStatusBanner(`Đã đặt ${v} làm giọng Nữ mặc định.`);
            }}
            onOpenCastTab={() => setActiveTab("cast")}
          />
        )}

        {/* DEDICATED STUDIO PRO WORKSPACE */}
        {activeTab === "studio_pro" && (
          <div className="space-y-4">
            <div className="siren-glass flex flex-wrap items-center gap-1.5 p-1.5 overflow-x-auto">
              {studioProTabs.map((sub) => {
                const Icon = sub.icon;
                const active = studioProSubTab === sub.id;
                return (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setStudioProSubTab(sub.id)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                      active
                        ? "bg-gradient-to-r from-[#22d3ee]/28 to-[#c4b5fd]/22 border border-[rgba(186,230,253,0.55)] text-white shadow-[0_0_14px_rgba(103,232,249,0.22)]"
                        : "text-[#bfe3f2] hover:text-white hover:bg-[#12486d]/70 border border-transparent"
                    }`}
                  >
                    <Icon className={`w-3.5 h-3.5 ${active ? "text-[#a5f3fc]" : "text-[#67e8f9]/85"}`} />
                    {sub.label}
                  </button>
                );
              })}
            </div>

            {(studioProSubTab === "voice_clone" ||
              studioProSubTab === "voice_blend" ||
              studioProSubTab === "voice_mic_sts") && (
              <AdvancedVoiceStudioTab
                initialSection={
                  studioProSubTab === "voice_blend"
                    ? "blend"
                    : studioProSubTab === "voice_mic_sts"
                    ? "mic_sts"
                    : "clone"
                }
                onApplyProfileToStudio={handleApplyProfileToStudio}
              />
            )}

            {(studioProSubTab === "multitrack" || studioProSubTab === "passive_loop") && (
              <MultiTrackTimelineTab
                initialSection={
                  studioProSubTab === "passive_loop" ? "passive_loop" : "multitrack"
                }
                rawChunks={rawChunks}
                masterWavBuffer={masterWavBuffer}
                masterDurationSec={masterDurationSec}
                fileName={fileName}
                historyRecords={historyRecords}
              />
            )}

            {studioProSubTab === "dictation" && (
              <DictationTrainerTab
                masterAudioUrl={masterAudioUrl}
                masterDurationSec={masterDurationSec}
                baseCues={baseCues}
                baseDurationSec={baseDurationSec}
                historyRecords={historyRecords}
                onSyncMasterCues={handleUpdateBaseCues}
                onUpdateHistoryCues={handleUpdateHistoryCues}
              />
            )}

            {studioProSubTab === "usage_budget" && <UsageBudgetTab />}
          </div>
        )}

        {/* TẦNG 2 (z-20): Bioluminescent Dual-Ribbon Waveform & Master Deck */}
        {(activeTab === "script" || activeTab === "master") && (
          <div className="relative z-20 shrink-0 mt-4">
            <MasterExportDeck
              ref={masterDeckRef}
              hasAudio={Boolean(masterAudioUrl)}
              masterAudioUrl={masterAudioUrl}
              masterDurationSec={masterDurationSec}
              waveformPeaks={waveformPeaks}
              isProcessingDsp={isProcessingDsp}
              fileName={fileName}
              onChangeFileName={setFileName}
              exportQuality={exportQuality}
              onChangeExportQuality={setExportQuality}
              globalSpeed={globalSpeed}
              onChangeGlobalSpeed={setGlobalSpeed}
              globalPitch={globalPitch}
              onChangeGlobalPitch={setGlobalPitch}
              pauseBetweenMs={pauseBetweenMs}
              onChangePauseBetweenMs={setPauseBetweenMs}
              shadowingMute={shadowingMute}
              onChangeShadowingMute={setShadowingMute}
              acousticPreset={acousticPreset}
              onChangeAcousticPreset={handleChangeAcousticPreset}
              bgmId={bgmId}
              onChangeBgmId={setBgmId}
              bgmVolume={bgmVolume}
              onChangeBgmVolume={setBgmVolume}
              autoDucking={autoDucking}
              onChangeAutoDucking={setAutoDucking}
              customBgmName={customBgmName}
              onUploadCustomBgm={handleUploadCustomBgm}
              isExporting={isExporting}
              savedJustNow={savedJustNow}
              onSaveToHistory={handleSaveMasterToHistory}
              onDownloadMaster={handleDownloadMaster}
              onDownloadSrt={handleDownloadSrt}
              hasSubtitles={baseCues.length > 0}
              cues={baseCues}
              baseDurationSec={baseDurationSec}
              voiceMode={voiceMode}
              onPlaybackTimeUpdate={setPlaybackTimeSec}
              onPlayingChange={setIsMasterPlaying}
            />
          </div>
        )}
      </main>

      {/* TẦNG 3 (z-30): Subtle Bioluminescent Shimmer Overlay (pointer-events-none, screen blend) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-30 overflow-hidden select-none"
      >
        <img
          src={SIREN_ASSETS.overlayDust}
          alt=""
          referrerPolicy="no-referrer"
          className="siren-dust-drift w-full h-full object-cover opacity-[0.16]"
          style={{ mixBlendMode: "screen" }}
        />
      </div>
    </div>
  );
}
