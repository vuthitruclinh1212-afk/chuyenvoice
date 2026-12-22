import * as lamejs from "@breezystack/lamejs";
import type { ShadowingMuteMode, SubtitleCue } from "../types/studio";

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
  cues?: SubtitleCue[];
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

export function isCueMutedForMode(
  cue: Pick<SubtitleCue, "gender" | "isTitle">,
  muteMode: ShadowingMuteMode
): boolean {
  if (muteMode === "off" || cue.isTitle) return false;
  if (muteMode === "mute_male" && cue.gender === "male") return true;
  if (muteMode === "mute_female" && cue.gender === "female") return true;
  return false;
}

interface VoiceAcousticSignature {
  medianF0: number | null;
  meanHf: number | null;
  voicedCount: number;
}

interface SilenceValley {
  startSample: number;
  endSample: number;
  centerSample: number;
  activeSpeechSec: number;
  durationSec: number;
  minRms: number;
  leftSig: VoiceAcousticSignature | null;
  rightSig: VoiceAcousticSignature | null;
}

export interface SegmentedChunkPiece {
  kind: "speech" | "silence";
  samples: Int16Array;
}

export function computeLinguisticTurnWeight(turn: {
  text: string;
  isTitle?: boolean;
  gender?: "male" | "female";
}): number {
  const txt = (turn.text || "").trim();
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

  if (turn.isTitle) {
    units = units * 1.1 + 1.5;
  }
  if (turn.gender === "male") {
    units *= 1.04;
  } else if (turn.gender === "female") {
    units *= 0.97;
  }
  return Math.max(4, units);
}

function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function extractVoiceSignature(
  samples: Int16Array,
  sampleRate: number,
  anchorSample: number,
  direction: -1 | 1,
  minVoicedRms: number
): VoiceAcousticSignature {
  const win = Math.max(64, Math.floor(sampleRate * 0.025)); // 25ms
  const hop = Math.max(32, Math.floor(sampleRate * 0.0125)); // 12.5ms
  const maxScanSamples = Math.floor(sampleRate * 1.2);
  const minLag = Math.max(4, Math.floor(sampleRate / 330));
  const maxLag = Math.min(win - 8, Math.floor(sampleRate / 68));

  const f0Samples: number[] = [];
  const hfValues: number[] = [];
  let silentStreak = 0;

  for (let offset = 0; offset + win <= maxScanSamples; offset += hop) {
    const start =
      direction === -1
        ? anchorSample - offset - win
        : anchorSample + offset;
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
      if (hfValues.length >= 6) {
        silentStreak++;
        if (silentStreak >= 24) break; // >300ms pause => stop before bleeding into earlier turn
      }
      continue;
    }
    silentStreak = 0;

    if (sumSq > 1e-8) {
      hfValues.push(diffSq / sumSq);
    }

    // Coarse-step normalized autocorrelation for F0 (male ~90-155Hz vs female ~175-270Hz)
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
          const normCorr = denom > 1e-8 ? r / denom : 0;
          if (normCorr > bestCorr) {
            bestCorr = normCorr;
            bestLag = lag;
          }
        }
        if (bestLag > 0 && bestCorr >= 0.45) {
          f0Samples.push(sampleRate / bestLag);
        }
      }
    }
  }

  return {
    medianF0: computeMedian(f0Samples),
    meanHf:
      hfValues.length > 0
        ? hfValues.reduce((a, b) => a + b, 0) / hfValues.length
        : null,
    voicedCount: hfValues.length,
  };
}

function computeSpeakerShiftMetrics(
  left: VoiceAcousticSignature | null,
  right: VoiceAcousticSignature | null
): { shiftScore: number; f0OctaveDiff: number | null } {
  if (!left || !right || left.voicedCount < 3 || right.voicedCount < 3) {
    return { shiftScore: 0, f0OctaveDiff: null };
  }

  let f0OctaveDiff: number | null = null;
  let score = 0;

  if (left.medianF0 && right.medianF0 && left.medianF0 > 0 && right.medianF0 > 0) {
    f0OctaveDiff = Math.abs(Math.log2(right.medianF0 / left.medianF0));
    score += Math.min(1.25, f0OctaveDiff * 1.45);
  }

  if (left.meanHf !== null && right.meanHf !== null) {
    const hfLogDiff = Math.abs(
      Math.log((right.meanHf + 0.012) / (left.meanHf + 0.012))
    );
    score += Math.min(0.65, hfLogDiff * 0.4);
  }

  return { shiftScore: score, f0OctaveDiff };
}

