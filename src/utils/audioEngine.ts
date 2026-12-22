import type { AmbientBgmId, AudioExportFormat, ShadowingMuteMode, SynthesizedChunk } from "../types/studio";
import type { DspWorkerResponse } from "../workers/dspWorker";
import {
  adjustNaturalSentencePauses,
  applyClickFreeEdgeFades,
  computeWaveformPeaks,
  decodeWavBufferToPcm,
  encodePcmToMp3Buffer,
  encodePcmToWavBuffer,
  mixPcmWithBackgroundAndDucking,
  processPcmSpeedAndPitch,
  segmentChunkWithSilenceAndMute,
} from "./audioDspCore";
import { generateBuiltinAmbientLoop } from "./ambientSfxEngine";

export { computeWaveformPeaks, decodeWavBufferToPcm, encodePcmToWavBuffer };

let dspWorkerInstance: Worker | null = null;
let dspWorkerDisabled = false;
let requestCounter = 0;
const pendingResolvers = new Map<
  number,
  { resolve: (res: DspWorkerResponse) => void; reject: (err: Error) => void }
>();

function rejectAllPending(reason: string) {
  for (const [, pending] of pendingResolvers) {
    pending.reject(new Error(reason));
  }
  pendingResolvers.clear();
}

function getDspWorker(): Worker | null {
  if (dspWorkerDisabled || typeof window === "undefined" || typeof Worker === "undefined") {
    return null;
  }
  if (!dspWorkerInstance) {
    try {
      dspWorkerInstance = new Worker(new URL("../workers/dspWorker.ts", import.meta.url), {
        type: "module",
      });
      dspWorkerInstance.onmessage = (event: MessageEvent<DspWorkerResponse>) => {
        const res = event.data;
        const pending = pendingResolvers.get(res.id);
        if (!pending) return;
        pendingResolvers.delete(res.id);
        if (res.type === "error") {
          pending.reject(new Error(res.error));
        } else {
          pending.resolve(res);
        }
      };
      dspWorkerInstance.onerror = (err) => {
        console.warn("DSP Worker error, falling back to main thread:", err);
        dspWorkerDisabled = true;
        dspWorkerInstance?.terminate();
        dspWorkerInstance = null;
        rejectAllPending("Worker unavailable");
      };
    } catch {
      dspWorkerDisabled = true;
      return null;
    }
  }
  return dspWorkerInstance;
}

/**
 * Processes raw synthesized chunks through WSOLA speed, anti-aliased pitch shifting,
 * and `pauseBetweenMs` gap adjustment inside a background Web Worker (60fps UI!),
 * with seamless automatic fallback to main-thread DSP if Worker is blocked.
 */
export async function processMasterChunksAsync(
  chunks: SynthesizedChunk[],
  globalSpeed: number,
  globalPitch: number,
  pauseBetweenMs: number,
  shadowingMute: ShadowingMuteMode = "off"
): Promise<{
  wavBuffer: ArrayBuffer;
  wavBlob: Blob;
  sampleRate: number;
  durationSec: number;
  waveformPeaks: number[];
}> {
  const worker = getDspWorker();

  if (worker) {
    try {
      const id = ++requestCounter;
      const clonedItems = chunks.map((c) => ({
        kind: c.kind,
        durationSec: c.durationSec,
        wavBuffer: c.wavBuffer ? c.wavBuffer.slice(0) : undefined,
        cues: c.cues,
      }));
      const transferables = clonedItems
        .map((c) => c.wavBuffer)
        .filter((b): b is ArrayBuffer => Boolean(b));

      const response = await new Promise<DspWorkerResponse>((resolve, reject) => {
        pendingResolvers.set(id, { resolve, reject });
        worker.postMessage(
          {
            id,
            type: "process_master",
            wavBuffers: clonedItems,
            globalSpeed,
            globalPitch,
            pauseBetweenMs,
            shadowingMute,
          },
          transferables
        );
      });

      if (response.type === "process_master_result") {
        return {
          wavBuffer: response.wavBuffer,
          wavBlob: new Blob([response.wavBuffer], { type: "audio/wav" }),
          sampleRate: response.sampleRate,
          durationSec: response.durationSec,
          waveformPeaks: response.waveformPeaks,
        };
      }
    } catch (workerErr) {
      console.warn("Falling back to main-thread DSP:", workerErr);
    }
  }

  // Graceful main-thread fallback if Worker is unavailable
  let masterSampleRate = 24000;
  const parts: Int16Array[] = [];
  const extraPauseMs = Math.max(0, Math.min(1500, pauseBetweenMs || 0));

  chunks.forEach((chunk, index) => {
    if (chunk.kind === "silence" || !chunk.wavBuffer) {
      parts.push(new Int16Array(Math.max(0, Math.round(chunk.durationSec * masterSampleRate))));
    } else if (chunk.kind === "sfx") {
      const decoded = decodeWavBufferToPcm(chunk.wavBuffer);
      masterSampleRate = decoded.sampleRate || masterSampleRate;
      parts.push(applyClickFreeEdgeFades(decoded.samples, decoded.sampleRate, 6));
    } else {
      const decoded = decodeWavBufferToPcm(chunk.wavBuffer);
      masterSampleRate = decoded.sampleRate || masterSampleRate;
      const subPieces = segmentChunkWithSilenceAndMute(
        decoded.samples,
        decoded.sampleRate,
        chunk.cues,
        shadowingMute
      );
      for (const sub of subPieces) {
        if (sub.kind === "silence") {
          parts.push(sub.samples);
        } else {
          const pauseAdjusted =
            extraPauseMs > 30
              ? adjustNaturalSentencePauses(sub.samples, decoded.sampleRate, extraPauseMs * 0.55)
              : sub.samples;
          const dspSamples = processPcmSpeedAndPitch(
            pauseAdjusted,
            decoded.sampleRate,
            globalSpeed,
            globalPitch
          );
          parts.push(applyClickFreeEdgeFades(dspSamples, decoded.sampleRate, 6));
        }
      }

      const next = chunks[index + 1];
      if (next && next.kind === "speech" && extraPauseMs > 0) {
        parts.push(new Int16Array(Math.round((extraPauseMs / 1000) * masterSampleRate)));
      }
    }
  });

  const totalLen = parts.reduce((sum, p) => sum + p.length, 0);
  const merged = new Int16Array(totalLen);
  let offset = 0;
  for (const p of parts) {
    merged.set(p, offset);
    offset += p.length;
  }

  const wavBuffer = encodePcmToWavBuffer(merged, masterSampleRate);
  return {
    wavBuffer,
    wavBlob: new Blob([wavBuffer], { type: "audio/wav" }),
    sampleRate: masterSampleRate,
    durationSec: masterSampleRate > 0 ? totalLen / masterSampleRate : 0,
    waveformPeaks: computeWaveformPeaks(merged, 96),
  };
}

