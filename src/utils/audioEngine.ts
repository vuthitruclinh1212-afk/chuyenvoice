import * as lamejs from "@breezystack/lamejs";
import { AudioExportFormat } from "../types/studio";

/**
 * Audio processing engine for Gemini 3.8 TTS WAV outputs (24kHz, 16-bit mono PCM).
 * Supports:
 * - Extracting raw PCM Int16 samples from base64 WAV clips
 * - Independent Pitch-Shifting (-6 to +6 semitones) and Speed Time-Stretching (0.5x to 2.0x)
 *   using WSOLA + Linear Resampling
 * - Merging multiple dialogue segments with configurable natural silence gaps into a single Master track
 * - Exporting as either High-Quality WAV (Lossless 24kHz 16-bit PCM) or MP3 (320kbps / 192kbps)
 */

export interface DecodedWavPcm {
  sampleRate: number;
  samples: Int16Array;
  durationSec: number;
}

export function base64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const binaryString = window.atob(base64);
  const len = binaryString.length;
  const bytes = new Uint8Array(new ArrayBuffer(len));
  for (let i = 0; i < len; i++) {
    bytes[i] = binaryString.charCodeAt(i);
  }
  return bytes;
}

export function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = "";
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const sub = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(sub));
  }
  return window.btoa(binary);
}

/**
 * Parses a standard 16-bit mono WAV buffer (returned by Gemini 3.8 TTS unary calls)
 * and extracts the sample rate and raw Int16 PCM payload.
 */
