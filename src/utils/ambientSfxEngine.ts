import type { AmbientBgmId, BuiltinSfxId } from "../types/studio";
import { encodePcmToWavBuffer } from "./audioDspCore";

export interface BuiltinSfxMeta {
  id: BuiltinSfxId;
  label: string;
  tag: string;
  durationSec: number;
  description: string;
}

export const BUILTIN_SFX_LIBRARY: BuiltinSfxMeta[] = [
  {
    id: "door_open",
    label: "Mở cửa",
    tag: "[Mở cửa]",
    durationSec: 1.05,
    description: "Tiếng tách khóa và cánh cửa gỗ mở nhẹ (0 Token)",
  },
  {
    id: "page_turn",
    label: "Lật sách",
    tag: "[Lật sách]",
    durationSec: 0.72,
    description: "Tiếng giấy sột soạt lật sang trang mới (0 Token)",
  },
  {
    id: "bell",
    label: "Chuông",
    tag: "[Chuông]",
    durationSec: 1.45,
    description: "Tiếng chuông đồng ngân thanh nhẹ nhàng (0 Token)",
  },
  {
    id: "applause",
    label: "Vỗ tay",
    tag: "[Vỗ tay]",
    durationSec: 2.1,
    description: "Tiếng vỗ tay khán phòng lan tỏa tự nhiên (0 Token)",
  },
];

export interface AmbientBgmMeta {
  id: AmbientBgmId;
  label: string;
  description: string;
}

export const AMBIENT_BGM_LIBRARY: AmbientBgmMeta[] = [
  {
    id: "none",
    label: "Không nhạc nền",
    description: "Chỉ giữ giọng đọc gốc và hiệu ứng âm học.",
  },
  {
    id: "soft_music",
    label: "Nhạc nền nhẹ (0 Token)",
    description: "Hợp âm Ambient ấm dịu tích hợp sẵn, tự giảm âm khi giọng cất lên.",
  },
  {
    id: "rain",
    label: "Tiếng mưa rơi (0 Token)",
    description: "Mưa đêm êm dịu tích hợp sẵn, tự động nhường dải thoại.",
  },
  {
    id: "ocean",
    label: "Tiếng sóng biển (0 Token)",
    description: "Sóng biển dạt dào theo nhịp thở tự nhiên, không tốn API.",
  },
  {
    id: "custom",
    label: "Tải file âm thanh riêng...",
    description: "Dùng file MP3/WAV/OGG cá nhân từ máy bạn làm nhạc nền.",
  },
];

