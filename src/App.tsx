import React, { useEffect, useRef, useState } from "react";
import {
  Wand2,
  Loader2,
  Volume2,
  FileText,
  Eraser,
  AlertCircle,
  CheckCircle2,
} from "lucide-react";
import {
  AnalyzedScriptResult,
  AudioExportFormat,
  EMOTION_PRESETS,
  HistoryAudioRecord,
  LANGUAGE_META,
  LanguageCode,
  ScriptCharacter,
  ScriptSegment,
} from "./types/studio";
import { SAMPLE_SCRIPTS } from "./data/sampleScripts";
import {
  buildSegmentAudioWithDSP,
  convertWavBase64ToExportBlob,
  decodeWavBase64ToPcm,
  mergeSegmentsToMasterAudio,
  sanitizeAudioFileName,
  triggerBlobDownload,
} from "./utils/audioEngine";
import {
  deleteHistoryRecord,
  loadAllHistoryRecords,
  renameHistoryRecord,
  saveHistoryRecord,
} from "./utils/historyStorage";
import { parseScriptLocally } from "./utils/scriptFallbackParser";
import { RoleVoiceMatrix } from "./components/RoleVoiceMatrix";
import { AdvancedDubbingTimeline } from "./components/AdvancedDubbingTimeline";
import { MasterExportDeck } from "./components/MasterExportDeck";
import { ConversionHistoryPanel } from "./components/ConversionHistoryPanel";