export function decodeWavBase64ToPcm(base64Wav: string): DecodedWavPcm {
  const bytes = base64ToUint8Array(base64Wav);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

  let sampleRate = 24000;
  let dataOffset = 44;
  let dataByteLength = Math.max(0, bytes.byteLength - 44);

  if (bytes.byteLength >= 44 && view.getUint32(0, false) === 0x52494646) {
    let offset = 12;
    while (offset + 8 <= bytes.byteLength) {
      const chunkId = view.getUint32(offset, false);
      const chunkSize = view.getUint32(offset + 4, true);
      if (chunkId === 0x666d7420) {
        sampleRate = view.getUint32(offset + 12, true) || 24000;
      } else if (chunkId === 0x64617461) {
        dataOffset = offset + 8;
        dataByteLength = Math.min(chunkSize, bytes.byteLength - dataOffset);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  } else {
    dataOffset = 0;
    dataByteLength = bytes.byteLength;
  }

  const sampleCount = Math.floor(dataByteLength / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = view.getInt16(dataOffset + i * 2, true);
  }

  return {
    sampleRate,
    samples,
    durationSec: sampleCount / sampleRate,
  };
}

/**
 * Pitch-preserving Time-Domain WSOLA (Waveform Similarity Overlap-Add) time stretcher.
 * Uses a drift-free nominal frame clock (`frameIndex * synthesisHop * clampedSpeed`)
 * so `inPos` NEVER drifts behind `outPos` and NEVER truncates the final words of the audio.
 */
export function timeStretchPcm(samples: Int16Array, sampleRate: number, speedFactor: number): Int16Array {
  const clampedSpeed = Math.min(3.0, Math.max(0.35, speedFactor));
  if (Math.abs(clampedSpeed - 1.0) < 0.015 || samples.length < 1024) {
    return samples;
  }

  const windowSize = Math.floor(sampleRate * 0.03); // 30ms
  const overlapSize = Math.floor(sampleRate * 0.01); // 10ms
  const searchRadius = Math.floor(sampleRate * 0.008); // 8ms
  const synthesisHop = windowSize - overlapSize;
  const exactAnalysisStep = synthesisHop * clampedSpeed;

  // Generous allocation to guarantee we never prematurely stop before reaching the very end of `samples`
  const maxFrames = Math.ceil(samples.length / exactAnalysisStep) + 8;
  const outCapacity = maxFrames * synthesisHop + windowSize * 4;
  const outFloat = new Float32Array(outCapacity);

  const firstLen = Math.min(windowSize, samples.length);
  for (let i = 0; i < firstLen; i++) {
    outFloat[i] = samples[i];
  }

  let outPos = synthesisHop;
  let frameIndex = 1;
  let lastConsumedInEnd = firstLen;

  while (outPos + windowSize < outCapacity) {
    // Drift-free nominal input position (floating-point locked to output timeline)
    const nominalInPos = Math.round(frameIndex * exactAnalysisStep);
    if (nominalInPos + overlapSize >= samples.length) {
      break;
    }

    let bestOffset = 0;
    let bestCorr = -Infinity;

    for (let delta = -searchRadius; delta <= searchRadius; delta += 2) {
      const candidateIn = nominalInPos + delta;
      if (candidateIn < 0 || candidateIn + overlapSize >= samples.length) continue;

      let corr = 0;
      for (let k = 0; k < overlapSize; k += 2) {
        corr += outFloat[outPos + k] * samples[candidateIn + k];
      }
      if (corr > bestCorr) {
        bestCorr = corr;
        bestOffset = delta;
      }
    }

    const alignedIn = Math.max(0, Math.min(samples.length - overlapSize, nominalInPos + bestOffset));

    // Smooth Hann/linear cross-fade over overlap region
    for (let k = 0; k < overlapSize; k++) {
      const fadeIn = k / overlapSize;
      const fadeOut = 1 - fadeIn;
      outFloat[outPos + k] = outFloat[outPos + k] * fadeOut + samples[alignedIn + k] * fadeIn;
    }

    // Copy non-overlapping portion up to end of input
    const copyEnd = Math.min(windowSize, samples.length - alignedIn);
    for (let k = overlapSize; k < copyEnd; k++) {
      outFloat[outPos + k] = samples[alignedIn + k];
    }

    lastConsumedInEnd = Math.max(lastConsumedInEnd, alignedIn + copyEnd);
    outPos += synthesisHop;
    frameIndex++;

    if (alignedIn + copyEnd >= samples.length) {
      break;
    }
  }

  // Append any remaining tail samples so the final syllables are 100% preserved
  if (lastConsumedInEnd < samples.length && outPos < outCapacity) {
    const remaining = Math.min(samples.length - lastConsumedInEnd, outCapacity - outPos);
    for (let i = 0; i < remaining; i++) {
      outFloat[outPos + i] = samples[lastConsumedInEnd + i];
    }
    outPos += remaining;
  }

  const finalLength = Math.min(outPos + overlapSize, outCapacity);
  const result = new Int16Array(finalLength);
  for (let i = 0; i < finalLength; i++) {
    const val = Math.round(outFloat[i]);
    result[i] = val > 32767 ? 32767 : val < -32768 ? -32768 : val;
  }

  return result;
}

/**
 * Resamples audio by `rateFactor` using linear interpolation.
 */
function resampleLinear(samples: Int16Array, rateFactor: number): Int16Array {
  if (Math.abs(rateFactor - 1.0) < 0.01 || samples.length < 2) {
    return samples;
  }
  const outLength = Math.max(1, Math.floor(samples.length / rateFactor));
  const result = new Int16Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * rateFactor;
    const idx0 = Math.floor(srcIdx);
    const idx1 = Math.min(samples.length - 1, idx0 + 1);
    const frac = srcIdx - idx0;
    const val = Math.round(samples[idx0] * (1 - frac) + samples[idx1] * frac);
    result[i] = val > 32767 ? 32767 : val < -32768 ? -32768 : val;
  }
  return result;
}

/**
 * Independently shifts vocal pitch (in semitones, -6 to +6) and speaking speed (0.5x to 2.0x).
 * Step 1: Time-stretch with WSOLA by (speed / pitchRatio)
 * Step 2: Resample by pitchRatio so pitch shifts by `pitchSemitones` while final speed equals `speed`.
 */
export function processPcmSpeedAndPitch(
  samples: Int16Array,
  sampleRate: number,
  speed = 1.0,
  pitchSemitones = 0
): Int16Array {
  const clampedSpeed = Math.min(2.0, Math.max(0.5, speed));
  const clampedPitch = Math.min(6, Math.max(-6, pitchSemitones));
  const pitchRatio = Math.pow(2, clampedPitch / 12);

  // Required WSOLA stretch factor before resampling
  const wsolaSpeed = clampedSpeed / pitchRatio;
  const stretched = timeStretchPcm(samples, sampleRate, wsolaSpeed);
  return resampleLinear(stretched, pitchRatio);
}

/**
 * Encodes an Int16Array of mono PCM samples into a standard RIFF WAV ArrayBuffer.
 */
export function encodePcmToWavBuffer(samples: Int16Array, sampleRate = 24000): ArrayBuffer {
  const numChannels = 1;
  const bitsPerSample = 16;
  const byteRate = (sampleRate * numChannels * bitsPerSample) / 8;
  const blockAlign = (numChannels * bitsPerSample) / 8;
  const dataByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + dataByteLength);
  const view = new DataView(buffer);

  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, "WAVE");

  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, byteRate, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, bitsPerSample, true);

  writeAscii(view, 36, "data");
  view.setUint32(40, dataByteLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    view.setInt16(offset, samples[i], true);
  }

  return buffer;
}