/**
 * Finds the optimal monotonic turn boundaries in a speech PCM buffer using:
 * 1) Adaptive short-time RMS valley extraction with breath-bridge merging & silent-core centering
 * 2) Tiered valley preference (separating >=220ms/450ms pauses from micro consonant dips)
 * 3) Voice F0 + spectral speaker-shift acoustics across boundaries
 * 4) Soft Huber distance + linguistic duration prior in monotonic DP alignment
 */
export function snapCueBoundariesToPcm(
  samples: Int16Array,
  sampleRate: number,
  cues: SubtitleCue[]
): number[] {
  const boundaryCount = Math.max(0, cues.length - 1);
  if (boundaryCount === 0 || samples.length === 0) return [];

  const totalSec = samples.length / sampleRate;
  const firstCueStart = cues[0].startSec;
  const lastCueEnd = cues[cues.length - 1].endSec;
  const cueSpan = Math.max(0.05, lastCueEnd - firstCueStart);

  // Account for the 150ms trailing silence pad added by the TTS API when mapping chunk-local cues
  const trailingPadGap = totalSec - cueSpan;
  const effectiveSpeechSpanSec =
    trailingPadGap > 0.03 && trailingPadGap <= 0.45 ? cueSpan : totalSec;
  const timeScale = effectiveSpeechSpanSec / cueSpan;

  const cueEstSamples: number[] = [];
  for (let b = 0; b < boundaryCount; b++) {
    const relSec = Math.max(0, cues[b + 1].startSec - firstCueStart) * timeScale;
    const sampleIdx = Math.round(Math.min(totalSec, relSec) * sampleRate);
    cueEstSamples.push(Math.max(0, Math.min(samples.length, sampleIdx)));
  }

  // Step 1: Compute short-time RMS envelope (20ms window, 10ms hop)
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

  const voicedRmsList: number[] = [];
  for (let f = 0; f < frameCount; f++) {
    if (rmsArr[f] > 0.005) voicedRmsList.push(rmsArr[f]);
  }
  voicedRmsList.sort((a, b) => a - b);
  const p50Voiced =
    voicedRmsList.length > 0
      ? voicedRmsList[Math.floor(voicedRmsList.length * 0.5)]
      : 0.04;
  const quietThreshold = Math.max(0.007, Math.min(0.022, p50Voiced * 0.23));
  const minVoicedRms = Math.max(0.012, p50Voiced * 0.36);

  // Step 2: Extract raw quiet runs (>= 30ms), merge micro breath glitches (<= 30ms)
  interface RawRun {
    startFrame: number;
    endFrame: number;
  }
  const rawRuns: RawRun[] = [];
  let runStart = -1;
  for (let f = 0; f < frameCount; f++) {
    if (rmsArr[f] <= quietThreshold) {
      if (runStart === -1) runStart = f;
    } else if (runStart !== -1) {
      if (f - runStart >= 3) {
        rawRuns.push({ startFrame: runStart, endFrame: f });
      }
      runStart = -1;
    }
  }
  if (runStart !== -1 && frameCount - runStart >= 3) {
    rawRuns.push({ startFrame: runStart, endFrame: frameCount });
  }

  const mergedRuns: RawRun[] = [];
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

  // Step 3: Build Active-Speech-Only cumulative timeline (strips edge silences & >=120ms pauses)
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
  const totalActiveSec = rawTotalActive > 0.1 ? rawTotalActive : effectiveSpeechSpanSec;

  const sampleToActiveSec = (sampleIdx: number): number => {
    if (rawTotalActive <= 0.1) {
      return (sampleIdx / Math.max(1, samples.length)) * totalActiveSec;
    }
    const fIdx = Math.max(0, Math.min(frameCount, Math.round(sampleIdx / hop)));
    return cumActiveSec[fIdx];
  };

  const activeSecToSample = (targetActive: number): number => {
    if (rawTotalActive <= 0.1) {
      return Math.max(
        0,
        Math.min(samples.length, Math.round((targetActive / totalActiveSec) * samples.length))
      );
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
  const allValleys: SilenceValley[] = [];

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
    const coreMidFrame =
      coreCount > 0 ? coreSum / coreCount : (run.startFrame + run.endFrame) / 2;

    const startSample = run.startFrame * hop;
    const endSample = Math.min(samples.length, run.endFrame * hop + win);
    const rawCenter = Math.round(coreMidFrame * hop + win * 0.5);
    const innerPad = Math.min(
      Math.floor((endSample - startSample) * 0.25),
      Math.floor(sampleRate * 0.02)
    );
    const centerSample = Math.max(
      startSample + innerPad,
      Math.min(endSample - innerPad, rawCenter)
    );

    allValleys.push({
      startSample,
      endSample,
      centerSample,
      activeSpeechSec: sampleToActiveSec(centerSample),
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

  // Check if incoming cues ALREADY sit cleanly inside true valleys (e.g. pre-snapped by server API)
  let alignedCueHits = 0;
  for (let b = 0; b < boundaryCount; b++) {
    const est = cueEstSamples[b];
    const hasNearbyValley = valleys.some(
      (v) => v.durationSec >= 0.2 && Math.abs(v.centerSample - est) <= sampleRate * 0.16
    );
    if (hasNearbyValley) alignedCueHits++;
  }
  const cuesPreAligned = alignedCueHits >= Math.ceil(boundaryCount * 0.65);

  const lingWeights = cues.map((c) => computeLinguisticTurnWeight(c));
  const totalLingWeight = lingWeights.reduce((a, b) => a + b, 0) || 1;
  const lingTurnActiveSec = lingWeights.map((w) => (w / totalLingWeight) * totalActiveSec);
  const lingEstActiveSec: number[] = [];
  let accLing = 0;
  for (let b = 0; b < boundaryCount; b++) {
    accLing += lingTurnActiveSec[b];
    lingEstActiveSec.push(accLing);
  }

  const cueEstActiveSec = cueEstSamples.map((s) => sampleToActiveSec(s));
  const estActiveSec: number[] = [];
  const expectedTurnActiveSec: number[] = [];
  for (let b = 0; b < boundaryCount; b++) {
    estActiveSec.push(
      cuesPreAligned
        ? cueEstActiveSec[b]
        : cueEstActiveSec[b] * 0.35 + lingEstActiveSec[b] * 0.65
    );
  }
  for (let i = 0; i < cues.length; i++) {
    if (cuesPreAligned) {
      const startAct = i === 0 ? 0 : cueEstActiveSec[i - 1];
      const endAct = i === cues.length - 1 ? totalActiveSec : cueEstActiveSec[i];
      expectedTurnActiveSec.push(Math.max(0.15, endAct - startAct));
    } else {
      expectedTurnActiveSec.push(lingTurnActiveSec[i]);
    }
  }

  // Compute speaker acoustic signatures lazily only on candidate valleys
  const needsSpeakerAcoustics = cues.some(
    (c, idx) =>
      idx < cues.length - 1 &&
      (c.gender !== cues[idx + 1].gender ||
        (c.voiceName && cues[idx + 1].voiceName && c.voiceName !== cues[idx + 1].voiceName) ||
        c.characterKey !== cues[idx + 1].characterKey)
  );
  if (needsSpeakerAcoustics) {
    for (const val of valleys) {
      if (val.durationSec >= 0.12) {
        val.leftSig = extractVoiceSignature(samples, sampleRate, val.startSample, -1, minVoicedRms);
        val.rightSig = extractVoiceSignature(samples, sampleRate, val.endSample, 1, minVoicedRms);
      }
    }
  }

  const snappedBoundaries = new Array<number>(boundaryCount);
  const maxActiveDriftSec = cuesPreAligned
    ? Math.max(1.2, totalActiveSec * 0.14)
    : Math.max(1.8, Math.min(5.5, totalActiveSec * 0.28));

  const findLocalQuietDip = (est: number, minBound: number, maxBound: number): number => {
    const radius = Math.floor(sampleRate * 0.85);
    const searchStart = Math.max(minBound, est - radius);
    const searchEnd = Math.min(maxBound, est + radius);
    const fStart = Math.max(0, Math.floor(searchStart / hop));
    const fEnd = Math.min(frameCount - 1, Math.floor(searchEnd / hop));
    let bestFrame = Math.max(fStart, Math.min(fEnd, Math.round(est / hop)));
    let bestCost = Infinity;

    for (let f = fStart; f <= fEnd; f++) {
      const distSec = Math.abs(f * hop - est) / sampleRate;
      const cost = rmsArr[f] * 3.5 + distSec * 0.06;
      if (cost < bestCost) {
        bestCost = cost;
        bestFrame = f;
      }
    }
    return Math.max(minBound, Math.min(maxBound, bestFrame * hop + Math.floor(win / 2)));
  };

  if (valleys.length >= boundaryCount) {
    const V = valleys.length;
    const B = boundaryCount;
    const INF = 1e12;
    const dp: number[][] = Array.from({ length: B }, () => new Array<number>(V).fill(INF));
    const prevIdx: number[][] = Array.from({ length: B }, () => new Array<number>(V).fill(-1));

    const scoreValley = (b: number, v: number): number => {
      const val = valleys[v];
      const activeDistSec = Math.abs(val.activeSpeechSec - estActiveSec[b]);
      const driftScale = cuesPreAligned ? 2.4 : 1.35;

      let distCost: number;
      if (activeDistSec <= 1.0) {
        distCost = activeDistSec * driftScale;
      } else if (activeDistSec <= maxActiveDriftSec) {
        distCost = 1.0 * driftScale + (activeDistSec - 1.0) * (driftScale * 1.9);
      } else {
        distCost =
          1.0 * driftScale +
          (maxActiveDriftSec - 1.0) * (driftScale * 1.9) +
          (activeDistSec - maxActiveDriftSec) * 4.6;
      }

      let durTerm = 0;
      if (val.durationSec < 0.22) {
        durTerm = 2.2;
      } else if (val.durationSec < 0.45) {
        durTerm = -(val.durationSec * 1.2);
      } else if (val.durationSec < 0.85) {
        durTerm = -(0.54 + (val.durationSec - 0.45) * 2.2);
      } else {
        durTerm = -(1.42 + Math.min(1.4, val.durationSec - 0.85) * 1.8);
      }

      if ((cues[b].postSilenceSec || 0) > 0) {
        if (val.durationSec >= 1.25) durTerm -= 1.8;
        else if (val.durationSec >= 0.75) durTerm -= 0.9;
      }

      const depthPenalty = val.minRms * 12.0;

      let speakerTerm = 0;
      const curCue = cues[b];
      const nextCue = cues[b + 1];
      const genderChanged = curCue.gender !== nextCue.gender;
      const voiceChanged =
        Boolean(curCue.voiceName && nextCue.voiceName && curCue.voiceName !== nextCue.voiceName) ||
        curCue.characterKey !== nextCue.characterKey;

      if (genderChanged || voiceChanged) {
        const { shiftScore, f0OctaveDiff } = computeSpeakerShiftMetrics(val.leftSig, val.rightSig);
        if (genderChanged) {
          speakerTerm -= shiftScore * 3.8;
          if (f0OctaveDiff !== null && f0OctaveDiff < 0.22) {
            speakerTerm += 2.4;
          }
        } else {
          speakerTerm -= shiftScore * 1.25;
        }
      }

      return distCost + depthPenalty + durTerm + speakerTerm;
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
          const candidate = dp[b - 1][pv] + unary + spanCost;
          if (candidate < bestScore) {
            bestScore = candidate;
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
      let curV = bestEndV;
      for (let b = B - 1; b >= 0; b--) {
        snappedBoundaries[b] = valleys[curV].centerSample;
        curV = prevIdx[b][curV];
      }
      return snappedBoundaries;
    }
  }

  let prevPos = 0;
  for (let b = 0; b < boundaryCount; b++) {
    const minPos = prevPos + Math.floor(sampleRate * 0.12);
    const maxPos = Math.max(
      minPos,
      samples.length - (boundaryCount - b) * Math.floor(sampleRate * 0.15)
    );
    const estSample = activeSecToSample(estActiveSec[b]);
    const est = Math.max(minPos, Math.min(maxPos, estSample));
    let matched = -1;
    let bestScore = Infinity;
    for (const val of valleys) {
      if (val.centerSample < minPos || val.centerSample > maxPos) continue;
      const distSec = Math.abs(val.activeSpeechSec - estActiveSec[b]);
      if (distSec > 3.0) continue;
      const score = distSec * 1.4 - Math.min(1.5, val.durationSec) * 1.2;
      if (score < bestScore) {
        bestScore = score;
        matched = val.centerSample;
      }
    }
    const chosen = matched !== -1 ? matched : findLocalQuietDip(est, minPos, maxPos);
    snappedBoundaries[b] = chosen;
    prevPos = chosen;
  }

  return snappedBoundaries;
}

/**
 * Splits a single-API-call speech chunk at `[Nghỉ Xs]` turn boundaries AND applies zero-token
 * shadowing muting cleanly with raised-cosine fades, keeping explicit `[Nghỉ Xs]` gaps at
 * exact user-requested seconds while leaving unpaused speech turns completely seamless.
 */
export function segmentChunkWithSilenceAndMute(
  samples: Int16Array,
  sampleRate: number,
  cues: SubtitleCue[] | undefined,
  muteMode: ShadowingMuteMode
): SegmentedChunkPiece[] {
  if (samples.length === 0 || !cues || cues.length === 0) {
    return [{ kind: "speech", samples }];
  }

  const mutedFlags = cues.map((c) => isCueMutedForMode(c, muteMode));
  const anyMuted = mutedFlags.some(Boolean);
  const anyPostSilence = cues.some((c) => (c.postSilenceSec || 0) > 0);

  if (!anyMuted && !anyPostSilence) {
    return [{ kind: "speech", samples }];
  }

  const snappedBoundaries = snapCueBoundariesToPcm(samples, sampleRate, cues);
  const fadeSamples = Math.max(32, Math.floor(sampleRate * 0.016));
  const result: SegmentedChunkPiece[] = [];

  let sliceStartSample = 0;
  let mutedSpansInSlice: { start: number; end: number }[] = [];

  const emitSpeechSlice = (
    sliceEndSample: number,
    fadeLeftEdge: boolean,
    fadeRightEdge: boolean
  ) => {
    const len = sliceEndSample - sliceStartSample;
    if (len <= 0) return;
    const out = new Int16Array(samples.subarray(sliceStartSample, sliceEndSample));

    if (fadeLeftEdge) {
      const fIn = Math.min(fadeSamples, out.length);
      for (let k = 0; k < fIn; k++) {
        const gain = 0.5 * (1 - Math.cos((Math.PI * k) / fIn));
        out[k] = Math.round(out[k] * gain);
      }
    }
    if (fadeRightEdge) {
      const fOut = Math.min(fadeSamples, out.length);
      for (let k = 0; k < fOut; k++) {
        const idx = out.length - fOut + k;
        const gain = 0.5 * (1 + Math.cos((Math.PI * (k + 1)) / fOut));
        out[idx] = Math.round(out[idx] * gain);
      }
    }

    for (const m of mutedSpansInSlice) {
      const localStart = Math.max(0, m.start - sliceStartSample);
      const localEnd = Math.min(out.length, m.end - sliceStartSample);
      if (localEnd <= localStart) continue;

      if (localStart > 0) {
        const fOut = Math.min(fadeSamples, localStart);
        for (let k = 0; k < fOut; k++) {
          const idx = localStart - fOut + k;
          const gain = 0.5 * (1 + Math.cos((Math.PI * (k + 1)) / fOut));
          out[idx] = Math.round(out[idx] * gain);
        }
      }
      out.fill(0, localStart, localEnd);
      if (localEnd < out.length) {
        const fIn = Math.min(fadeSamples, out.length - localEnd);
        for (let k = 0; k < fIn; k++) {
          const idx = localEnd + k;
          const gain = 0.5 * (1 - Math.cos((Math.PI * k) / fIn));
          out[idx] = Math.round(out[idx] * gain);
        }
      }
    }

    result.push({ kind: "speech", samples: out });
  };

  let prevWasSilence = false;
  for (let i = 0; i < cues.length; i++) {
    const spanStart = i === 0 ? 0 : snappedBoundaries[i - 1];
    const spanEnd = i === cues.length - 1 ? samples.length : snappedBoundaries[i];

    if (mutedFlags[i] && spanEnd > spanStart) {
      mutedSpansInSlice.push({ start: spanStart, end: spanEnd });
    }

    const postSec = cues[i].postSilenceSec || 0;
    if (postSec > 0) {
      emitSpeechSlice(spanEnd, prevWasSilence, true);
      result.push({
        kind: "silence",
        samples: new Int16Array(Math.max(0, Math.round(postSec * sampleRate))),
      });
      sliceStartSample = spanEnd;
      mutedSpansInSlice = [];
      prevWasSilence = true;
    }
  }

  if (sliceStartSample < samples.length) {
    emitSpeechSlice(samples.length, prevWasSilence, false);
  }

  return result;
}

/**
 * Applies 100% client-side, ZERO-TOKEN shadowing mute to an already-synthesized speech chunk.
 */
export function applyShadowingMuteToPcm(
  samples: Int16Array,
  sampleRate: number,
  cues: SubtitleCue[] | undefined,
  muteMode: ShadowingMuteMode
): Int16Array {
  if (muteMode === "off" || samples.length === 0 || !cues || cues.length === 0) {
    return samples;
  }
  const mutedFlags = cues.map((c) => isCueMutedForMode(c, muteMode));
  if (!mutedFlags.some(Boolean)) return samples;
  if (mutedFlags.every(Boolean)) return new Int16Array(samples.length);

  const snappedBoundaries = snapCueBoundariesToPcm(samples, sampleRate, cues);
  const output = new Int16Array(samples);
  const fadeSamples = Math.max(32, Math.floor(sampleRate * 0.018));

  for (let i = 0; i < cues.length; i++) {
    if (!mutedFlags[i]) continue;
    const spanStart = i === 0 ? 0 : snappedBoundaries[i - 1];
    const spanEnd = i === cues.length - 1 ? output.length : snappedBoundaries[i];
    if (spanEnd <= spanStart) continue;

    if (spanStart > 0) {
      const fOutLen = Math.min(fadeSamples, spanStart);
      for (let k = 0; k < fOutLen; k++) {
        const idx = spanStart - fOutLen + k;
        const gain = 0.5 * (1 + Math.cos((Math.PI * (k + 1)) / fOutLen));
        output[idx] = Math.round(output[idx] * gain);
      }
    }
    output.fill(0, spanStart, spanEnd);
    if (spanEnd < output.length) {
      const fInLen = Math.min(fadeSamples, output.length - spanEnd);
      for (let k = 0; k < fInLen; k++) {
        const idx = spanEnd + k;
        const gain = 0.5 * (1 - Math.cos((Math.PI * k) / fInLen));
        output[idx] = Math.round(output[idx] * gain);
      }
    }
  }

  return output;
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

/**
 * Applies smooth micro raised-cosine edge fade-in / fade-out (default 6ms) so concatenated
 * speech chunks never produce audible clicks or pops at splice seams.
 */
export function applyClickFreeEdgeFades(samples: Int16Array, sampleRate: number, fadeMs = 6): Int16Array {
  if (samples.length < 32) return samples;
  const fadeSamples = Math.min(Math.floor(samples.length / 4), Math.max(8, Math.floor((sampleRate * fadeMs) / 1000)));
  const out = new Int16Array(samples);
  for (let k = 0; k < fadeSamples; k++) {
    const gIn = 0.5 * (1 - Math.cos((Math.PI * k) / fadeSamples));
    out[k] = Math.round(out[k] * gIn);
    const tailIdx = out.length - fadeSamples + k;
    const gOut = 0.5 * (1 + Math.cos((Math.PI * (k + 1)) / fadeSamples));
    out[tailIdx] = Math.round(out[tailIdx] * gOut);
  }
  return out;
}

/**
 * Mixes mono 16-bit speech PCM with a background ambient/music Float32 loop,
 * using RMS voice envelope sidechain auto-ducking (smooth attack & release) + soft limiter.
 */
export function mixPcmWithBackgroundAndDucking(
  voiceSamples: Int16Array,
  sampleRate: number,
  bgmLoopFloat: Float32Array,
  options: {
    bgmVolume: number; // 0..1 (typically 0.15 - 0.45)
    autoDucking: boolean;
    duckingDepth?: number; // 0..0.92 (how much to reduce BGM when speech is active, e.g. 0.72 => stays at 28%)
  }
): Int16Array {
  if (voiceSamples.length === 0 || bgmLoopFloat.length === 0 || options.bgmVolume <= 0.001) {
    return voiceSamples;
  }

  const len = voiceSamples.length;
  const out = new Int16Array(len);
  const bgmBaseGain = Math.max(0, Math.min(1.0, options.bgmVolume));
  const duckDepth = Math.max(0, Math.min(0.92, options.duckingDepth ?? 0.72));

  // Compute 20ms RMS speech envelope for smooth auto-ducking
  const win = Math.max(64, Math.floor(sampleRate * 0.02));
  const hop = Math.max(32, Math.floor(sampleRate * 0.01));
  const frameCount = Math.max(1, Math.ceil(len / hop));
  const speechActive = new Float32Array(frameCount);

  if (options.autoDucking) {
    for (let f = 0; f < frameCount; f++) {
      const start = f * hop;
      const end = Math.min(len, start + win);
      let sumSq = 0;
      for (let i = start; i < end; i++) {
        const s = voiceSamples[i] / 32768;
        sumSq += s * s;
      }
      const rms = Math.sqrt(sumSq / Math.max(1, end - start));
      speechActive[f] = rms > 0.016 ? 1 : rms > 0.007 ? (rms - 0.007) / 0.009 : 0;
    }
  }

  // Smooth attack/release gain envelope per sample
  const attackCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.04)); // ~40ms duck down
  const releaseCoeff = Math.exp(-1 / Math.max(1, sampleRate * 0.38)); // ~380ms swell back
  let duckGain = 1.0;

  for (let i = 0; i < len; i++) {
    let targetDuckGain = 1.0;
    if (options.autoDucking) {
      const fIdx = Math.min(frameCount - 1, Math.floor(i / hop));
      targetDuckGain = 1.0 - speechActive[fIdx] * duckDepth;
    }
    const coeff = targetDuckGain < duckGain ? attackCoeff : releaseCoeff;
    duckGain = coeff * duckGain + (1 - coeff) * targetDuckGain;

    const voiceFloat = voiceSamples[i] / 32768;
    const bgmFloat = bgmLoopFloat[i % bgmLoopFloat.length] * bgmBaseGain * duckGain;
    let mixed = voiceFloat + bgmFloat;

    // Gentle soft-clipping limiter above 0.92
    if (Math.abs(mixed) > 0.92) {
      mixed = Math.sign(mixed) * (0.92 + 0.08 * Math.tanh((Math.abs(mixed) - 0.92) * 4));
    }
    const s16 = mixed < 0 ? Math.round(mixed * 32768) : Math.round(mixed * 32767);
    out[i] = Math.max(-32768, Math.min(32767, s16));
  }

  return out;
}

/**
 * Assembles a 15m / 30m / 60m continuous Passive Listening WAV Blob using zero-copy Blob slice references
 * (never allocates a monolithic 170MB buffer in RAM!).
 */
export function buildPassiveLoopWavBlob(
  sourceWavBuffer: ArrayBuffer,
  targetDurationSec: number,
  interLoopGapSec = 2.0
): {
  wavBlob: Blob;
  actualDurationSec: number;
  repeatCount: number;
  sampleRate: number;
} {
  const decoded = decodeWavBufferToPcm(sourceWavBuffer);
  const sr = decoded.sampleRate || 24000;
  const cycleSamples = applyClickFreeEdgeFades(decoded.samples, sr, 10);
  const cycleBytes = new Uint8Array(
    cycleSamples.buffer.slice(cycleSamples.byteOffset, cycleSamples.byteOffset + cycleSamples.byteLength)
  ).buffer as ArrayBuffer;

  const gapSampleCount = Math.max(0, Math.round(interLoopGapSec * sr));
  const gapBytes = gapSampleCount > 0 ? new ArrayBuffer(gapSampleCount * 2) : null;

  const oneCycleTotalSamples = cycleSamples.length + gapSampleCount;
  const targetTotalSamples = Math.max(cycleSamples.length, Math.round(targetDurationSec * sr));
  const repeatCount = Math.max(1, Math.round(targetTotalSamples / Math.max(1, oneCycleTotalSamples)));

  const parts: BlobPart[] = [];
  let totalDataSamples = 0;

  for (let r = 0; r < repeatCount; r++) {
    parts.push(cycleBytes);
    totalDataSamples += cycleSamples.length;
    if (gapBytes && r < repeatCount - 1) {
      parts.push(gapBytes);
      totalDataSamples += gapSampleCount;
    }
  }

  const dataByteLength = totalDataSamples * 2;
  const headerBuffer = new ArrayBuffer(44);
  const view = new DataView(headerBuffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataByteLength, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sr, true);
  view.setUint32(28, sr * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataByteLength, true);

  return {
    wavBlob: new Blob([headerBuffer, ...parts], { type: "audio/wav" }),
    actualDurationSec: totalDataSamples / sr,
    repeatCount,
    sampleRate: sr,
  };
}

export interface MultiTrackMixClipInput {
  lane: "dialogue" | "sfx" | "bgm";
  startSec: number;
  trimStartSec: number;
  trimEndSec: number;
  crossfadeSec: number;
  gain: number;
  wavBuffer: ArrayBuffer;
}

/**
 * Renders multi-track timeline clips (with drag positions, head/tail trims, raised-cosine overlap crossfades,
 * and automatic BGM ducking when dialogue plays) into a single mastered WAV ArrayBuffer.
 */
export function renderMultiTrackMixdown(
  clips: MultiTrackMixClipInput[],
  targetSampleRate = 24000,
  autoDuckBgm = true
): { wavBuffer: ArrayBuffer; durationSec: number; waveformPeaks: number[] } {
  if (clips.length === 0) {
    const empty = new Int16Array(Math.floor(targetSampleRate * 0.5));
    return {
      wavBuffer: encodePcmToWavBuffer(empty, targetSampleRate),
      durationSec: 0.5,
      waveformPeaks: [],
    };
  }

  let maxEndSec = 0.5;
  const decodedClips = clips.map((clip) => {
    const decoded = decodeWavBufferToPcm(clip.wavBuffer);
    const sr = decoded.sampleRate || targetSampleRate;
    const trimStartSample = Math.max(0, Math.min(decoded.samples.length, Math.round(clip.trimStartSec * sr)));
    const trimEndSample = Math.max(0, Math.min(decoded.samples.length - trimStartSample, Math.round(clip.trimEndSec * sr)));
    const usableEnd = Math.max(trimStartSample + 1, decoded.samples.length - trimEndSample);
    const slice = decoded.samples.subarray(trimStartSample, usableEnd);
    const dur = slice.length / sr;
    const clipEnd = Math.max(0, clip.startSec) + dur;
    if (clipEnd > maxEndSec) maxEndSec = clipEnd;
    return { clip, slice, sr };
  });

  const totalSamples = Math.max(1, Math.ceil(maxEndSec * targetSampleRate));
  const dialogueFloat = new Float32Array(totalSamples);
  const bgmFloat = new Float32Array(totalSamples);

  for (const item of decodedClips) {
    const { clip, slice, sr } = item;
    const startIdx = Math.max(0, Math.round(clip.startSec * targetSampleRate));
    const ratio = sr / targetSampleRate;
    const outLen = Math.max(1, Math.floor(slice.length / ratio));
    const fadeSamples = Math.min(
      Math.floor(outLen / 2),
      Math.max(Math.floor(targetSampleRate * 0.008), Math.round(clip.crossfadeSec * targetSampleRate))
    );

    const targetArr = clip.lane === "bgm" ? bgmFloat : dialogueFloat;

    for (let k = 0; k < outLen; k++) {
      const dst = startIdx + k;
      if (dst >= totalSamples) break;
      const srcPos = Math.min(slice.length - 1, Math.floor(k * ratio));
      let env = 1.0;
      if (fadeSamples > 0) {
        if (k < fadeSamples) {
          env *= 0.5 * (1 - Math.cos((Math.PI * k) / fadeSamples));
        } else if (k >= outLen - fadeSamples) {
          const rem = outLen - 1 - k;
          env *= 0.5 * (1 - Math.cos((Math.PI * rem) / fadeSamples));
        }
      }
      targetArr[dst] += (slice[srcPos] / 32768) * clip.gain * env;
    }
  }

  // Convert dialogueFloat to Int16 so we can reuse auto-ducking envelope if BGM clips exist
  const dialogueInt16 = new Int16Array(totalSamples);
  for (let i = 0; i < totalSamples; i++) {
    const v = Math.max(-1, Math.min(1, dialogueFloat[i]));
    dialogueInt16[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
  }

  const hasBgm = clips.some((c) => c.lane === "bgm");
  const finalPcm = hasBgm
    ? mixPcmWithBackgroundAndDucking(dialogueInt16, targetSampleRate, bgmFloat, {
        bgmVolume: 1.0,
        autoDucking: autoDuckBgm,
        duckingDepth: 0.68,
      })
    : dialogueInt16;

  return {
    wavBuffer: encodePcmToWavBuffer(finalPcm, targetSampleRate),
    durationSec: totalSamples / targetSampleRate,
    waveformPeaks: computeWaveformPeaks(finalPcm, 96),
  };
}