export default function App() {
  // 1. Raw Script Input State
  const [rawText, setRawText] = useState<string>(SAMPLE_SCRIPTS[0].content);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [isSynthesizingAll, setIsSynthesizingAll] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 2. Analyzed Characters & Dialogue Segments
  const [scriptSummary, setScriptSummary] = useState<string>("");
  const [detectedLanguages, setDetectedLanguages] = useState<LanguageCode[]>(["vi"]);
  const [characters, setCharacters] = useState<ScriptCharacter[]>([]);
  const [segments, setSegments] = useState<ScriptSegment[]>([]);

  // 3. Export & Global DSP Settings
  const [customFileName, setCustomFileName] = useState<string>(SAMPLE_SCRIPTS[0].suggestedFileName);
  const [exportFormat, setExportFormat] = useState<AudioExportFormat>("mp3");
  const [mp3Kbps, setMp3Kbps] = useState<number>(320);
  const [globalSpeed, setGlobalSpeed] = useState<number>(1.0);
  const [globalPitch, setGlobalPitch] = useState<number>(0);
  const [pauseBetweenMs, setPauseBetweenMs] = useState<number>(350);

  // 4. Master Audio Player State
  const [masterWavBase64, setMasterWavBase64] = useState<string | null>(null);
  const [masterDurationSec, setMasterDurationSec] = useState<number>(0);
  const [masterWaveformPeaks, setMasterWaveformPeaks] = useState<number[]>([]);
  const [isPlayingMaster, setIsPlayingMaster] = useState<boolean>(false);
  const [masterCurrentTime, setMasterCurrentTime] = useState<number>(0);

  // 5. Individual Preview & History Playback State
  const [previewingCharId, setPreviewingCharId] = useState<string | null>(null);
  const [playingSegmentId, setPlayingSegmentId] = useState<string | null>(null);
  const [historyRecords, setHistoryRecords] = useState<HistoryAudioRecord[]>([]);
  const [playingHistoryId, setPlayingHistoryId] = useState<string | null>(null);

  const masterAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const masterBlobUrlRef = useRef<string | null>(null);

  // Load conversion history from IndexedDB on mount
  useEffect(() => {
    loadAllHistoryRecords().then((records) => {
      setHistoryRecords(records);
    });
  }, []);

  // Re-merge master audio whenever synthesized segments or global speed/pitch/pause change
  useEffect(() => {
    const readySegments = segments.filter((s) => Boolean(s.audioBase64));
    if (readySegments.length === 0) {
      setMasterWavBase64(null);
      setMasterDurationSec(0);
      setMasterWaveformPeaks([]);
      return;
    }

    const merged = mergeSegmentsToMasterAudio(
      readySegments.map((s) => ({
        audioBase64: s.audioBase64!,
        speed: s.speed,
        pitch: s.pitch || 0,
      })),
      globalSpeed,
      globalPitch,
      pauseBetweenMs
    );

    setMasterWavBase64(merged.wavBase64);
    setMasterDurationSec(merged.durationSec);
    setMasterWaveformPeaks(merged.waveformPeaks);

    if (masterBlobUrlRef.current) {
      URL.revokeObjectURL(masterBlobUrlRef.current);
    }
    const newUrl = URL.createObjectURL(merged.wavBlob);
    masterBlobUrlRef.current = newUrl;

    if (masterAudioRef.current) {
      masterAudioRef.current.pause();
      masterAudioRef.current.src = newUrl;
      setIsPlayingMaster(false);
      setMasterCurrentTime(0);
    }
  }, [segments, globalSpeed, globalPitch, pauseBetweenMs]);

  const stopAllAudio = () => {
    if (masterAudioRef.current) {
      masterAudioRef.current.pause();
      setIsPlayingMaster(false);
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPlayingSegmentId(null);
    setPlayingHistoryId(null);
  };

  const safePostJson = async <T = any>(url: string, payload: unknown): Promise<T> => {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });

    const rawBody = await response.text();
    let parsed: any = null;
    try {
      parsed = rawBody ? JSON.parse(rawBody) : {};
    } catch {
      if (response.status === 404) {
        throw new Error(
          "Không tìm thấy đường dẫn API trên máy chủ (HTTP 404). Nếu bạn đang triển khai trên Vercel, hãy cập nhật bản mã mới nhất có thư mục /api và cấu hình GEMINI_API_KEY trong Environment Variables."
        );
      }
      throw new Error(
        response.ok
          ? "Phản hồi từ máy chủ không đúng định dạng JSON. Vui lòng thử lại."
          : `Máy chủ đang bận hoặc kết nối bị gián đoạn (HTTP ${response.status}). Vui lòng bấm thử lại.`
      );
    }

    if (!response.ok) {
      throw new Error(parsed?.error || `Yêu cầu thất bại (HTTP ${response.status}). Vui lòng thử lại.`);
    }

    return parsed as T;
  };

  // Analyze Script via /api/analyze-script (with automatic local fallback)
  const handleAnalyzeScript = async (autoSynthesizeAfter = false) => {
    if (!rawText.trim()) {
      setErrorMessage("Vui lòng dán hoặc nhập văn bản cần chuyển thành giọng nói.");
      return;
    }

    stopAllAudio();
    setIsAnalyzing(true);
    setErrorMessage(null);
    setStatusMessage("AI đang phân tích kịch bản, nhận diện các vai Nam/Nữ, cảm xúc và ngôn ngữ...");

    try {
      let result: AnalyzedScriptResult;
      try {
        result = await safePostJson<AnalyzedScriptResult>("/api/analyze-script", {
          text: rawText,
        });
      } catch (_apiErr) {
        // Fallback immediately to local multi-speaker script analyzer so role separation always succeeds
        result = parseScriptLocally(rawText);
      }
      const charMap = new Map<string, ScriptCharacter>();
      result.characters.forEach((c) => charMap.set(c.id, c));

      const hydratedSegments: ScriptSegment[] = result.segments.map((seg) => {
        const matchedChar = charMap.get(seg.characterId) || result.characters[0];
        return {
          ...seg,
          speed: matchedChar ? matchedChar.defaultSpeed : 1.0,
          pitch: matchedChar ? matchedChar.defaultPitch : 0,
          status: "idle",
        };
      });

      setCharacters(result.characters);
      setSegments(hydratedSegments);
      setScriptSummary(result.summary || "");
      setDetectedLanguages(
        (result.detectedLanguages?.filter((l) => ["vi", "en", "zh"].includes(l)) as LanguageCode[]) || ["vi"]
      );
      if (result.suggestedTitle) {
        setCustomFileName(result.suggestedTitle);
      }

      setStatusMessage(
        `Đã nhận diện ${result.characters.length} vai diễn và ${hydratedSegments.length} câu thoại. Bạn có thể tinh chỉnh tốc độ, cao độ, cảm xúc bên dưới hoặc bấm Lồng tiếng ngay.`
      );

      if (autoSynthesizeAfter && hydratedSegments.length > 0) {
        await synthesizeAllSegmentsInternal(hydratedSegments, result.characters, result.suggestedTitle || customFileName);
      }
    } catch (err: any) {
      setErrorMessage(err?.message || "Đã xảy ra lỗi khi phân tích văn bản.");
      setStatusMessage(null);
    } finally {
      setIsAnalyzing(false);
    }
  };

  // Synthesize a single segment
  const handleSynthesizeSingleSegment = async (segmentId: string, autoPlay = false) => {
    const targetSeg = segments.find((s) => s.id === segmentId);
    if (!targetSeg) return;

    const char = characters.find((c) => c.id === targetSeg.characterId) || characters[0];
    const voiceName = char ? char.voiceName : "Kore";
    const currentFp = `${voiceName}|${targetSeg.language}|${targetSeg.emotion}|${targetSeg.text.trim()}`;

    // If audio is already generated with the exact same voice, language, emotion, and text,
    // play immediately with real-time client-side speed & pitch DSP without burning API quota
    if (autoPlay && targetSeg.audioBase64 && targetSeg.synthFingerprint === currentFp) {
      playSegmentAudioWithCurrentDSP(targetSeg.audioBase64, targetSeg.speed, targetSeg.pitch || 0, segmentId);
      return;
    }

    stopAllAudio();
    setErrorMessage(null);

    setSegments((prev) =>
      prev.map((s) => (s.id === segmentId ? { ...s, status: "synthesizing", errorMessage: undefined } : s))
    );

    try {
      const data = await safePostJson<{ audioBase64: string }>("/api/synthesize-segment", {
        text: targetSeg.text,
        voiceName,
        stylePrompt: targetSeg.stylePrompt,
        emotion: targetSeg.emotion,
        language: targetSeg.language,
        speed: targetSeg.speed * globalSpeed,
        pitch: (targetSeg.pitch || 0) + globalPitch,
      });

      const decoded = decodeWavBase64ToPcm(data.audioBase64);

      setSegments((prev) =>
        prev.map((s) =>
          s.id === segmentId
            ? {
                ...s,
                audioBase64: data.audioBase64,
                synthFingerprint: currentFp,
                durationSec: decoded.durationSec,
                status: "ready",
              }
            : s
        )
      );

      if (autoPlay) {
        playSegmentAudioWithCurrentDSP(data.audioBase64, targetSeg.speed, targetSeg.pitch || 0, segmentId);
      }
    } catch (err: any) {
      setSegments((prev) =>
        prev.map((s) =>
          s.id === segmentId
            ? { ...s, status: "error", errorMessage: err?.message || "Lỗi kết nối" }
            : s
        )
      );
    }
  };

  const playSegmentAudioWithCurrentDSP = (
    base64Wav: string,
    segSpeed: number,
    segPitch: number,
    segId: string
  ) => {
    stopAllAudio();
    const { blob } = buildSegmentAudioWithDSP(
      base64Wav,
      segSpeed,
      segPitch,
      globalSpeed,
      globalPitch,
      "wav"
    );
    const url = URL.createObjectURL(blob);
    const audio = new Audio(url);
    previewAudioRef.current = audio;
    setPlayingSegmentId(segId);

    audio.onended = () => {
      setPlayingSegmentId(null);
      URL.revokeObjectURL(url);
    };
    audio.onerror = () => {
      setPlayingSegmentId(null);
      URL.revokeObjectURL(url);
    };
    audio.play().catch(() => setPlayingSegmentId(null));
  };

  // Preview a character's voice directly from the Role Matrix
  const handlePreviewCharacterVoice = async (char: ScriptCharacter) => {
    stopAllAudio();
    setPreviewingCharId(char.id);
    setErrorMessage(null);

    const firstCharSeg = segments.find((s) => s.characterId === char.id);
    const sampleText = firstCharSeg
      ? firstCharSeg.text
      : `Xin chào, tôi là ${char.name}. Đây là giọng lồng tiếng thử nghiệm của tôi.`;
    const sampleLang: LanguageCode = firstCharSeg ? firstCharSeg.language : "vi";
    const emotionPreset = EMOTION_PRESETS.find((p) => p.label === char.defaultEmotion);

    try {
      const data = await safePostJson<{ audioBase64: string }>("/api/synthesize-segment", {
        text: sampleText,
        voiceName: char.voiceName,
        stylePrompt: emotionPreset?.stylePrompt || char.personaDescription,
        emotion: char.defaultEmotion,
        language: sampleLang,
        speed: char.defaultSpeed,
        pitch: char.defaultPitch,
      });

      const { blob } = buildSegmentAudioWithDSP(
        data.audioBase64,
        char.defaultSpeed,
        char.defaultPitch,
        1.0,
        0,
        "wav"
      );
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (err: any) {
      setErrorMessage(err?.message || "Lỗi khi nghe thử giọng nhân vật.");
    } finally {
      setPreviewingCharId(null);
    }
  };

  // Synthesize all segments sequentially and auto-save to Conversion History
  const synthesizeAllSegmentsInternal = async (
    targetSegments: ScriptSegment[],
    targetChars: ScriptCharacter[],
    titleForHistory: string
  ) => {
    stopAllAudio();
    setIsSynthesizingAll(true);
    setErrorMessage(null);

    const updatedList: ScriptSegment[] = [...targetSegments];

    try {
      for (let i = 0; i < updatedList.length; i++) {
        const seg = updatedList[i];
        const char = targetChars.find((c) => c.id === seg.characterId) || targetChars[0];
        const voiceName = char ? char.voiceName : "Kore";
        const expectedFp = `${voiceName}|${seg.language}|${seg.emotion}|${seg.text.trim()}`;

        // Skip API call if this segment was already synthesized with the same voice/language/emotion/text
        if (seg.audioBase64 && seg.synthFingerprint === expectedFp) {
          updatedList[i] = { ...seg, status: "ready", errorMessage: undefined };
          continue;
        }

        setStatusMessage(
          `Đang tổng hợp giọng nói câu ${i + 1}/${updatedList.length} (${char?.name || seg.speakerName} · ${
            LANGUAGE_META[seg.language]?.codeLabel || "VI"
          })...`
        );

        setSegments((prev) =>
          prev.map((item) => (item.id === seg.id ? { ...item, status: "synthesizing" } : item))
        );

        const data = await safePostJson<{ audioBase64: string }>("/api/synthesize-segment", {
          text: seg.text,
          voiceName,
          stylePrompt: seg.stylePrompt,
          emotion: seg.emotion,
          language: seg.language,
          speed: seg.speed * globalSpeed,
          pitch: (seg.pitch || 0) + globalPitch,
        });

        const decoded = decodeWavBase64ToPcm(data.audioBase64);
        updatedList[i] = {
          ...seg,
          audioBase64: data.audioBase64,
          synthFingerprint: expectedFp,
          durationSec: decoded.durationSec,
          status: "ready",
          errorMessage: undefined,
        };

        setSegments([...updatedList]);
      }

      // Build Master track and save to Conversion History
      const readyItems = updatedList
        .filter((s) => Boolean(s.audioBase64))
        .map((s) => ({
          audioBase64: s.audioBase64!,
          speed: s.speed,
          pitch: s.pitch || 0,
        }));

      if (readyItems.length > 0) {
        const merged = mergeSegmentsToMasterAudio(readyItems, globalSpeed, globalPitch, pauseBetweenMs);
        const uniqueLangs = Array.from(new Set(updatedList.map((s) => s.language)));
        const newRecord: HistoryAudioRecord = {
          id: `take_${Date.now()}`,
          fileName: titleForHistory.trim() || "ban-thu-long-tieng-ai",
          createdAt: new Date().toISOString(),
          durationSec: merged.durationSec,
          characterCount: targetChars.length,
          segmentCount: updatedList.length,
          languages: uniqueLangs,
          globalSpeed,
          globalPitch,
          scriptPreview: updatedList.map((s) => `${s.speakerName}: ${s.text}`).join(" · ").slice(0, 180),
          charactersSummary: targetChars.map((c) => `${c.name} (${c.voiceName})`),
          wavBase64: merged.wavBase64,
          waveformPeaks: merged.waveformPeaks,
        };

        await saveHistoryRecord(newRecord);
        const refreshed = await loadAllHistoryRecords();
        setHistoryRecords(refreshed);
      }

      setStatusMessage("Hoàn tất lồng tiếng đa vai! Bạn có thể nghe bản thu tổng, đổi tên file và tải về định dạng MP3 hoặc WAV.");
    } catch (err: any) {
      setErrorMessage(err?.message || "Có lỗi xảy ra trong quá trình tổng hợp giọng nói.");
    } finally {
      setIsSynthesizingAll(false);
    }
  };

  // Character update handler
  const handleUpdateCharacter = (
    charId: string,
    patch: Partial<ScriptCharacter>,
    propagateToSegments: boolean
  ) => {
    setCharacters((prev) =>
      prev.map((c) => (c.id === charId ? { ...c, ...patch } : c))
    );

    if (propagateToSegments) {
      setSegments((prev) =>
        prev.map((seg) => {
          if (seg.characterId !== charId) return seg;
          const updatedEmotion = patch.defaultEmotion !== undefined ? patch.defaultEmotion : seg.emotion;
          const matchedPreset = EMOTION_PRESETS.find((p) => p.label === updatedEmotion);
          return {
            ...seg,
            speed: patch.defaultSpeed !== undefined ? patch.defaultSpeed : seg.speed,
            pitch: patch.defaultPitch !== undefined ? patch.defaultPitch : seg.pitch,
            emotion: updatedEmotion,
            stylePrompt: matchedPreset ? matchedPreset.stylePrompt : seg.stylePrompt,
          };
        })
      );
    }
  };

  // Segment update handler
  const handleUpdateSegment = (segmentId: string, patch: Partial<ScriptSegment>) => {
    setSegments((prev) =>
      prev.map((seg) => (seg.id === segmentId ? { ...seg, ...patch } : seg))
    );
  };

  // Add new dialogue line
  const handleAddSegment = () => {
    const defaultChar = characters[0] || {
      id: "char_1",
      name: "Người dẫn chuyện",
      gender: "male" as const,
      roleType: "narrator" as const,
      voiceName: "Charon" as const,
      personaDescription: "Giọng dẫn chuyện trầm ấm",
      defaultSpeed: 1.0,
      defaultPitch: 0,
      defaultEmotion: "Tự nhiên & Truyền cảm",
    };

    if (characters.length === 0) {
      setCharacters([defaultChar]);
    }

    const newSeg: ScriptSegment = {
      id: `seg_${Date.now()}`,
      characterId: defaultChar.id,
      speakerName: defaultChar.name,
      text: "Nhập nội dung câu thoại mới tại đây...",
      language: detectedLanguages[0] || "vi",
      emotion: defaultChar.defaultEmotion || "Tự nhiên & Truyền cảm",
      stylePrompt: "Natural, warm, expressive human delivery with clear studio articulation.",
      speed: defaultChar.defaultSpeed || 1.0,
      pitch: defaultChar.defaultPitch || 0,
      status: "idle",
    };

    setSegments((prev) => [...prev, newSeg]);
  };

  const handleRemoveSegment = (segmentId: string) => {
    setSegments((prev) => prev.filter((s) => s.id !== segmentId));
  };

  // Download single segment in chosen format (MP3 or WAV)
  const handleDownloadSingleSegment = (seg: ScriptSegment, idx: number) => {
    if (!seg.audioBase64) return;
    const { blob } = buildSegmentAudioWithDSP(
      seg.audioBase64,
      seg.speed,
      seg.pitch || 0,
      globalSpeed,
      globalPitch,
      exportFormat,
      mp3Kbps
    );
    const lineName = `${customFileName || "long-tieng"}-cau-${String(idx + 1).padStart(2, "0")}-${seg.speakerName}`;
    triggerBlobDownload(blob, lineName, exportFormat);
  };

  // Master player controls
  const handleTogglePlayMaster = () => {
    if (!masterAudioRef.current || !masterWavBase64) return;
    if (isPlayingMaster) {
      masterAudioRef.current.pause();
      setIsPlayingMaster(false);
    } else {
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      setPlayingSegmentId(null);
      setPlayingHistoryId(null);
      masterAudioRef.current.play().then(() => {
        setIsPlayingMaster(true);
      });
    }
  };

  const handleSeekMaster = (ratio: number) => {
    if (!masterAudioRef.current || !masterDurationSec) return;
    const targetTime = ratio * masterDurationSec;
    masterAudioRef.current.currentTime = targetTime;
    setMasterCurrentTime(targetTime);
  };

  const handleDownloadMaster = () => {
    if (!masterWavBase64) return;
    const exportBlob = convertWavBase64ToExportBlob(masterWavBase64, exportFormat, mp3Kbps);
    triggerBlobDownload(exportBlob, customFileName, exportFormat);
  };

  const handleSaveSnapshotToHistory = async () => {
    if (!masterWavBase64) return;
    const uniqueLangs = Array.from(new Set(segments.map((s) => s.language)));
    const newRecord: HistoryAudioRecord = {
      id: `take_${Date.now()}`,
      fileName: customFileName.trim() || "ban-thu-long-tieng-ai",
      createdAt: new Date().toISOString(),
      durationSec: masterDurationSec,
      characterCount: characters.length,
      segmentCount: segments.length,
      languages: uniqueLangs.length > 0 ? uniqueLangs : ["vi"],
      globalSpeed,
      globalPitch,
      scriptPreview: segments.map((s) => `${s.speakerName}: ${s.text}`).join(" · ").slice(0, 180),
      charactersSummary: characters.map((c) => `${c.name} (${c.voiceName})`),
      wavBase64: masterWavBase64,
      waveformPeaks: masterWaveformPeaks,
    };

    await saveHistoryRecord(newRecord);
    const refreshed = await loadAllHistoryRecords();
    setHistoryRecords(refreshed);
    setStatusMessage(`Đã lưu "${sanitizeAudioFileName(customFileName, exportFormat)}" vào danh sách lịch sử chuyển đổi.`);
  };

  // History playback & actions
  const handlePlayHistoryRecord = (record: HistoryAudioRecord) => {
    stopAllAudio();
    const wavBlob = convertWavBase64ToExportBlob(record.wavBase64, "wav");
    const url = URL.createObjectURL(wavBlob);
    const audio = new Audio(url);
    previewAudioRef.current = audio;
    setPlayingHistoryId(record.id);

    audio.onended = () => {
      setPlayingHistoryId(null);
      URL.revokeObjectURL(url);
    };
    audio.onerror = () => {
      setPlayingHistoryId(null);
      URL.revokeObjectURL(url);
    };
    audio.play().catch(() => setPlayingHistoryId(null));
  };

  const handleRenameHistoryRecord = async (id: string, newName: string) => {
    await renameHistoryRecord(id, newName);
    const refreshed = await loadAllHistoryRecords();
    setHistoryRecords(refreshed);
  };

  const handleDeleteHistoryRecord = async (id: string) => {
    if (playingHistoryId === id) {
      stopAllAudio();
    }
    await deleteHistoryRecord(id);
    const refreshed = await loadAllHistoryRecords();
    setHistoryRecords(refreshed);
  };

  const handleDownloadHistoryRecord = (
    record: HistoryAudioRecord,
    format: AudioExportFormat,
    kbps: number
  ) => {
    const blob = convertWavBase64ToExportBlob(record.wavBase64, format, kbps);
    triggerBlobDownload(blob, record.fileName, format);
  };

  // Compute segment counts per character
  const segmentCountsByChar: Record<string, number> = {};
  segments.forEach((s) => {
    segmentCountsByChar[s.characterId] = (segmentCountsByChar[s.characterId] || 0) + 1;
  });

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
      {/* Hidden audio element for Master track playback */}
      <audio
        ref={masterAudioRef}
        onTimeUpdate={() => {
          if (masterAudioRef.current) {
            setMasterCurrentTime(masterAudioRef.current.currentTime);
          }
        }}
        onEnded={() => {
          setIsPlayingMaster(false);
          setMasterCurrentTime(0);
        }}
      />

      {/* Top Bar Contract: 1 row, 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-xs border-b border-slate-200 px-6 py-3.5">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8">
          {/* Zone 1: Single wordmark */}
          <a
            href="#section-script"
            className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            VoxStage AI
          </a>

          {/* Zone 2: 4 concise single-line navigation links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#section-script"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Kịch bản
            </a>
            <a
              href="#section-roles"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Phân vai
            </a>
            <a
              href="#section-timeline"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Chỉnh sửa thoại
            </a>
            <a
              href="#section-history"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Lịch sử ({historyRecords.length})
            </a>
          </nav>

          {/* Zone 3: 1 Primary Action Button */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => handleAnalyzeScript(true)}
              disabled={isAnalyzing || isSynthesizingAll}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {isAnalyzing || isSynthesizingAll ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang xử lý AI...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Phân tích & Lồng tiếng ngay</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Studio Header Summary */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-display text-balance">
              Phòng Thu Chuyển Văn Bản Thành Giọng Nói Đa Vai
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">
              Dán kịch bản hoặc truyện hội thoại bất kỳ: AI tự động nhận diện vai Nam / Nữ và người dẫn chuyện, phân tích cảm xúc, hỗ trợ phát âm chuẩn 3 ngôn ngữ Tiếng Việt · Tiếng Anh · Tiếng Trung, tùy chỉnh tốc độ và cao độ từng giọng trước khi xuất file MP3 hoặc WAV.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums shrink-0">
            <span>Tiếng Việt</span>
            <span aria-hidden="true">·</span>
            <span>English</span>
            <span aria-hidden="true">·</span>
            <span>中文 (普通话)</span>
            <span aria-hidden="true">·</span>
            <span>Tốc độ 0.5x–2.0x</span>
            <span aria-hidden="true">·</span>
            <span>Cao độ -6 đến +6 st</span>
          </div>
        </div>

        {/* Status / Error Banner */}
        {(statusMessage || errorMessage) && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs flex items-center justify-between gap-3 ${
              errorMessage
                ? "bg-red-50 border-red-200 text-red-800"
                : "bg-indigo-50/70 border-indigo-200 text-indigo-950"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {errorMessage ? (
                <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-indigo-600 shrink-0" />
              )}
              <span className="font-medium">{errorMessage || statusMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => {
                setErrorMessage(null);
                setStatusMessage(null);
              }}
              className="text-xs underline hover:no-underline shrink-0 cursor-pointer"
            >
              Đóng
            </button>
          </div>
        )}

        {/* SECTION 01: Script Input & Sample Templates */}
        <section id="section-script" className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
                01. Nhập hoặc dán văn bản kịch bản đa ngôn ngữ
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Hỗ trợ văn bản thuần, truyện kể có lời dẫn, hoặc kịch bản hội thoại nhiều nhân vật (Việt · Anh · Trung).
              </p>
            </div>

            {/* Sample Script Preset Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-500 mr-1">Mẫu thử nhanh:</span>
              {SAMPLE_SCRIPTS.map((sample) => (
                <button
                  key={sample.id}
                  type="button"
                  onClick={() => {
                    setRawText(sample.content);
                    setCustomFileName(sample.suggestedFileName);
                  }}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 hover:text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {sample.title}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            <textarea
              rows={7}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Dán văn bản hoặc đoạn hội thoại của bạn vào đây (Tiếng Việt, Tiếng Anh hoặc Tiếng Trung)..."
              className="w-full p-4 text-sm text-slate-900 bg-slate-50/60 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600 leading-relaxed resize-y"
            />
          </div>

          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
              <span>{rawText.trim().length} ký tự</span>
              <span aria-hidden="true">·</span>
              <span>
                {rawText.trim() ? rawText.trim().split(/\n+/).length : 0} đoạn văn
              </span>
              {scriptSummary && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans text-slate-600 truncate max-w-md">
                    {scriptSummary}
                  </span>
                </>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setRawText("");
                  setCharacters([]);
                  setSegments([]);
                  setMasterWavBase64(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Xóa trắng</span>
              </button>

              <button
                type="button"
                onClick={() => handleAnalyzeScript(false)}
                disabled={isAnalyzing || isSynthesizingAll}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-slate-900 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                {isAnalyzing ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                    <span>Đang phân tích vai...</span>
                  </>
                ) : (
                  <>
                    <FileText className="w-3.5 h-3.5 text-indigo-600" />
                    <span>Bước 1: Phân tích vai & Xem trước thoại</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => handleAnalyzeScript(true)}
                disabled={isAnalyzing || isSynthesizingAll}
                className="inline-flex items-center gap-2 px-5 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                {isAnalyzing || isSynthesizingAll ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Đang phân tích & lồng tiếng...</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Tự động phân vai & Lồng tiếng ngay</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 02: Role & Voice Assignment Matrix */}
        <RoleVoiceMatrix
          characters={characters}
          segmentCountsByChar={segmentCountsByChar}
          previewingCharId={previewingCharId}
          onUpdateCharacter={handleUpdateCharacter}
          onPreviewCharacterVoice={handlePreviewCharacterVoice}
        />

        {/* SECTION 03: Advanced Dubbing Editor Timeline */}
        <AdvancedDubbingTimeline
          segments={segments}
          characters={characters}
          playingSegmentId={playingSegmentId}
          exportFormat={exportFormat}
          onUpdateSegment={handleUpdateSegment}
          onSynthesizeSingleSegment={handleSynthesizeSingleSegment}
          onStopSegmentPlayback={stopAllAudio}
          onDownloadSingleSegment={handleDownloadSingleSegment}
          onAddSegment={handleAddSegment}
          onRemoveSegment={handleRemoveSegment}
          onSynthesizeAllSegments={() =>
            synthesizeAllSegmentsInternal(segments, characters, customFileName)
          }
          isSynthesizingAll={isSynthesizingAll}
        />

        {/* SECTION 04: Master Preview, Custom File Name & MP3/WAV Export Deck */}
        <MasterExportDeck
          hasMasterAudio={Boolean(masterWavBase64)}
          isPlayingMaster={isPlayingMaster}
          currentTimeSec={masterCurrentTime}
          durationSec={masterDurationSec}
          waveformPeaks={masterWaveformPeaks}
          customFileName={customFileName}
          exportFormat={exportFormat}
          mp3Kbps={mp3Kbps}
          globalSpeed={globalSpeed}
          globalPitch={globalPitch}
          pauseBetweenMs={pauseBetweenMs}
          onTogglePlayMaster={handleTogglePlayMaster}
          onSeekMaster={handleSeekMaster}
          onChangeCustomFileName={setCustomFileName}
          onChangeExportFormat={(fmt, kbps) => {
            setExportFormat(fmt);
            setMp3Kbps(kbps);
          }}
          onChangeGlobalSpeed={setGlobalSpeed}
          onChangeGlobalPitch={setGlobalPitch}
          onChangePauseBetweenMs={setPauseBetweenMs}
          onDownloadMaster={handleDownloadMaster}
          onSaveSnapshotToHistory={handleSaveSnapshotToHistory}
        />

        {/* SECTION 05: Conversion History Manager */}
        <ConversionHistoryPanel
          records={historyRecords}
          playingHistoryId={playingHistoryId}
          onPlayHistoryRecord={handlePlayHistoryRecord}
          onStopHistoryPlayback={stopAllAudio}
          onRenameRecord={handleRenameHistoryRecord}
          onDeleteRecord={handleDeleteHistoryRecord}
          onDownloadRecord={handleDownloadHistoryRecord}
        />
      </main>

      {/* Clean Studio Footer */}
      <footer className="border-t border-slate-200 bg-white px-6 py-4 mt-12">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>VoxStage AI — Phòng thu chuyển văn bản thành giọng nói đa nhân vật</span>
          <span className="font-mono tabular-nums">
            Hỗ trợ Tiếng Việt · English · 中文 (普通话) · Xuất file MP3 320kbps & WAV Lossless
          </span>
        </div>
      </footer>
    </div>
  );
}
