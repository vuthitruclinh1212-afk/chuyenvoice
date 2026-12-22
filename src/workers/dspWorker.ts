import {
  adjustNaturalSentencePauses,
  applyClickFreeEdgeFades,
  computeWaveformPeaks,
  decodeWavBufferToPcm,
  encodePcmToMp3Buffer,
  encodePcmToWavBuffer,
  processPcmSpeedAndPitch,
  segmentChunkWithSilenceAndMute,
} from "../utils/audioDspCore";
import type { ShadowingMuteMode, SubtitleCue } from "../types/studio";

export interface DspMasterRequest {
  id: number;
  type: "process_master";
  wavBuffers: {
    kind: "speech" | "silence" | "sfx";
    durationSec: number;
    wavBuffer?: ArrayBuffer;
    cues?: SubtitleCue[];
  }[];
  globalSpeed: number;
  globalPitch: number;
  pauseBetweenMs: number;
  shadowingMute?: ShadowingMuteMode;
}

export interface DspEncodeMp3Request {
  id: number;
  type: "encode_mp3";
  wavBuffer: ArrayBuffer;
  kbps: number;
}

export type DspWorkerRequest = DspMasterRequest | DspEncodeMp3Request;

export interface DspMasterResponse {
  id: number;
  type: "process_master_result";
  wavBuffer: ArrayBuffer;
  sampleRate: number;
  durationSec: number;
  waveformPeaks: number[];
}

export interface DspEncodeMp3Response {
  id: number;
  type: "encode_mp3_result";
  buffer: ArrayBuffer;
  mimeType: "audio/mpeg" | "audio/wav";
  actualFormat: "mp3" | "wav";
  didFallback: boolean;
}

export interface DspErrorResponse {
  id: number;
  type: "error";
  error: string;
}

export type DspWorkerResponse = DspMasterResponse | DspEncodeMp3Response | DspErrorResponse;

self.onmessage = (event: MessageEvent<DspWorkerRequest>) => {
  const msg = event.data;
  try {
    if (msg.type === "process_master") {
      let masterSampleRate = 24000;
      const decodedChunks: {
        kind: "speech" | "silence" | "sfx";
        samples: Int16Array;
        sampleRate: number;
        cues?: SubtitleCue[];
      }[] = [];

      for (const item of msg.wavBuffers) {
        if ((item.kind === "speech" || item.kind === "sfx") && item.wavBuffer) {
          const decoded = decodeWavBufferToPcm(item.wavBuffer);
          masterSampleRate = decoded.sampleRate || masterSampleRate;
          decodedChunks.push({
            kind: item.kind,
            samples: decoded.samples,
            sampleRate: decoded.sampleRate,
            cues: item.cues,
          });
        } else {
          const silentLen = Math.max(0, Math.round(item.durationSec * masterSampleRate));
          decodedChunks.push({
            kind: "silence",
            samples: new Int16Array(silentLen),
            sampleRate: masterSampleRate,
          });
        }
      }

      const processedParts: Int16Array[] = [];
      const extraPauseMs = Math.max(0, Math.min(1500, msg.pauseBetweenMs || 0));
      const interChunkPauseSamples = Math.round((extraPauseMs / 1000) * masterSampleRate);
      const muteMode: ShadowingMuteMode = msg.shadowingMute || "off";

      decodedChunks.forEach((chunk, index) => {
        if (chunk.kind === "silence") {
          processedParts.push(chunk.samples);
        } else if (chunk.kind === "sfx") {
          // Preserve built-in SFX natural pitch/speed with smooth edges
          processedParts.push(applyClickFreeEdgeFades(chunk.samples, chunk.sampleRate, 6));
        } else {
          const subPieces = segmentChunkWithSilenceAndMute(
            chunk.samples,
            chunk.sampleRate,
            chunk.cues,
            muteMode
          );
          for (const sub of subPieces) {
            if (sub.kind === "silence") {
              processedParts.push(sub.samples);
            } else {
              const pauseAdjusted =
                extraPauseMs > 30
                  ? adjustNaturalSentencePauses(sub.samples, chunk.sampleRate, extraPauseMs * 0.55)
                  : sub.samples;
              const dspSamples = processPcmSpeedAndPitch(
                pauseAdjusted,
                chunk.sampleRate,
                msg.globalSpeed,
                msg.globalPitch
              );
              processedParts.push(applyClickFreeEdgeFades(dspSamples, chunk.sampleRate, 6));
            }
          }

          const next = decodedChunks[index + 1];
          if (next && next.kind === "speech" && extraPauseMs > 0) {
            processedParts.push(new Int16Array(interChunkPauseSamples));
          }
        }
      });

      const totalLength = processedParts.reduce((sum, arr) => sum + arr.length, 0);
      const merged = new Int16Array(totalLength);
      let offset = 0;
      for (const part of processedParts) {
        merged.set(part, offset);
        offset += part.length;
      }

      const waveformPeaks = computeWaveformPeaks(merged, 96);
      const wavBuffer = encodePcmToWavBuffer(merged, masterSampleRate);

      const response: DspMasterResponse = {
        id: msg.id,
        type: "process_master_result",
        wavBuffer,
        sampleRate: masterSampleRate,
        durationSec: masterSampleRate > 0 ? totalLength / masterSampleRate : 0,
        waveformPeaks,
      };
      (self as unknown as Worker).postMessage(response, [wavBuffer]);
      return;
    }

    if (msg.type === "encode_mp3") {
      const decoded = decodeWavBufferToPcm(msg.wavBuffer);
      const encoded = encodePcmToMp3Buffer(decoded.samples, decoded.sampleRate, msg.kbps);
      const response: DspEncodeMp3Response = {
        id: msg.id,
        type: "encode_mp3_result",
        buffer: encoded.buffer,
        mimeType: encoded.mimeType,
        actualFormat: encoded.actualFormat,
        didFallback: encoded.didFallback,
      };
      (self as unknown as Worker).postMessage(response, [encoded.buffer]);
      return;
    }
  } catch (err: any) {
    const errorRes: DspErrorResponse = {
      id: msg.id,
      type: "error",
      error: err?.message || "DSP worker processing error",
    };
    (self as unknown as Worker).postMessage(errorRes);
  }
};
