import * as lamejs from "@breezystack/lamejs";

export interface DecodedWavPcm {
  sampleRate: number;
  samples: Int16Array;
  durationSec: number;
}

export interface RawChunkInput {
  kind: "speech" | "silence";
  sampleRate: number;
  durationSec: number;
  samples?: Int16Array;
  speakerGender?: "male" | "female" | "mixed";
}

export interface Mp3EncodeResult {
  buffer: ArrayBuffer;
  mimeType: "audio/mpeg" | "audio/wav";
  actualFormat: "mp3" | "wav";
  didFallback: boolean;
}

/**
 * Parses a standard 16-bit mono WAV ArrayBuffer and dynamically extracts
 * the actual sampleRate and raw Int16 PCM payload (safely skipping C2PA trailing chunks).
 */
export function decodeWavBufferToPcm(buffer: ArrayBuffer): DecodedWavPcm {
  const view = new DataView(buffer);
  let sampleRate = 24000;
  let dataOffset = 44;
  let dataByteLength = Math.max(0, buffer.byteLength - 44);

  if (buffer.byteLength >= 44 && view.getUint32(0, false) === 0x52494646) {
    let offset = 12;
    while (offset + 8 <= buffer.byteLength) {
      const chunkId = view.getUint32(offset, false);
      const chunkSize = view.getUint32(offset + 4, true);
      if (chunkId === 0x666d7420) {
        sampleRate = view.getUint32(offset + 12, true) || 24000;
      } else if (chunkId === 0x64617461) {
        dataOffset = offset + 8;
        dataByteLength = Math.min(chunkSize, buffer.byteLength - dataOffset);
        break;
      }
      offset += 8 + chunkSize + (chunkSize % 2);
    }
  } else {
    dataOffset = 0;
    dataByteLength = buffer.byteLength;
  }

  const sampleCount = Math.floor(dataByteLength / 2);
  const samples = new Int16Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = view.getInt16(dataOffset + i * 2, true);
  }

  return {
    sampleRate,
    samples,
    durationSec: sampleRate > 0 ? sampleCount / sampleRate : 0,
  };
}

/**
 * Extends ONLY true full-sentence/turn silence valleys (>= 420ms of pure silence, rms < 0.003)
 * with smooth 12ms cosine fade-out / fade-in transitions.
 * Never touches short comma pauses or natural breath sounds (~150-300ms), eliminating any
 * weird pauses or digital click/pop artifacts at commas!
 */
export function adjustNaturalSentencePauses(
  samples: Int16Array,
  sampleRate: number,
  extraPauseMs: number
): Int16Array {
  if (extraPauseMs <= 20 || samples.length < sampleRate * 1.0) {
    return samples;
  }

  const frameSize = Math.floor(sampleRate * 0.02); // 20ms analysis frames
  const minQuietFrames = 21; // >= 420ms true sentence/turn boundary (never matches ~150-280ms commas!)
  const rmsThreshold = 0.003; // Pure quiet floor (~ -50 dBFS), never cuts through breath sounds
  const extraSamples = Math.floor((extraPauseMs / 1000) * sampleRate);
  const fadeSamples = Math.min(Math.floor(sampleRate * 0.012), frameSize); // 12ms click-free fade

  const frameCount = Math.floor(samples.length / frameSize);
  const insertPoints: number[] = [];

  let quietRunStart = -1;
  for (let f = 0; f < frameCount; f++) {
    const start = f * frameSize;
    let sumSq = 0;
    for (let i = start; i < start + frameSize; i++) {
      const n = samples[i] / 32768;
      sumSq += n * n;
    }
    const rms = Math.sqrt(sumSq / frameSize);
    if (rms < rmsThreshold) {
      if (quietRunStart === -1) quietRunStart = f;
    } else {
      if (quietRunStart !== -1) {
        const quietLen = f - quietRunStart;
        // Skip leading/trailing silence and short comma pauses
        if (quietRunStart > 5 && f < frameCount - 5 && quietLen >= minQuietFrames) {
          const midFrame = quietRunStart + Math.floor(quietLen / 2);
          insertPoints.push(midFrame * frameSize);
        }
        quietRunStart = -1;
      }
    }
  }

  if (insertPoints.length === 0) {
    return samples;
  }

  const outLen = samples.length + insertPoints.length * extraSamples;
  const output = new Int16Array(outLen);
  let srcCursor = 0;
  let dstCursor = 0;

  for (const pt of insertPoints) {
    const segLen = pt - srcCursor;
    if (segLen > 0) {
      output.set(samples.subarray(srcCursor, pt), dstCursor);
      // Smooth 12ms fade-out into the inserted pause (prevents zero-crossing click)
      const fadeOutLen = Math.min(fadeSamples, segLen);
      for (let k = 0; k < fadeOutLen; k++) {
        const idx = dstCursor + segLen - fadeOutLen + k;
        const gain = 0.5 * (1 + Math.cos((Math.PI * (k + 1)) / fadeOutLen));
        output[idx] = Math.round(output[idx] * gain);
      }
      dstCursor += segLen;
    }

    dstCursor += extraSamples;
    srcCursor = pt;

    // Apply smooth 12ms fade-in on the start of the next copied segment
    const nextFadeLen = Math.min(fadeSamples, samples.length - srcCursor);
    if (nextFadeLen > 0) {
      for (let k = 0; k < nextFadeLen; k++) {
        const gain = 0.5 * (1 - Math.cos((Math.PI * k) / nextFadeLen));
        output[dstCursor + k] = Math.round(samples[srcCursor + k] * gain);
      }
      dstCursor += nextFadeLen;
      srcCursor += nextFadeLen;
    }
  }

  if (srcCursor < samples.length) {
    output.set(samples.subarray(srcCursor), dstCursor);
  }

  return output;
}

