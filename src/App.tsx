import React, { useEffect, useRef, useState } from "react";
import {
  Wand2,
  Loader2,
  Volume2,
  Eraser,
  AlertCircle,
  CheckCircle2,
  Zap,
} from "lucide-react";
import {
  AudioExportFormat,
  EMOTION_PRESETS,
  HistoryAudioRecord,
  LanguageCode,
  VOICE_CATALOG,
  VoiceId,
} from "./types/studio";
import { SAMPLE_SCRIPTS } from "./data/sampleScripts";
import {
  convertWavBase64ToExportBlob,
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
import { detectLineLanguage } from "./utils/scriptFallbackParser";
import { MasterExportDeck } from "./components/MasterExportDeck";
import { ConversionHistoryPanel } from "./components/ConversionHistoryPanel";

export default function App() {
  // 1. Full Text Input & Direct 1-Call Voice Settings
  const [rawText, setRawText] = useState<string>(SAMPLE_SCRIPTS[0].content);
  const [voiceMode, setVoiceMode] = useState<"auto_multi" | "single">("auto_multi");
  const [maleVoice, setMaleVoice] = useState<VoiceId>("Charon");
  const [femaleVoice, setFemaleVoice] = useState<VoiceId>("Kore");
  const [singleVoice, setSingleVoice] = useState<VoiceId>("Kore");
  const [selectedEmotion, setSelectedEmotion] = useState<string>(EMOTION_PRESETS[0].label);

  const [isGenerating, setIsGenerating] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // 2. Raw Synthesized WAV from 1-Call API + Real-Time Offline DSP (Speed & Pitch)
  const [rawSynthesizedWavBase64, setRawSynthesizedWavBase64] = useState<string | null>(null);
  const [customFileName, setCustomFileName] = useState<string>(SAMPLE_SCRIPTS[0].suggestedFileName);
  const [exportFormat, setExportFormat] = useState<AudioExportFormat>("mp3");
  const [mp3Kbps, setMp3Kbps] = useState<number>(320);
  const [globalSpeed, setGlobalSpeed] = useState<number>(1.0);
  const [globalPitch, setGlobalPitch] = useState<number>(0);

  // 3. Processed Master Audio Player State
  const [masterWavBase64, setMasterWavBase64] = useState<string | null>(null);
  const [masterDurationSec, setMasterDurationSec] = useState<number>(0);
  const [masterWaveformPeaks, setMasterWaveformPeaks] = useState<number[]>([]);
  const [isPlayingMaster, setIsPlayingMaster] = useState<boolean>(false);
  const [masterCurrentTime, setMasterCurrentTime] = useState<number>(0);

  // 4. Conversion History State
  const [historyRecords, setHistoryRecords] = useState<HistoryAudioRecord[]>([]);
  const [playingHistoryId, setPlayingHistoryId] = useState<string | null>(null);

  const masterAudioRef = useRef<HTMLAudioElement | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);
  const masterBlobUrlRef = useRef<string | null>(null);

  useEffect(() => {
    loadAllHistoryRecords().then((records) => {
      setHistoryRecords(records);
    });
  }, []);

  // Apply real-time Speed (0.5x-2.0x) and Pitch (-6 to +6 st) 100% locally in browser (0 token cost!)
  useEffect(() => {
    if (!rawSynthesizedWavBase64) {
      setMasterWavBase64(null);
      setMasterDurationSec(0);
      setMasterWaveformPeaks([]);
      return;
    }

    const processed = mergeSegmentsToMasterAudio(
      [
        {
          audioBase64: rawSynthesizedWavBase64,
          speed: 1.0,
          pitch: 0,
        },
      ],
      globalSpeed,
      globalPitch,
      0
    );

    setMasterWavBase64(processed.wavBase64);
    setMasterDurationSec(processed.durationSec);
    setMasterWaveformPeaks(processed.waveformPeaks);

    if (masterBlobUrlRef.current) {
      URL.revokeObjectURL(masterBlobUrlRef.current);
    }
    const newUrl = URL.createObjectURL(processed.wavBlob);
    masterBlobUrlRef.current = newUrl;

    if (masterAudioRef.current) {
      masterAudioRef.current.pause();
      masterAudioRef.current.src = newUrl;
      setIsPlayingMaster(false);
      setMasterCurrentTime(0);
    }
  }, [rawSynthesizedWavBase64, globalSpeed, globalPitch]);

  const stopAllAudio = () => {
    if (masterAudioRef.current) {
      masterAudioRef.current.pause();
      setIsPlayingMaster(false);
    }
    if (previewAudioRef.current) {
      previewAudioRef.current.pause();
    }
    setPlayingHistoryId(null);
  };

  const detectLanguagesInText = (text: string): LanguageCode[] => {
    const langs = new Set<LanguageCode>();
    text
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean)
      .forEach((line) => langs.add(detectLineLanguage(line)));
    return langs.size > 0 ? Array.from(langs) : ["vi"];
  };

  // Single 1-Call Full-Passage Voice Synthesis (Minimal Tokens!)
  const handleGenerateFullVoice = async () => {
    if (!rawText.trim()) {
      setErrorMessage("Vui lòng dán hoặc nhập văn bản cần chuyển thành giọng nói.");
      return;
    }

    stopAllAudio();
    setIsGenerating(true);
    setErrorMessage(null);
    setStatusMessage("Đang gửi toàn bộ đoạn văn trong 1 lần gọi duy nhất (chế độ tiết kiệm Token tối đa)...");

    try {
      const emotionObj = EMOTION_PRESETS.find((e) => e.label === selectedEmotion) || EMOTION_PRESETS[0];

      const response = await fetch("/api/synthesize-segment", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: rawText.trim(),
          mode: voiceMode,
          maleVoice,
          femaleVoice,
          singleVoice,
          stylePrompt: emotionObj.stylePrompt,
        }),
      });

      const rawBody = await response.text();
      let data: any = {};
      try {
        data = rawBody ? JSON.parse(rawBody) : {};
      } catch {
        throw new Error(
          `Máy chủ đang bận hoặc kết nối gián đoạn (HTTP ${response.status}). Vui lòng bấm thử lại.`
        );
      }

      if (!response.ok) {
        throw new Error(data?.error || `Lỗi tạo giọng nói (HTTP ${response.status}).`);
      }

      if (!data?.audioBase64) {
        throw new Error("Chưa nhận được dữ liệu âm thanh từ mô hình.");
      }

      setRawSynthesizedWavBase64(data.audioBase64);

      // Process with current speed & pitch and save to Conversion History automatically
      const processed = mergeSegmentsToMasterAudio(
        [{ audioBase64: data.audioBase64, speed: 1.0, pitch: 0 }],
        globalSpeed,
        globalPitch,
        0
      );

      const detectedLangs = detectLanguagesInText(rawText);
      const voiceSummary =
        voiceMode === "auto_multi"
          ? [`Nam (${maleVoice})`, `Nữ (${femaleVoice})`]
          : [`${singleVoice}`];

      const newRecord: HistoryAudioRecord = {
        id: `take_${Date.now()}`,
        fileName: customFileName.trim() || "ban-thu-long-tieng-ai",
        createdAt: new Date().toISOString(),
        durationSec: processed.durationSec,
        characterCount: voiceSummary.length,
        segmentCount: 1,
        languages: detectedLangs,
        globalSpeed,
        globalPitch,
        scriptPreview: rawText.trim().replace(/\s+/g, " ").slice(0, 180),
        charactersSummary: voiceSummary,
        wavBase64: processed.wavBase64,
        waveformPeaks: processed.waveformPeaks,
      };

      await saveHistoryRecord(newRecord);
      const refreshed = await loadAllHistoryRecords();
      setHistoryRecords(refreshed);

      setStatusMessage(
        data.cached
          ? "Đã lấy âm thanh từ bộ nhớ đệm (0 Token tiêu thụ)! Bạn có thể nghe và tải về bên dưới."
          : "Đã tạo xong bản thu âm chỉ với 1 lượt gọi API duy nhất! Bạn có thể chỉnh tốc độ, cao độ bên dưới mà không tốn thêm Token."
      );
    } catch (err: any) {
      setErrorMessage(err?.message || "Đã xảy ra lỗi khi tạo giọng nói.");
      setStatusMessage(null);
    } finally {
      setIsGenerating(false);
    }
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
    const detectedLangs = detectLanguagesInText(rawText);
    const voiceSummary =
      voiceMode === "auto_multi"
        ? [`Nam (${maleVoice})`, `Nữ (${femaleVoice})`]
        : [`${singleVoice}`];

    const newRecord: HistoryAudioRecord = {
      id: `take_${Date.now()}`,
      fileName: customFileName.trim() || "ban-thu-long-tieng-ai",
      createdAt: new Date().toISOString(),
      durationSec: masterDurationSec,
      characterCount: voiceSummary.length,
      segmentCount: 1,
      languages: detectedLangs,
      globalSpeed,
      globalPitch,
      scriptPreview: rawText.trim().replace(/\s+/g, " ").slice(0, 180),
      charactersSummary: voiceSummary,
      wavBase64: masterWavBase64,
      waveformPeaks: masterWaveformPeaks,
    };

    await saveHistoryRecord(newRecord);
    const refreshed = await loadAllHistoryRecords();
    setHistoryRecords(refreshed);
    setStatusMessage(
      `Đã lưu "${sanitizeAudioFileName(customFileName, exportFormat)}" vào danh sách lịch sử chuyển đổi.`
    );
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

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900">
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
          <a
            href="#section-script"
            className="text-lg font-bold tracking-tight text-slate-900 font-display whitespace-nowrap shrink-0"
          >
            VoxStage AI
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a
              href="#section-script"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Soạn văn bản & Cấu hình giọng
            </a>
            <a
              href="#section-export"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Trình phát & Xuất file
            </a>
            <a
              href="#section-history"
              className="hover:text-slate-900 hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              Lịch sử ({historyRecords.length})
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={handleGenerateFullVoice}
              disabled={isGenerating}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              {isGenerating ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang chuyển giọng nói...</span>
                </>
              ) : (
                <>
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Tạo Giọng Nói Ngay (1 Lần Gọi)</span>
                </>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Main Studio Workspace */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-8 space-y-8">
        {/* Studio Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900 font-display text-balance">
              Chuyển Văn Bản Thành Giọng Nói Đa Vai (Tối Ưu Token)
            </h1>
            <p className="text-sm text-slate-600 mt-1.5 max-w-3xl">
              Gửi nguyên đoạn văn đầy đủ trong <strong>1 lượt gọi API duy nhất</strong> (không tách lẻ từng câu, không tốn Token phân tích trung gian). Tự động lồng tiếng Nam / Nữ chuẩn Tiếng Việt · Tiếng Anh · Tiếng Trung, chỉnh tốc độ & cao độ trực tiếp không tốn thêm Token.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-500 font-mono tabular-nums shrink-0">
            <span>1 Request / Toàn văn bản</span>
            <span aria-hidden="true">·</span>
            <span>Tiết kiệm ~85% Token</span>
            <span aria-hidden="true">·</span>
            <span>VI · EN · ZH</span>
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

        {/* SECTION 01: Full Text Input & Direct 1-Call Voice Controls */}
        <section id="section-script" className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-slate-200">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
                01. Nhập toàn bộ văn bản & Cấu hình giọng đọc
              </h2>
              <p className="text-sm text-slate-600 mt-0.5">
                Dán nguyên bài viết hoặc đoạn hội thoại (có thể viết dạng <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">Minh: ...</code> và <code className="font-mono text-xs bg-slate-100 px-1 py-0.5 rounded">Lan: ...</code> để tự động phân giọng Nam/Nữ trong 1 lần gọi).
              </p>
            </div>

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

          {/* Direct Voice, Emotion, Speed, Pitch Configuration Bar */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mt-5 p-4 bg-slate-50 border border-slate-200/80 rounded-xl">
            {/* 1. Dubbing Mode */}
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Chế độ lồng tiếng (1 lần gọi)
              </label>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setVoiceMode("auto_multi")}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                    voiceMode === "auto_multi"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  Đa vai Nam & Nữ
                </button>
                <button
                  type="button"
                  onClick={() => setVoiceMode("single")}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                    voiceMode === "single"
                      ? "bg-white text-slate-900 shadow-xs"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  1 Giọng cố định
                </button>
              </div>
            </div>

            {/* 2. Voice Selection */}
            {voiceMode === "auto_multi" ? (
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    Giọng vai Nam / Dẫn
                  </label>
                  <select
                    value={maleVoice}
                    onChange={(e) => setMaleVoice(e.target.value as VoiceId)}
                    className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    {VOICE_CATALOG.filter((v) => v.gender === "male").map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                    Giọng vai Nữ
                  </label>
                  <select
                    value={femaleVoice}
                    onChange={(e) => setFemaleVoice(e.target.value as VoiceId)}
                    className="w-full px-2.5 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    {VOICE_CATALOG.filter((v) => v.gender === "female").map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                  Chọn giọng đọc xuyên suốt
                </label>
                <select
                  value={singleVoice}
                  onChange={(e) => setSingleVoice(e.target.value as VoiceId)}
                  className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                >
                  {VOICE_CATALOG.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} — {v.tone}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* 3. Emotion Selector */}
            <div>
              <label className="block text-xs font-semibold text-slate-800 mb-1.5">
                Cảm xúc giọng đọc
              </label>
              <select
                value={selectedEmotion}
                onChange={(e) => setSelectedEmotion(e.target.value)}
                className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
              >
                {EMOTION_PRESETS.map((preset) => (
                  <option key={preset.label} value={preset.label}>
                    {preset.label}
                  </option>
                ))}
              </select>
            </div>

            {/* 4. Instant Speed & Pitch Sliders (0 extra tokens) */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <div className="flex items-center justify-between text-xs text-slate-800 mb-1">
                  <span className="font-semibold">Tốc độ</span>
                  <span className="font-mono tabular-nums font-semibold text-indigo-700">
                    {globalSpeed.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={globalSpeed}
                  onChange={(e) => setGlobalSpeed(parseFloat(e.target.value))}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>

              <div>
                <div className="flex items-center justify-between text-xs text-slate-800 mb-1">
                  <span className="font-semibold">Cao độ</span>
                  <span className="font-mono tabular-nums font-semibold text-indigo-700">
                    {globalPitch > 0 ? `+${globalPitch}` : globalPitch} st
                  </span>
                </div>
                <input
                  type="range"
                  min={-6}
                  max={6}
                  step={1}
                  value={globalPitch}
                  onChange={(e) => setGlobalPitch(parseInt(e.target.value, 10))}
                  className="w-full accent-indigo-600 cursor-pointer"
                />
              </div>
            </div>
          </div>

          {/* Full Textarea */}
          <div className="mt-4">
            <textarea
              rows={8}
              value={rawText}
              onChange={(e) => setRawText(e.target.value)}
              placeholder="Dán toàn bộ văn bản hoặc đoạn hội thoại của bạn vào đây (Tiếng Việt, Tiếng Anh hoặc Tiếng Trung)..."
              className="w-full p-4 text-sm text-slate-900 bg-slate-50/60 border border-slate-200 rounded-xl focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600 leading-relaxed resize-y"
            />
          </div>

          <div className="mt-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3 text-xs text-slate-500 font-mono tabular-nums">
              <span>{rawText.trim().length} ký tự</span>
              <span aria-hidden="true">·</span>
              <span className="inline-flex items-center gap-1 text-indigo-700 font-sans font-medium">
                <Zap className="w-3.5 h-3.5" />
                <span>Chỉ tốn 1 lượt gọi TTS cho toàn bộ đoạn văn</span>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setRawText("");
                  setRawSynthesizedWavBase64(null);
                  setMasterWavBase64(null);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>Xóa trắng</span>
              </button>

              <button
                type="button"
                onClick={handleGenerateFullVoice}
                disabled={isGenerating}
                className="inline-flex items-center gap-2 px-6 py-2.5 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer shadow-xs"
              >
                {isGenerating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Đang tạo âm thanh (1 lần gọi)...</span>
                  </>
                ) : (
                  <>
                    <Volume2 className="w-4 h-4" />
                    <span>Chuyển toàn bộ văn bản thành Giọng nói</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </section>

        {/* SECTION 02: Master Preview, Custom File Name & MP3/WAV Export Deck */}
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
          pauseBetweenMs={0}
          onTogglePlayMaster={handleTogglePlayMaster}
          onSeekMaster={handleSeekMaster}
          onChangeCustomFileName={setCustomFileName}
          onChangeExportFormat={(fmt, kbps) => {
            setExportFormat(fmt);
            setMp3Kbps(kbps);
          }}
          onChangeGlobalSpeed={setGlobalSpeed}
          onChangeGlobalPitch={setGlobalPitch}
          onChangePauseBetweenMs={() => {}}
          onDownloadMaster={handleDownloadMaster}
          onSaveSnapshotToHistory={handleSaveSnapshotToHistory}
        />

        {/* SECTION 03: Conversion History Manager */}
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

      <footer className="border-t border-slate-200 bg-white px-6 py-4 mt-12">
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500">
          <span>VoxStage AI — Chuyển văn bản thành giọng nói đa nhân vật tối ưu Token</span>
          <span className="font-mono tabular-nums">
            1 Lần gọi / Toàn văn bản · Tiếng Việt · English · 中文 (普通话) · MP3 320kbps & WAV Lossless
          </span>
        </div>
      </footer>
    </div>
  );
}
