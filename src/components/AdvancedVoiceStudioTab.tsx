import React, { useEffect, useRef, useState } from "react";
import {
  Mic,
  Square,
  Upload,
  Sparkles,
  Sliders,
  Play,
  Pause,
  Download,
  Loader2,
  Trash2,
  Check,
  UserCheck,
  AudioLines,
} from "lucide-react";
import { CustomVoiceProfile, VOICE_CATALOG, VoiceId } from "../types/studio";
import {
  base64ToArrayBuffer,
  decodeWavBufferToPcm,
  encodePcmToWavBuffer,
  formatTimecode,
  triggerBlobDownload,
} from "../utils/audioEngine";
import { processPcmSpeedAndPitch } from "../utils/audioDspCore";
import { recordUsageEvent } from "../utils/usageTracker";
import { BronzeFiligreeCorners } from "./SirenChrome";

const CUSTOM_VOICES_KEY = "voxstage_custom_voice_profiles_v1";

export function loadCustomVoiceProfiles(): CustomVoiceProfile[] {
  try {
    const raw = window.localStorage.getItem(CUSTOM_VOICES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

export function saveCustomVoiceProfiles(list: CustomVoiceProfile[]) {
  try {
    window.localStorage.setItem(CUSTOM_VOICES_KEY, JSON.stringify(list));
  } catch {
    // ignore
  }
}

async function fileOrBlobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return window.btoa(binary);
}

interface AdvancedVoiceStudioTabProps {
  initialSection?: "clone" | "blend" | "mic_sts";
  onApplyProfileToStudio: (profile: CustomVoiceProfile) => void;
}

export const AdvancedVoiceStudioTab: React.FC<AdvancedVoiceStudioTabProps> = ({
  initialSection = "clone",
  onApplyProfileToStudio,
}) => {
  const [section, setSection] = useState<"clone" | "blend" | "mic_sts">(initialSection);
  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  const [profiles, setProfiles] = useState<CustomVoiceProfile[]>(() => loadCustomVoiceProfiles());
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  // --- #4 Voice Clone State ---
  const [cloneName, setCloneName] = useState("Giọng của tôi");
  const [cloneSampleBlob, setCloneSampleBlob] = useState<Blob | null>(null);
  const [cloneSampleUrl, setCloneSampleUrl] = useState<string | null>(null);
  const [cloneSampleSec, setCloneSampleSec] = useState<number>(0);
  const [isRecordingClone, setIsRecordingClone] = useState(false);
  const [isAnalyzingClone, setIsAnalyzingClone] = useState(false);
  const [testPhrase, setTestPhrase] = useState(
    "Xin chào, đây là bản mô phỏng giọng nói của tôi được tạo ngay trong VoxStage AI."
  );
  const [testingProfileId, setTestingProfileId] = useState<string | null>(null);

  // --- #5 Voice Blending State ---
  const [blendName, setBlendName] = useState("Trầm ấm + Trẻ trung (60/40)");
  const [voiceA, setVoiceA] = useState<VoiceId>("Charon");
  const [voiceB, setVoiceB] = useState<VoiceId>("Puck");
  const [ratioA, setRatioA] = useState<number>(60);
  const [blendTestText, setBlendTestText] = useState(
    "Đêm nay mặt biển lặng sóng, ánh trăng soi rọi từng con chữ trên trang giấy cũ."
  );
  const [isRenderingBlend, setIsRenderingBlend] = useState(false);

  // --- #6 Mic Speech-to-Speech State ---
  const [stsTargetVoice, setStsTargetVoice] = useState<VoiceId>("Charon");
  const [stsPreserveEmotion, setStsPreserveEmotion] = useState(true);
  const [stsMicBlob, setStsMicBlob] = useState<Blob | null>(null);
  const [stsMicUrl, setStsMicUrl] = useState<string | null>(null);
  const [stsMicSec, setStsMicSec] = useState(0);
  const [isRecordingSts, setIsRecordingSts] = useState(false);
  const [isConvertingSts, setIsConvertingSts] = useState(false);
  const [stsTranscript, setStsTranscript] = useState("");
  const [stsSegments, setStsSegments] = useState<
    { text: string; emotionStyle: string; pauseAfterSec: number }[]
  >([]);

  // Shared Audio Output Preview
  const [previewAudioUrl, setPreviewAudioUrl] = useState<string | null>(null);
  const [previewWavBlob, setPreviewWavBlob] = useState<Blob | null>(null);
  const [previewLabel, setPreviewLabel] = useState<string>("");
  const [isPlayingPreview, setIsPlayingPreview] = useState(false);
  const previewAudioElRef = useRef<HTMLAudioElement | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const cloneFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      if (cloneSampleUrl) URL.revokeObjectURL(cloneSampleUrl);
      if (stsMicUrl) URL.revokeObjectURL(stsMicUrl);
      if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
    };
  }, []);

  const setOutputAudio = (wavBuffer: ArrayBuffer, label: string) => {
    if (previewAudioUrl) URL.revokeObjectURL(previewAudioUrl);
    const blob = new Blob([wavBuffer], { type: "audio/wav" });
    const url = URL.createObjectURL(blob);
    setPreviewWavBlob(blob);
    setPreviewAudioUrl(url);
    setPreviewLabel(label);
    setIsPlayingPreview(false);
  };

  const startMicRecording = async (target: "clone" | "sts") => {
    setErrorMsg(null);
    setInfoMsg(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: BlobPart[] = [];
      const mr = new MediaRecorder(stream);
      mediaRecorderRef.current = mr;

      const startedAt = Date.now();
      if (target === "clone") {
        setCloneSampleSec(0);
        setIsRecordingClone(true);
      } else {
        setStsMicSec(0);
        setIsRecordingSts(true);
      }

      if (recTimerRef.current) window.clearInterval(recTimerRef.current);
      recTimerRef.current = window.setInterval(() => {
        const elapsed = (Date.now() - startedAt) / 1000;
        if (target === "clone") {
          setCloneSampleSec(elapsed);
          if (elapsed >= 30 && mr.state === "recording") {
            mr.stop();
          }
        } else {
          setStsMicSec(elapsed);
          if (elapsed >= 45 && mr.state === "recording") {
            mr.stop();
          }
        }
      }, 150);

      mr.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };

      mr.onstop = () => {
        if (recTimerRef.current) {
          window.clearInterval(recTimerRef.current);
          recTimerRef.current = null;
        }
        stream.getTracks().forEach((t) => t.stop());
        const elapsed = (Date.now() - startedAt) / 1000;
        const recordedBlob = new Blob(chunks, { type: mr.mimeType || "audio/webm" });
        const url = URL.createObjectURL(recordedBlob);
        if (target === "clone") {
          if (cloneSampleUrl) URL.revokeObjectURL(cloneSampleUrl);
          setCloneSampleBlob(recordedBlob);
          setCloneSampleUrl(url);
          setCloneSampleSec(elapsed);
          setIsRecordingClone(false);
        } else {
          if (stsMicUrl) URL.revokeObjectURL(stsMicUrl);
          setStsMicBlob(recordedBlob);
          setStsMicUrl(url);
          setStsMicSec(elapsed);
          setIsRecordingSts(false);
        }
      };

      mr.start(250);
    } catch {
      setErrorMsg("Không thể truy cập micro. Hãy cấp quyền Micro trong trình duyệt.");
      setIsRecordingClone(false);
      setIsRecordingSts(false);
    }
  };

  const stopMicRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state === "recording") {
      mediaRecorderRef.current.stop();
    }
  };

  const handleUploadCloneSample = async (file: File) => {
    setErrorMsg(null);
    try {
      const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
      const ctx = new AudioCtx();
      const buf = await file.arrayBuffer();
      const decoded = await ctx.decodeAudioData(buf.slice(0));
      await ctx.close().catch(() => {});

      if (cloneSampleUrl) URL.revokeObjectURL(cloneSampleUrl);
      setCloneSampleBlob(file);
      setCloneSampleUrl(URL.createObjectURL(file));
      setCloneSampleSec(decoded.duration);
      if (!cloneName.trim() || cloneName === "Giọng của tôi") {
        setCloneName(file.name.replace(/\.[^.]+$/, ""));
      }
    } catch {
      setErrorMsg("Không thể đọc file âm thanh mẫu. Hãy chọn tệp WAV/MP3/WebM/M4A hợp lệ.");
    }
  };

  const handleAnalyzeCloneVoice = async () => {
    if (!cloneSampleBlob) {
      setErrorMsg("Vui lòng thu âm hoặc tải lên đoạn giọng mẫu (khuyến nghị 10–30 giây).");
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setIsAnalyzingClone(true);
    try {
      const audioBase64 = await fileOrBlobToBase64(cloneSampleBlob);
      const res = await fetch("/api/voice-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "clone_voice",
          audioBase64,
          mimeType: cloneSampleBlob.type || "audio/webm",
          sampleDurationSec: cloneSampleSec,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Phân tích giọng thất bại.");

      const newProfile: CustomVoiceProfile = {
        id: `clone-${Date.now()}`,
        name: cloneName.trim() || `Giọng nhân bản #${profiles.length + 1}`,
        kind: "cloned",
        gender: data.gender === "male" ? "male" : "female",
        baseVoice: data.baseVoice,
        pitchShiftSemitones: Number(data.pitchShiftSemitones) || 0,
        speedFactor: Number(data.speedFactor) || 1.0,
        stylePrompt: data.stylePrompt || "",
        summary: data.summaryVi || "",
        createdAt: new Date().toISOString(),
      };

      const nextList = [newProfile, ...profiles];
      setProfiles(nextList);
      saveCustomVoiceProfiles(nextList);
      recordUsageEvent({ charsConverted: 0, audioDurationSec: 0, apiCalls: 1 });
      setInfoMsg(`Đã tạo hồ sơ nhân bản "${newProfile.name}" dựa trên nền ${newProfile.baseVoice}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi khi phân tích mẫu giọng.");
    } finally {
      setIsAnalyzingClone(false);
    }
  };

  const handleSynthesizeProfile = async (profile: CustomVoiceProfile) => {
    const txt = testPhrase.trim();
    if (!txt) return;
    setErrorMsg(null);
    setTestingProfileId(profile.id);
    try {
      const res = await fetch("/api/voice-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "synthesize_profile",
          text: txt,
          baseVoice: profile.baseVoice,
          secondaryVoice: profile.secondaryVoice,
          blendRatio: profile.blendRatio ?? 60,
          stylePrompt: profile.stylePrompt,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Không tạo được giọng thử.");

      let wavBuf = base64ToArrayBuffer(data.audioBase64);
      // Apply profile pitch & speaking-rate matching cleanly via 0-token client DSP!
      if (Math.abs(profile.pitchShiftSemitones) >= 0.2 || Math.abs(profile.speedFactor - 1) >= 0.03) {
        const decoded = decodeWavBufferToPcm(wavBuf);
        const tuned = processPcmSpeedAndPitch(
          decoded.samples,
          decoded.sampleRate,
          profile.speedFactor,
          profile.pitchShiftSemitones
        );
        wavBuf = encodePcmToWavBuffer(tuned, decoded.sampleRate);
      }

      setOutputAudio(wavBuf, `${profile.name} (${profile.baseVoice})`);
      recordUsageEvent({
        charsConverted: txt.length,
        audioDurationSec: Number(data.durationSec) || 0,
        apiCalls: 1,
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi tạo thử giọng nhân bản.");
    } finally {
      setTestingProfileId(null);
    }
  };

  const handleBlendAndPreview = async (savePreset: boolean) => {
    const txt = blendTestText.trim();
    if (!txt) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setIsRenderingBlend(true);
    try {
      const voiceObjA = VOICE_CATALOG.find((v) => v.id === voiceA);
      const voiceObjB = VOICE_CATALOG.find((v) => v.id === voiceB);
      const pctA = ratioA;
      const pctB = 100 - ratioA;

      const res = await fetch("/api/voice-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "synthesize_profile",
          text: txt,
          baseVoice: voiceA,
          secondaryVoice: voiceB,
          blendRatio: pctA,
          stylePrompt: `Mix ${pctA}% ${voiceObjA?.sirenTitle || voiceA} + ${pctB}% ${voiceObjB?.sirenTitle || voiceB}`,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Lỗi trộn hai giọng.");

      let wavBuf = base64ToArrayBuffer(data.audioBase64);
      // Subtle acoustic pitch interpolation toward Voice B's gender/register
      const genderDelta =
        voiceObjA && voiceObjB && voiceObjA.gender !== voiceObjB.gender
          ? voiceObjB.gender === "female"
            ? 1.8
            : -1.8
          : 0;
      const pitchOffset = Math.round(((pctB / 100) * genderDelta) * 10) / 10;
      if (Math.abs(pitchOffset) >= 0.25) {
        const decoded = decodeWavBufferToPcm(wavBuf);
        const tuned = processPcmSpeedAndPitch(decoded.samples, decoded.sampleRate, 1.0, pitchOffset);
        wavBuf = encodePcmToWavBuffer(tuned, decoded.sampleRate);
      }

      setOutputAudio(wavBuf, `Trộn ${pctA}% ${voiceA} + ${pctB}% ${voiceB}`);
      recordUsageEvent({
        charsConverted: txt.length,
        audioDurationSec: Number(data.durationSec) || 0,
        apiCalls: 1,
      });

      if (savePreset) {
        const profile: CustomVoiceProfile = {
          id: `blend-${Date.now()}`,
          name: blendName.trim() || `${pctA}% ${voiceA} + ${pctB}% ${voiceB}`,
          kind: "blended",
          gender: voiceObjA?.gender || "male",
          baseVoice: voiceA,
          secondaryVoice: voiceB,
          blendRatio: pctA,
          pitchShiftSemitones: pitchOffset,
          speedFactor: 1.0,
          stylePrompt: `${pctA}% ${voiceObjA?.tone || voiceA} + ${pctB}% ${voiceObjB?.tone || voiceB}`,
          summary: `Pha trộn ${pctA}% ${voiceA} và ${pctB}% ${voiceB}`,
          createdAt: new Date().toISOString(),
        };
        const nextList = [profile, ...profiles];
        setProfiles(nextList);
        saveCustomVoiceProfiles(nextList);
        setInfoMsg(`Đã lưu màu giọng "${profile.name}".`);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi khi pha trộn giọng đọc.");
    } finally {
      setIsRenderingBlend(false);
    }
  };

  const handleRunSpeechToSpeech = async () => {
    if (!stsMicBlob) {
      setErrorMsg("Vui lòng ghi âm vào micro trước khi chuyển đổi giọng.");
      return;
    }
    setErrorMsg(null);
    setInfoMsg(null);
    setIsConvertingSts(true);
    try {
      const audioBase64 = await fileOrBlobToBase64(stsMicBlob);
      const res = await fetch("/api/voice-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "speech_to_speech",
          audioBase64,
          mimeType: stsMicBlob.type || "audio/webm",
          targetVoice: stsTargetVoice,
          preserveEmotion: stsPreserveEmotion,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Chuyển đổi giọng nói thất bại.");

      const wavBuf = base64ToArrayBuffer(data.audioBase64);
      setStsTranscript(data.transcript || "");
      setStsSegments(Array.isArray(data.segments) ? data.segments : []);
      setOutputAudio(wavBuf, `Chuyển đổi sang ${stsTargetVoice}`);
      recordUsageEvent({
        charsConverted: (data.transcript || "").length,
        audioDurationSec: Number(data.durationSec) || 0,
        apiCalls: Number(data.apiCallsUsed) || 2,
      });
      setInfoMsg(`Đã chuyển đổi giữ nguyên nhịp nhấn nhá sang giọng ${stsTargetVoice}.`);
    } catch (err: any) {
      setErrorMsg(err?.message || "Lỗi chuyển đổi giọng từ micro.");
    } finally {
      setIsConvertingSts(false);
    }
  };

  const handleDeleteProfile = (id: string) => {
    const next = profiles.filter((p) => p.id !== id);
    setProfiles(next);
    saveCustomVoiceProfiles(next);
  };

  return (
    <section className="relative siren-bronze-panel rounded-2xl p-5 sm:p-6 space-y-5">
      <BronzeFiligreeCorners />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C89246]/30">
        <div>
          <h2 className="font-crest text-base sm:text-lg font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase">
            Phòng Giọng AI Chuyên Sâu
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Nhân bản giọng từ đoạn mẫu 10–30 giây, pha trộn hai giọng theo tỷ lệ %, và chuyển đổi giọng từ micro giữ nguyên nhịp cảm xúc.
          </p>
        </div>

        <div className="inline-flex rounded-xl bg-[#05101A] border border-cyan-500/25 p-0.5">
          {[
            { id: "clone" as const, label: "Nhân Bản Giọng (10–30s)" },
            { id: "blend" as const, label: "Trộn Hai Giọng (%)" },
            { id: "mic_sts" as const, label: "Đổi Giọng Từ Micro" },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                section === item.id
                  ? "bg-gradient-to-r from-cyan-500/25 to-emerald-500/25 text-cyan-100 border border-cyan-400/35"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="relative z-10 rounded-xl bg-rose-950/60 border border-rose-400/45 px-3.5 py-2 text-xs text-rose-100">
          {errorMsg}
        </div>
      )}
      {infoMsg && !errorMsg && (
        <div className="relative z-10 rounded-xl bg-emerald-950/55 border border-emerald-400/40 px-3.5 py-2 text-xs text-emerald-100">
          {infoMsg}
        </div>
      )}

      {/* SECTION 1: VOICE CLONING (#4) */}
      {section === "clone" && (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-4">
            <h3 className="text-sm font-semibold text-cyan-200 flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-emerald-300" />
              Bước 1 · Nạp đoạn giọng mẫu (10–30 giây)
            </h3>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Tên hồ sơ giọng</label>
              <input
                type="text"
                value={cloneName}
                onChange={(e) => setCloneName(e.target.value)}
                placeholder="VD: Giọng đọc của tôi"
                className="w-full px-3 py-2 rounded-lg bg-[#040D15] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={cloneFileInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadCloneSample(f);
                  e.target.value = "";
                }}
              />
              <button
                type="button"
                onClick={() => cloneFileInputRef.current?.click()}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-[#0A2233] hover:bg-[#10324B] border border-cyan-400/35 text-xs font-semibold text-cyan-100 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Tải file ghi âm (10–30s)
              </button>

              {isRecordingClone ? (
                <button
                  type="button"
                  onClick={stopMicRecording}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/50 text-xs font-semibold text-rose-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  Dừng thu ({cloneSampleSec.toFixed(1)}s / 30s)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startMicRecording("clone")}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-xs font-semibold text-emerald-100 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Mic className="w-3.5 h-3.5" />
                  Thu trực tiếp từ Micro
                </button>
              )}
            </div>

            {cloneSampleUrl && (
              <div className="p-3 rounded-lg bg-[#040D15] border border-slate-700/80 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-slate-300 tabular-nums">
                  <span>Mẫu giọng đã nạp</span>
                  <span
                    className={
                      cloneSampleSec >= 9 && cloneSampleSec <= 35
                        ? "text-emerald-300 font-semibold"
                        : "text-amber-300 font-semibold"
                    }
                  >
                    {cloneSampleSec.toFixed(1)} giây{" "}
                    {cloneSampleSec < 9 ? "(Nên >= 10s để rõ nét)" : "· Đạt chuẩn"}
                  </span>
                </div>
                <audio controls src={cloneSampleUrl} className="w-full h-8" />
              </div>
            )}

            <button
              type="button"
              disabled={!cloneSampleBlob || isAnalyzingClone}
              onClick={handleAnalyzeCloneVoice}
              className="w-full siren-cta-glow inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-[#03131A] cursor-pointer disabled:opacity-45"
            >
              {isAnalyzingClone ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Đang phân tích âm sắc & cao độ giọng...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Phân Tích &amp; Lưu Giọng Nhân Bản
                </>
              )}
            </button>
          </div>

          {/* Right: Test Phrase & Saved Profiles */}
          <div className="lg:col-span-6 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-amber-200">
              Bước 2 · Hồ sơ giọng đã tạo ({profiles.filter((p) => p.kind === "cloned").length})
            </h3>
            <textarea
              rows={2}
              value={testPhrase}
              onChange={(e) => setTestPhrase(e.target.value)}
              placeholder="Nhập câu thoại muốn đọc thử bằng giọng nhân bản..."
              className="w-full rounded-lg bg-[#040D15] border border-slate-700 p-2.5 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
            />
            <div className="space-y-2 max-h-[240px] overflow-y-auto pr-1">
              {profiles.filter((p) => p.kind === "cloned").length === 0 ? (
                <div className="p-4 rounded-lg bg-[#040D15]/70 border border-dashed border-slate-700 text-xs text-slate-400 text-center">
                  Chưa có hồ sơ nhân bản nào. Nạp 10–30 giây giọng của bạn ở cột trái để tạo.
                </div>
              ) : (
                profiles
                  .filter((p) => p.kind === "cloned")
                  .map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-lg bg-[#05101A] border border-cyan-500/25 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100">{p.name}</div>
                          <div className="text-[11px] text-cyan-300 tabular-nums">
                            Nền {p.baseVoice} · {p.gender === "male" ? "Nam" : "Nữ"} ·{" "}
                            {p.pitchShiftSemitones >= 0 ? `+${p.pitchShiftSemitones}` : p.pitchShiftSemitones} st ·{" "}
                            {p.speedFactor.toFixed(2)}x
                          </div>
                          <p className="text-[11px] text-slate-400 mt-0.5">{p.summary}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteProfile(p.id)}
                          className="p-1 text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={testingProfileId === p.id}
                          onClick={() => handleSynthesizeProfile(p)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/40 text-[11px] font-semibold text-cyan-100 cursor-pointer"
                        >
                          {testingProfileId === p.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Play className="w-3 h-3" />
                          )}
                          Đọc thử câu trên
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onApplyProfileToStudio(p);
                            setInfoMsg(`Đã áp dụng giọng nền "${p.name}" vào Dàn Diễn Viên!`);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-[11px] font-semibold text-emerald-100 cursor-pointer"
                        >
                          <Check className="w-3 h-3" />
                          Dùng trong Kịch Bản
                        </button>
                      </div>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 2: 2-VOICE BLENDING (#5) */}
      {section === "blend" && (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-4">
            <h3 className="text-sm font-semibold text-cyan-200 flex items-center gap-2">
              <Sliders className="w-4 h-4 text-emerald-300" />
              Pha Trộn Đặc Điểm Hai Giọng Đọc Theo Tỷ Lệ (%)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Giọng A ({ratioA}%)</label>
                <select
                  value={voiceA}
                  onChange={(e) => setVoiceA(e.target.value as VoiceId)}
                  className="w-full px-3 py-2 rounded-lg bg-[#040D15] border border-emerald-400/40 text-xs text-slate-100"
                >
                  {VOICE_CATALOG.map((v) => (
                    <option key={v.id} value={v.id} className="bg-[#081622]">
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] text-slate-400 mb-1">Giọng B ({100 - ratioA}%)</label>
                <select
                  value={voiceB}
                  onChange={(e) => setVoiceB(e.target.value as VoiceId)}
                  className="w-full px-3 py-2 rounded-lg bg-[#040D15] border border-purple-400/40 text-xs text-slate-100"
                >
                  {VOICE_CATALOG.map((v) => (
                    <option key={v.id} value={v.id} className="bg-[#081622]">
                      {v.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <span className="text-emerald-300 font-semibold">
                  {ratioA}% {voiceA}
                </span>
                <span className="text-slate-400">Tỷ lệ pha màu giọng</span>
                <span className="text-purple-300 font-semibold">
                  {100 - ratioA}% {voiceB}
                </span>
              </div>
              <input
                type="range"
                min={10}
                max={90}
                step={5}
                value={ratioA}
                onChange={(e) => setRatioA(parseInt(e.target.value, 10))}
                className="siren-slider w-full"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Tên màu giọng mới</label>
              <input
                type="text"
                value={blendName}
                onChange={(e) => setBlendName(e.target.value)}
                className="w-full px-3 py-1.5 rounded-lg bg-[#040D15] border border-slate-700 text-xs text-slate-100"
              />
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Câu thoại nghe thử &amp; kết xuất</label>
              <textarea
                rows={3}
                value={blendTestText}
                onChange={(e) => setBlendTestText(e.target.value)}
                className="w-full rounded-lg bg-[#040D15] border border-slate-700 p-2.5 text-xs text-slate-100"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isRenderingBlend}
                onClick={() => handleBlendAndPreview(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-cyan-500/20 hover:bg-cyan-500/30 border border-cyan-400/45 text-xs font-bold text-cyan-100 cursor-pointer disabled:opacity-45"
              >
                {isRenderingBlend ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                Tạo &amp; Nghe Thử Ngay
              </button>
              <button
                type="button"
                disabled={isRenderingBlend}
                onClick={() => handleBlendAndPreview(true)}
                className="siren-cta-glow inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold text-[#03131A] cursor-pointer disabled:opacity-45"
              >
                <Sparkles className="w-4 h-4" />
                Tạo &amp; Lưu Màu Giọng
              </button>
            </div>
          </div>

          <div className="lg:col-span-5 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-amber-200">
              Bộ Sưu Tập Giọng Trộn ({profiles.filter((p) => p.kind === "blended").length})
            </h3>
            <div className="space-y-2 max-h-[300px] overflow-y-auto">
              {profiles.filter((p) => p.kind === "blended").length === 0 ? (
                <div className="p-4 rounded-lg bg-[#040D15]/70 border border-dashed border-slate-700 text-xs text-slate-400 text-center">
                  Chọn tỷ lệ pha giữa 2 giọng bên trái và bấm Lưu Màu Giọng.
                </div>
              ) : (
                profiles
                  .filter((p) => p.kind === "blended")
                  .map((p) => (
                    <div
                      key={p.id}
                      className="p-3 rounded-lg bg-[#05101A] border border-cyan-500/25 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold text-slate-100">{p.name}</div>
                          <div className="text-[11px] text-cyan-300">{p.summary}</div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteProfile(p.id)}
                          className="p-1 text-slate-400 hover:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onApplyProfileToStudio(p);
                          setInfoMsg(`Đã áp dụng màu giọng "${p.name}" vào Kịch Bản.`);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-[11px] font-semibold text-emerald-100 cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                        Áp dụng vào Kịch Bản
                      </button>
                    </div>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* SECTION 3: SPEECH-TO-SPEECH FROM MIC (#6) */}
      {section === "mic_sts" && (
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-6 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-4">
            <h3 className="text-sm font-semibold text-cyan-200 flex items-center gap-2">
              <AudioLines className="w-4 h-4 text-emerald-300" />
              Đọc Vào Micro · Giữ Nguyên Nhịp Nhấn Nhá &amp; Cảm Xúc
            </h3>

            <div className="flex flex-wrap items-center gap-2">
              {isRecordingSts ? (
                <button
                  type="button"
                  onClick={stopMicRecording}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/25 hover:bg-rose-500/35 border border-rose-400/50 text-xs font-bold text-rose-100 cursor-pointer"
                >
                  <Square className="w-4 h-4 fill-current" />
                  Dừng ghi âm ({stsMicSec.toFixed(1)}s)
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startMicRecording("sts")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-xs font-bold text-emerald-100 cursor-pointer"
                >
                  <Mic className="w-4 h-4" />
                  Bắt đầu tự đọc qua Micro
                </button>
              )}
            </div>

            {stsMicUrl && (
              <div className="p-3 rounded-lg bg-[#040D15] border border-slate-700 space-y-1.5">
                <div className="text-[11px] text-slate-300 tabular-nums">
                  Bản thu gốc từ Micro ({stsMicSec.toFixed(1)}s)
                </div>
                <audio controls src={stsMicUrl} className="w-full h-8" />
              </div>
            )}

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">Chuyển đổi sang giọng AI đích</label>
              <select
                value={stsTargetVoice}
                onChange={(e) => setStsTargetVoice(e.target.value as VoiceId)}
                className="w-full px-3 py-2 rounded-lg bg-[#040D15] border border-cyan-500/35 text-xs text-slate-100"
              >
                {VOICE_CATALOG.map((v) => (
                  <option key={v.id} value={v.id} className="bg-[#081622]">
                    {v.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-200 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={stsPreserveEmotion}
                onChange={(e) => setStsPreserveEmotion(e.target.checked)}
                className="accent-emerald-400 rounded cursor-pointer"
              />
              <span>Giữ nguyên nhịp ngắt nghỉ, nhấn nhá và sắc thái cảm xúc gốc</span>
            </label>

            <button
              type="button"
              disabled={!stsMicBlob || isConvertingSts}
              onClick={handleRunSpeechToSpeech}
              className="w-full siren-cta-glow inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold text-[#03131A] cursor-pointer disabled:opacity-45"
            >
              {isConvertingSts ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  Đang bóc nhịp &amp; chuyển đổi sang {stsTargetVoice}...
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  Chuyển Sang Giọng {stsTargetVoice}
                </>
              )}
            </button>
          </div>

          <div className="lg:col-span-6 rounded-xl bg-[#071622]/85 border border-cyan-500/25 p-4 space-y-3">
            <h3 className="text-sm font-semibold text-amber-200">
              Phân Tích Nhịp Điệu &amp; Ngắt Nghỉ Thu Được
            </h3>
            {stsSegments.length === 0 ? (
              <div className="p-6 rounded-lg bg-[#040D15]/70 border border-dashed border-slate-700 text-xs text-slate-400 text-center">
                Sau khi tự đọc và bấm Chuyển giọng, từng cụm nhấn nhá và quãng ngắt nghỉ thật sẽ hiển thị tại đây.
              </div>
            ) : (
              <div className="space-y-2 max-h-[280px] overflow-y-auto">
                {stsSegments.map((seg, idx) => (
                  <div key={idx} className="p-2.5 rounded-lg bg-[#05101A] border border-cyan-500/20 text-xs space-y-1">
                    <div className="text-slate-100">{seg.text}</div>
                    <div className="text-[10px] text-cyan-300 tabular-nums">
                      Sắc thái: {seg.emotionStyle}
                      {seg.pauseAfterSec > 0 ? ` · Ngắt nghỉ ${seg.pauseAfterSec.toFixed(1)}s` : ""}
                    </div>
                  </div>
                ))}
                {stsTranscript && (
                  <div className="text-[11px] text-slate-400 pt-1">
                    Toàn văn: {stsTranscript}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* SHARED AUDIO RESULT DECK */}
      {previewAudioUrl && (
        <div className="relative z-10 rounded-xl bg-[#05131F] border border-emerald-400/45 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => {
                const el = previewAudioElRef.current;
                if (!el) return;
                if (el.paused) el.play().catch(() => {});
                else el.pause();
              }}
              className="siren-play-orb w-10 h-10 rounded-full flex items-center justify-center text-cyan-100 cursor-pointer"
            >
              {isPlayingPreview ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
            </button>
            <div>
              <div className="text-xs font-bold text-emerald-200">{previewLabel}</div>
              <div className="text-[11px] text-slate-400">Kết quả âm thanh đầu ra sẵn sàng tải về</div>
            </div>
            <audio
              ref={previewAudioElRef}
              src={previewAudioUrl}
              onPlay={() => setIsPlayingPreview(true)}
              onPause={() => setIsPlayingPreview(false)}
              onEnded={() => setIsPlayingPreview(false)}
              className="hidden"
            />
          </div>

          {previewWavBlob && (
            <button
              type="button"
              onClick={() =>
                triggerBlobDownload(
                  previewWavBlob,
                  previewLabel.toLowerCase().replace(/[^a-z0-9]+/gi, "-"),
                  "wav"
                )
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/45 text-xs font-semibold text-emerald-100 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              Tải File WAV
            </button>
          )}
        </div>
      )}
    </section>
  );
};