/**
 * Adaptive Drift-Free WSOLA (Waveform Similarity Overlap-Add) time stretcher.
 * - Uses drift-free nominal frame clock so final syllables are NEVER truncated.
 * - Dynamically scales windowSize when speedFactor > 1.35 so extreme settings (-6 st + 2.0x => 2.83x)
 *   NEVER skip over audio syllables!
 */
export function timeStretchPcm(samples: Int16Array, sampleRate: number, speedFactor: number): Int16Array {
  const clampedSpeed = Math.min(3.2, Math.max(0.32, speedFactor));
  if (Math.abs(clampedSpeed - 1.0) < 0.012 || samples.length < 1024) {
    return samples;
  }

  const baseWindow = Math.floor(sampleRate * 0.032); // 32ms
  const overlapSize = Math.floor(sampleRate * 0.011); // 11ms
  const searchRadius = Math.floor(sampleRate * 0.008); // 8ms

  // For high speeds (e.g. -6st + 2.0x), expand windowSize smoothly so synthesisHop * speed never jumps over whole syllables
  const synthesisHop =
    clampedSpeed > 1.4
      ? Math.max(Math.floor(sampleRate * 0.014), Math.floor((baseWindow - overlapSize) / Math.sqrt(clampedSpeed)))
      : baseWindow - overlapSize;
  const windowSize = synthesisHop + overlapSize;
  const exactAnalysisStep = synthesisHop * clampedSpeed;

  const maxFrames = Math.ceil(samples.length / exactAnalysisStep) + 12;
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

    // Equal-power / raised-cosine (Hann) crossfade eliminates amplitude dips at frame boundaries
    for (let k = 0; k < overlapSize; k++) {
      const fadeIn = 0.5 * (1 - Math.cos((Math.PI * k) / overlapSize));
      const fadeOut = 1 - fadeIn;
      outFloat[outPos + k] = outFloat[outPos + k] * fadeOut + samples[alignedIn + k] * fadeIn;
    }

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

  // Append any remaining tail samples so final syllables are 100% preserved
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
 * 2nd-order Butterworth Low-Pass anti-aliasing filter.
 * Prevents metallic aliasing on sibilants ("s", "x", "ch", "sh") when pitching up.
 */
function applyLowPassFilter(samples: Int16Array, sampleRate: number, cutoffHz: number): Float32Array {
  const out = new Float32Array(samples.length);
  const clampedCutoff = Math.min(sampleRate * 0.45, Math.max(1200, cutoffHz));
  const w0 = (2 * Math.PI * clampedCutoff) / sampleRate;
  const cosW0 = Math.cos(w0);
  const sinW0 = Math.sin(w0);
  const alpha = sinW0 / (2 * 0.70710678); // Q = 0.7071 (Butterworth)

  const b0 = (1 - cosW0) / 2;
  const b1 = 1 - cosW0;
  const b2 = (1 - cosW0) / 2;
  const a0 = 1 + alpha;
  const a1 = -2 * cosW0;
  const a2 = 1 - alpha;

  const nb0 = b0 / a0;
  const nb1 = b1 / a0;
  const nb2 = b2 / a0;
  const na1 = a1 / a0;
  const na2 = a2 / a0;

  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < samples.length; i++) {
    const x0 = samples[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1;
    x1 = x0;
    y2 = y1;
    y1 = y0;
  }
  return out;
}

/**
 * Cubic Hermite resampler with automatic anti-aliasing low-pass filter when pitching up (rateFactor > 1.02).
 * Significantly cleaner vocal clarity than naive linear interpolation.
 */
function resampleCubicWithAntiAlias(samples: Int16Array, sampleRate: number, rateFactor: number): Int16Array {
  if (Math.abs(rateFactor - 1.0) < 0.008 || samples.length < 4) {
    return samples;
  }

  // Apply Butterworth anti-aliasing filter when downsampling (pitching UP) to eliminate metallic sibilant harshness
  const source: ArrayLike<number> =
    rateFactor > 1.02
      ? applyLowPassFilter(samples, sampleRate, (sampleRate * 0.44) / rateFactor)
      : samples;

  const outLength = Math.max(1, Math.floor(samples.length / rateFactor));
  const result = new Int16Array(outLength);
  const maxIdx = samples.length - 1;

  for (let i = 0; i < outLength; i++) {
    const srcIdx = i * rateFactor;
    const i1 = Math.floor(srcIdx);
    const t = srcIdx - i1;

    const i0 = i1 > 0 ? i1 - 1 : 0;
    const i2 = i1 + 1 <= maxIdx ? i1 + 1 : maxIdx;
    const i3 = i1 + 2 <= maxIdx ? i1 + 2 : maxIdx;

    const y0 = source[i0];
    const y1 = source[i1];
    const y2 = source[i2];
    const y3 = source[i3];

    // Catmull-Rom / Cubic Hermite interpolation
    const c0 = y1;
    const c1 = 0.5 * (y2 - y0);
    const c2 = y0 - 2.5 * y1 + 2.0 * y2 - 0.5 * y3;
    const c3 = 0.5 * (y3 - y0) + 1.5 * (y1 - y2);

    const val = Math.round(((c3 * t + c2) * t + c1) * t + c0);
    result[i] = val > 32767 ? 32767 : val < -32768 ? -32768 : val;
  }

  return result;
}

/**
 * Independently shifts vocal pitch (-6 to +6 semitones) and speaking speed (0.5x to 2.0x)
 * with adaptive WSOLA + anti-aliased cubic resampling.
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

  if (Math.abs(clampedSpeed - 1.0) < 0.01 && Math.abs(clampedPitch) < 0.05) {
    return samples;
  }

  const wsolaSpeed = clampedSpeed / pitchRatio;
  const stretched = timeStretchPcm(samples, sampleRate, wsolaSpeed);
  return resampleCubicWithAntiAlias(stretched, sampleRate, pitchRatio);
}

/**
 * Computes normalized RMS waveform peaks for rendering the bioluminescent Siren audio spectrum.
 */
export function computeWaveformPeaks(samples: Int16Array, barCount = 96): number[] {
  const peaks: number[] = [];
  if (samples.length === 0) return peaks;
  const blockSize = Math.max(1, Math.floor(samples.length / barCount));
  for (let b = 0; b < barCount; b++) {
    const start = b * blockSize;
    const end = Math.min(samples.length, start + blockSize);
    let sumSq = 0;
    for (let i = start; i < end; i++) {
      const norm = samples[i] / 32768;
      sumSq += norm * norm;
    }
    const rms = Math.sqrt(sumSq / Math.max(1, end - start));
    peaks.push(Math.min(1, Math.max(0.06, rms * 3.4)));
  }
  return peaks;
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

/**
 * Encodes mono PCM samples into MP3 (returning truthful container format if fallback occurs,
 * fixing the bug where fallback WAV bytes were saved with a `.mp3` filename!).
 */
export function encodePcmToMp3Buffer(samples: Int16Array, sampleRate = 24000, kbps = 320): Mp3EncodeResult {
  try {
    const EncoderClass = (lamejs as any).Mp3Encoder || (lamejs as any).default?.Mp3Encoder;
    if (!EncoderClass) {
      throw new Error("Mp3Encoder class unavailable");
    }
    const mp3encoder = new EncoderClass(1, sampleRate, kbps);
    const sampleBlockSize = 1152;
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    // 150ms silent tail pad prevents MP3 frame-delay from clipping the last word
    const tailPadSamples = Math.floor(sampleRate * 0.15);
    const padded = new Int16Array(samples.length + tailPadSamples);
    padded.set(samples, 0);

    for (let i = 0; i < padded.length; i += sampleBlockSize) {
      const sampleChunk = padded.subarray(i, i + sampleBlockSize);
      const mp3buf = mp3encoder.encodeBuffer(sampleChunk);
      if (mp3buf && mp3buf.length > 0) {
        const copy = new Uint8Array(mp3buf);
        chunks.push(copy);
        totalBytes += copy.byteLength;
      }
    }
    const endBuf = mp3encoder.flush();
    if (endBuf && endBuf.length > 0) {
      const copy = new Uint8Array(endBuf);
      chunks.push(copy);
      totalBytes += copy.byteLength;
    }

    const out = new Uint8Array(new ArrayBuffer(totalBytes));
    let offset = 0;
    for (const c of chunks) {
      out.set(c, offset);
      offset += c.byteLength;
    }

    return {
      buffer: out.buffer as ArrayBuffer,
      mimeType: "audio/mpeg",
      actualFormat: "mp3",
      didFallback: false,
    };
  } catch (err) {
    console.warn("MP3 encoding fallback to WAV container:", err);
    return {
      buffer: encodePcmToWavBuffer(samples, sampleRate),
      mimeType: "audio/wav",
      actualFormat: "wav",
      didFallback: true,
    };
  }
}

function writeAscii(view: DataView, offset: number, str: string) {
  for (let i = 0; i < str.length; i++) {
    view.setUint8(offset + i, str.charCodeAt(i));
  }
}