/**
 * Applies 0-Token built-in or user-uploaded background music/ambient track with RMS auto-ducking.
 */
export function applyBackgroundMixToWav(
  inputWavBuffer: ArrayBuffer,
  options: {
    bgmId: AmbientBgmId;
    bgmVolume: number;
    autoDucking: boolean;
    customBgmSamples?: Float32Array | null;
  }
): { wavBuffer: ArrayBuffer; wavBlob: Blob; sampleRate: number; durationSec: number } {
  const decoded = decodeWavBufferToPcm(inputWavBuffer);
  const sr = decoded.sampleRate || 24000;

  if (options.bgmId === "none" || options.bgmVolume <= 0.001) {
    return {
      wavBuffer: inputWavBuffer,
      wavBlob: new Blob([inputWavBuffer], { type: "audio/wav" }),
      sampleRate: sr,
      durationSec: decoded.durationSec,
    };
  }

  let loopSamples: Float32Array | null = null;
  if (options.bgmId === "custom") {
    loopSamples = options.customBgmSamples || null;
  } else {
    loopSamples = generateBuiltinAmbientLoop(options.bgmId, sr);
  }

  if (!loopSamples || loopSamples.length === 0) {
    return {
      wavBuffer: inputWavBuffer,
      wavBlob: new Blob([inputWavBuffer], { type: "audio/wav" }),
      sampleRate: sr,
      durationSec: decoded.durationSec,
    };
  }

  const mixed = mixPcmWithBackgroundAndDucking(decoded.samples, sr, loopSamples, {
    bgmVolume: options.bgmVolume,
    autoDucking: options.autoDucking,
    duckingDepth: 0.72,
  });

  const wavBuffer = encodePcmToWavBuffer(mixed, sr);
  return {
    wavBuffer,
    wavBlob: new Blob([wavBuffer], { type: "audio/wav" }),
    sampleRate: sr,
    durationSec: mixed.length / sr,
  };
}

/**
 * Encodes a WAV ArrayBuffer into MP3 (320kbps or 192kbps) inside the Web Worker.
 * Always reports truthful `actualFormat` ("mp3" or "wav") if fallback occurs.
 */
export async function convertWavBufferToExportAsync(
  wavBuffer: ArrayBuffer,
  format: AudioExportFormat,
  mp3Kbps = 320
): Promise<{ blob: Blob; actualFormat: AudioExportFormat; didFallback: boolean }> {
  if (format === "wav") {
    return {
      blob: new Blob([wavBuffer], { type: "audio/wav" }),
      actualFormat: "wav",
      didFallback: false,
    };
  }

  const worker = getDspWorker();
  if (worker) {
    try {
      const id = ++requestCounter;
      const copy = wavBuffer.slice(0);
      const response = await new Promise<DspWorkerResponse>((resolve, reject) => {
        pendingResolvers.set(id, { resolve, reject });
        worker.postMessage(
          {
            id,
            type: "encode_mp3",
            wavBuffer: copy,
            kbps: mp3Kbps,
          },
          [copy]
        );
      });

      if (response.type === "encode_mp3_result") {
        return {
          blob: new Blob([response.buffer], { type: response.mimeType }),
          actualFormat: response.actualFormat,
          didFallback: response.didFallback,
        };
      }
    } catch (workerErr) {
      console.warn("Falling back to main-thread MP3 encoder:", workerErr);
    }
  }

  const decoded = decodeWavBufferToPcm(wavBuffer);
  const res = encodePcmToMp3Buffer(decoded.samples, decoded.sampleRate, mp3Kbps);
  return {
    blob: new Blob([res.buffer], { type: res.mimeType }),
    actualFormat: res.actualFormat,
    didFallback: res.didFallback,
  };
}

export function base64ToArrayBuffer(base64: string): ArrayBuffer {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(new ArrayBuffer(len));
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes.buffer;
}

export function sanitizeAudioFileName(
  inputName: string,
  extension = "mp3",
  fallback = "voxstage-siren-master"
): string {
  const trimmed = inputName
    .trim()
    .replace(/\.(wav|mp3|srt|lrc)$/i, "")
    .trim();
  const cleaned = trimmed
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const base = cleaned || fallback;
  return `${base}.${extension}`;
}

export function triggerBlobDownload(blob: Blob, customFileName: string, extension = "mp3") {
  const finalName = sanitizeAudioFileName(customFileName, extension);
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = finalName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export function formatTimecode(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00.0";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${tenths}`;
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) {
    return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