export function encodePcmToWavBlob(samples: Int16Array, sampleRate = 24000): Blob {
  const buffer = encodePcmToWavBuffer(samples, sampleRate);
  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Encodes an Int16Array of mono PCM samples into an MP3 Blob using @breezystack/lamejs.
 */
export function encodePcmToMp3Blob(samples: Int16Array, sampleRate = 24000, kbps = 320): Blob {
  try {
    const EncoderClass = (lamejs as any).Mp3Encoder || (lamejs as any).default?.Mp3Encoder;
    if (!EncoderClass) {
      throw new Error("Mp3Encoder class unavailable");
    }
    const mp3encoder = new EncoderClass(1, sampleRate, kbps);
    const sampleBlockSize = 1152;
    const mp3Data: BlobPart[] = [];

    // Append 150ms silent tail so MP3 encoder frame-delay never clips the final syllable
    const tailPadSamples = Math.floor(sampleRate * 0.15);
    const padded = new Int16Array(samples.length + tailPadSamples);
    padded.set(samples, 0);

    for (let i = 0; i < padded.length; i += sampleBlockSize) {
      const sampleChunk = padded.subarray(i, i + sampleBlockSize);
      const mp3buf = mp3encoder.encodeBuffer(sampleChunk);
      if (mp3buf && mp3buf.length > 0) {
        mp3Data.push(new Uint8Array(mp3buf).buffer as ArrayBuffer);
      }
    }
    const endBuf = mp3encoder.flush();
    if (endBuf && endBuf.length > 0) {
      mp3Data.push(new Uint8Array(endBuf).buffer as ArrayBuffer);
    }

    return new Blob(mp3Data, { type: "audio/mpeg" });
  } catch (err) {
    console.warn("MP3 encoding fallback to WAV container:", err);
    return encodePcmToWavBlob(samples, sampleRate);
  }
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}

/**
 * Builds a single segment audio Blob (WAV or MP3) with custom speed and pitch applied.
 */
export function buildSegmentAudioWithDSP(
  base64Wav: string,
  segmentSpeed = 1.0,
  segmentPitch = 0,
  globalSpeed = 1.0,
  globalPitch = 0,
  format: AudioExportFormat = "wav",
  mp3Kbps = 320
): { blob: Blob; durationSec: number } {
  const decoded = decodeWavBase64ToPcm(base64Wav);
  const effectiveSpeed = Math.min(2.0, Math.max(0.5, segmentSpeed * globalSpeed));
  const effectivePitch = Math.min(6, Math.max(-6, segmentPitch + globalPitch));
  const processed = processPcmSpeedAndPitch(decoded.samples, decoded.sampleRate, effectiveSpeed, effectivePitch);
  const blob =
    format === "mp3"
      ? encodePcmToMp3Blob(processed, decoded.sampleRate, mp3Kbps)
      : encodePcmToWavBlob(processed, decoded.sampleRate);
  return {
    blob,
    durationSec: processed.length / decoded.sampleRate,
  };
}

/**
 * Merges an array of synthesized segments into a single Master track,
 * applying each segment's custom speaking speed + pitch + natural silence pauses between lines.
 */
export function mergeSegmentsToMasterAudio(
  items: { audioBase64: string; speed: number; pitch: number }[],
  globalSpeed = 1.0,
  globalPitch = 0,
  pauseBetweenMs = 350
): { wavBlob: Blob; wavBase64: string; samples: Int16Array; durationSec: number; waveformPeaks: number[] } {
  const sampleRate = 24000;
  const pauseSampleCount = Math.max(0, Math.floor((pauseBetweenMs / 1000) * sampleRate));
  const chunks: Int16Array[] = [];

  items.forEach((item, index) => {
    const decoded = decodeWavBase64ToPcm(item.audioBase64);
    const effectiveSpeed = Math.min(2.0, Math.max(0.5, item.speed * globalSpeed));
    const effectivePitch = Math.min(6, Math.max(-6, (item.pitch || 0) + globalPitch));
    const processed = processPcmSpeedAndPitch(decoded.samples, decoded.sampleRate, effectiveSpeed, effectivePitch);
    chunks.push(processed);

    if (index < items.length - 1 && pauseSampleCount > 0) {
      chunks.push(new Int16Array(pauseSampleCount));
    }
  });

  const totalLength = chunks.reduce((acc, c) => acc + c.length, 0);
  const merged = new Int16Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }

  const barCount = 64;
  const waveformPeaks: number[] = [];
  if (totalLength > 0) {
    const blockSize = Math.max(1, Math.floor(totalLength / barCount));
    for (let b = 0; b < barCount; b++) {
      const start = b * blockSize;
      const end = Math.min(totalLength, start + blockSize);
      let sumSq = 0;
      for (let i = start; i < end; i++) {
        const norm = merged[i] / 32768;
        sumSq += norm * norm;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      waveformPeaks.push(Math.min(1, Math.max(0.08, rms * 3.2)));
    }
  }

  const wavBuffer = encodePcmToWavBuffer(merged, sampleRate);
  const wavBlob = new Blob([wavBuffer], { type: "audio/wav" });
  const wavBase64 = arrayBufferToBase64(wavBuffer);

  return {
    wavBlob,
    wavBase64,
    samples: merged,
    durationSec: totalLength / sampleRate,
    waveformPeaks,
  };
}

/**
 * Converts a stored WAV Base64 string into either a WAV Blob or High-Quality MP3 Blob for downloading.
 */
export function convertWavBase64ToExportBlob(
  wavBase64: string,
  format: AudioExportFormat,
  mp3Kbps = 320
): Blob {
  if (format === "wav") {
    const bytes = base64ToUint8Array(wavBase64);
    return new Blob([bytes], { type: "audio/wav" });
  }
  const decoded = decodeWavBase64ToPcm(wavBase64);
  return encodePcmToMp3Blob(decoded.samples, decoded.sampleRate, mp3Kbps);
}

/**
 * Sanitizes a user-provided filename and ensures it ends with .wav or .mp3
 */
export function sanitizeAudioFileName(
  inputName: string,
  format: AudioExportFormat = "wav",
  fallback = "long-tieng-ai"
): string {
  const trimmed = inputName
    .trim()
    .replace(/\.(wav|mp3)$/i, "")
    .trim();
  const cleaned = trimmed
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  const base = cleaned || fallback;
  return `${base}.${format}`;
}

/**
 * Triggers a browser file download for a Blob with a custom filename and format extension.
 */
export function triggerBlobDownload(blob: Blob, customFileName: string, format: AudioExportFormat = "wav") {
  const finalName = sanitizeAudioFileName(customFileName, format);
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