function createSeededRand(seedInit: number) {
  let s = seedInit % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function normalizeFloatToInt16(buf: Float32Array, peakTarget = 0.85): Int16Array {
  let maxAbs = 0;
  for (let i = 0; i < buf.length; i++) {
    const a = Math.abs(buf[i]);
    if (a > maxAbs) maxAbs = a;
  }
  const scale = maxAbs > 1e-6 ? peakTarget / maxAbs : 1;
  const out = new Int16Array(buf.length);
  for (let i = 0; i < buf.length; i++) {
    const v = Math.max(-1, Math.min(1, buf[i] * scale));
    out[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
  }
  return out;
}

/**
 * Generates crisp, realistic 0-Token procedural Sound Effects in PCM (24kHz mono).
 * Zero external network dependencies, zero API calls!
 */
export function generateBuiltinSfxPcm(sfxId: BuiltinSfxId, sampleRate = 24000): Int16Array {
  const rand = createSeededRand(
    sfxId === "door_open" ? 104729 : sfxId === "page_turn" ? 224737 : sfxId === "bell" ? 350377 : 479909
  );

  if (sfxId === "door_open") {
    const dur = 1.05;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);

    // 1) Metallic latch click at 0.04s - 0.14s
    const latchStart = Math.floor(sampleRate * 0.04);
    for (let i = latchStart; i < Math.min(len, latchStart + Math.floor(sampleRate * 0.1)); i++) {
      const t = (i - latchStart) / sampleRate;
      const env = Math.exp(-t * 58);
      const metal =
        Math.sin(2 * Math.PI * 1180 * t) * 0.5 +
        Math.sin(2 * Math.PI * 2460 * t) * 0.3 +
        (rand() * 2 - 1) * 0.35;
      out[i] += metal * env * 0.85;
    }

    // 2) Wooden door sweep/creak 0.16s - 0.88s (low filtered friction + soft modal resonance)
    const creakStart = Math.floor(sampleRate * 0.16);
    const creakEnd = Math.floor(sampleRate * 0.88);
    let lp = 0;
    let phase1 = 0;
    let phase2 = 0;
    for (let i = creakStart; i < Math.min(len, creakEnd); i++) {
      const u = (i - creakStart) / (creakEnd - creakStart);
      const env = Math.sin(Math.PI * u) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 5.2 * u));
      const baseHz = 148 + 72 * Math.sin(Math.PI * 1.3 * u);
      phase1 += (2 * Math.PI * baseHz) / sampleRate;
      phase2 += (2 * Math.PI * (baseHz * 1.97)) / sampleRate;
      const pulse = Math.tanh(Math.sin(phase1) * 2.4) * 0.5 + Math.sin(phase2) * 0.25;
      const noise = rand() * 2 - 1;
      lp = lp * 0.86 + noise * 0.14;
      out[i] += (pulse * 0.38 + lp * 0.52) * env;
    }

    // 3) Soft wooden settle thud near 0.9s
    const thudStart = Math.floor(sampleRate * 0.88);
    for (let i = thudStart; i < len; i++) {
      const t = (i - thudStart) / sampleRate;
      const env = Math.exp(-t * 24);
      out[i] += Math.sin(2 * Math.PI * 92 * t) * env * 0.35;
    }

    return normalizeFloatToInt16(out, 0.72);
  }

  if (sfxId === "page_turn") {
    const dur = 0.72;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);

    // Paper rustle: 2 overlapping bandpassed sweeps (lift + settle)
    let lp1 = 0;
    let lp2 = 0;
    let hpPrev = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const liftEnv = Math.exp(-Math.pow((t - 0.18) / 0.085, 2));
      const flipEnv = Math.exp(-Math.pow((t - 0.38) / 0.11, 2)) * 1.15;
      const settleEnv = Math.exp(-Math.pow((t - 0.55) / 0.06, 2)) * 0.45;
      const totalEnv = liftEnv + flipEnv + settleEnv;

      const white = rand() * 2 - 1;
      // Highpass then gentle lowpass -> crisp paper crispness around 2kHz - 5.5kHz
      const hp = white - hpPrev * 0.82;
      hpPrev = white;
      lp1 = lp1 * 0.55 + hp * 0.45;
      lp2 = lp2 * 0.42 + lp1 * 0.58;
      // Crisp micro-creases
      const flutter = 0.75 + 0.25 * Math.sin(2 * Math.PI * 34 * t);
      out[i] = lp2 * totalEnv * flutter;
    }
    return normalizeFloatToInt16(out, 0.68);
  }

  if (sfxId === "bell") {
    const dur = 1.45;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    const baseHz = 784; // G5 bright bronze chime
    const partials = [
      { ratio: 1.0, amp: 0.65, decay: 2.2 },
      { ratio: 2.0, amp: 0.4, decay: 3.1 },
      { ratio: 2.756, amp: 0.28, decay: 4.0 },
      { ratio: 4.07, amp: 0.18, decay: 5.5 },
      { ratio: 5.4, amp: 0.1, decay: 7.8 },
    ];
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const attack = Math.min(1, t / 0.004);
      let sample = 0;
      for (const p of partials) {
        sample += Math.sin(2 * Math.PI * (baseHz * p.ratio) * t) * p.amp * Math.exp(-t * p.decay);
      }
      // Subtle fade-out at very end
      const tailFade = i > len - sampleRate * 0.08 ? (len - i) / (sampleRate * 0.08) : 1;
      out[i] = sample * attack * tailFade;
    }
    return normalizeFloatToInt16(out, 0.72);
  }

  // "applause"
  const dur = 2.1;
  const len = Math.floor(sampleRate * dur);
  const out = new Float32Array(len);

  // Crowd applause bed envelope
  let pink0 = 0,
    pink1 = 0,
    pink2 = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const swell = Math.min(1, t / 0.28) * (t > 1.35 ? Math.max(0, 1 - (t - 1.35) / 0.75) : 1);
    const w = rand() * 2 - 1;
    pink0 = 0.98 * pink0 + w * 0.15;
    pink1 = 0.9 * pink1 + w * 0.35;
    pink2 = 0.65 * pink2 + w * 0.55;
    out[i] = (pink1 + pink2 - pink0 * 0.4) * 0.28 * swell;
  }

  // Individual rhythmic clap transients layered across the crowd
  const clapCount = 46;
  for (let c = 0; c < clapCount; c++) {
    const centerSec = 0.08 + (c / clapCount) * 1.48 + (rand() - 0.5) * 0.06;
    const centerIdx = Math.floor(centerSec * sampleRate);
    const clapLen = Math.floor(sampleRate * 0.048);
    const clapAmp = 0.28 + rand() * 0.42;
    const toneHz = 620 + rand() * 580;
    let bp = 0;
    for (let k = 0; k < clapLen; k++) {
      const idx = centerIdx + k;
      if (idx < 0 || idx >= len) continue;
      const dt = k / sampleRate;
      const env = Math.exp(-dt * 85);
      const body = (rand() * 2 - 1) * 0.75 + Math.sin(2 * Math.PI * toneHz * dt) * 0.25;
      bp = bp * 0.45 + body * 0.55;
      out[idx] += bp * env * clapAmp;
    }
  }

  return normalizeFloatToInt16(out, 0.75);
}

const sfxWavCache = new Map<BuiltinSfxId, ArrayBuffer>();

export function getBuiltinSfxWavBuffer(sfxId: BuiltinSfxId, sampleRate = 24000): ArrayBuffer {
  if (sampleRate === 24000) {
    const hit = sfxWavCache.get(sfxId);
    if (hit) return hit.slice(0);
  }
  const pcm = generateBuiltinSfxPcm(sfxId, sampleRate);
  const wav = encodePcmToWavBuffer(pcm, sampleRate);
  if (sampleRate === 24000) {
    sfxWavCache.set(sfxId, wav);
  }
  return wav.slice(0);
}

/**
 * Generates a seamlessly loopable 12-second 24kHz mono Float32 buffer for built-in 0-Token BGM tracks.
 */
export function generateBuiltinAmbientLoop(
  bgmId: Exclude<AmbientBgmId, "none" | "custom">,
  sampleRate = 24000
): Float32Array {
  const durSec = 12;
  const len = Math.floor(sampleRate * durSec);
  const out = new Float32Array(len);
  const rand = createSeededRand(bgmId === "soft_music" ? 8011 : bgmId === "rain" ? 8022 : 8033);

  if (bgmId === "soft_music") {
    // 4 warm ambient electric-piano / pad chords (3s each: Cadd9, Fmaj7, Am7, G6)
    const chords = [
      [261.63, 329.63, 392.0, 587.33],
      [174.61, 261.63, 349.23, 440.0],
      [220.0, 261.63, 329.63, 392.0],
      [196.0, 246.94, 293.66, 329.63],
    ];
    const chordSamples = Math.floor(len / chords.length);
    for (let c = 0; c < chords.length; c++) {
      const start = c * chordSamples;
      const freqs = chords[c];
      for (let i = 0; i < chordSamples; i++) {
        const t = i / sampleRate;
        const u = i / chordSamples;
        const env = Math.min(1, u / 0.14) * Math.min(1, (1 - u) / 0.18);
        let sum = 0;
        for (let fIdx = 0; fIdx < freqs.length; fIdx++) {
          const hz = freqs[fIdx];
          // Soft Rhodes-like fundamental + gentle 2nd harmonic shimmer
          sum += Math.sin(2 * Math.PI * hz * t) * 0.28 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.05;
        }
        const idx = start + i;
        if (idx < len) out[idx] = sum * env * 0.35;
      }
    }
    return out;
  }

  if (bgmId === "rain") {
    // Warm pink/brown rainfall bed + soft micro droplet ticks
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      lp = 0;
    for (let i = 0; i < len; i++) {
      const white = rand() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.09;
      b1 = 0.96 * b1 + white * 0.24;
      b2 = 0.65 * b2 + white * 0.42;
      const pink = (b0 + b1 + b2) * 0.22;
      lp = lp * 0.72 + pink * 0.28;
      out[i] = lp * 0.7;
    }
    // Soft sparse rain droplets
    for (let d = 0; d < 180; d++) {
      const pos = Math.floor(rand() * (len - 400));
      const freq = 900 + rand() * 1900;
      const amp = 0.04 + rand() * 0.08;
      for (let k = 0; k < 280; k++) {
        const dt = k / sampleRate;
        out[pos + k] += Math.sin(2 * Math.PI * freq * dt) * Math.exp(-dt * 120) * amp;
      }
    }
    // 150ms crossfade wrap for seamless loop
    const seam = Math.floor(sampleRate * 0.15);
    for (let k = 0; k < seam; k++) {
      const alpha = k / seam;
      out[k] = out[k] * alpha + out[len - seam + k] * (1 - alpha);
    }
    return out;
  }

  // "ocean": 2 rhythmic ocean surf waves over 12s (6s cycle each)
  let brown = 0;
  let pink = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const white = rand() * 2 - 1;
    brown = brown * 0.97 + white * 0.03;
    pink = pink * 0.88 + white * 0.12;
    const wave1 = 0.35 + 0.65 * Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 6), 1.6);
    const foamMod = 0.25 + 0.75 * Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * (t - 0.6)) / 6), 2.4);
    out[i] = brown * 2.2 * wave1 + pink * 0.28 * foamMod;
  }
  const seam = Math.floor(sampleRate * 0.25);
  for (let k = 0; k < seam; k++) {
    const alpha = k / seam;
    out[k] = out[k] * alpha + out[len - seam + k] * (1 - alpha);
  }
  return out;
}

/**
 * Decodes an uploaded user audio file (MP3/WAV/OGG/M4A) into mono Float32 PCM resampled to targetSampleRate.
 */
export async function decodeUploadedAudioToMonoFloat(
  file: File,
  targetSampleRate = 24000
): Promise<{ samples: Float32Array; durationSec: number; name: string }> {
  const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
  const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
  if (!AudioCtx || !OfflineCtx) {
    throw new Error("Trình duyệt không hỗ trợ giải mã tệp âm thanh.");
  }

  const arrayBuffer = await file.arrayBuffer();
  const ctx = new AudioCtx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    await ctx.close().catch(() => {});
  }

  const targetLen = Math.max(1, Math.round(decoded.duration * targetSampleRate));
  const offline = new OfflineCtx(1, targetLen, targetSampleRate);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start(0);
  const rendered = await offline.startRendering();
  const channel = rendered.getChannelData(0);

  return {
    samples: new Float32Array(channel),
    durationSec: decoded.duration,
    name: file.name,
  };
}
