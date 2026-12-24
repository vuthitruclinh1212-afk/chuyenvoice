import { ACOUSTIC_PRESET_DEFAULTS, type AcousticFineTune, type AcousticPresetId } from "../types/studio";
import { encodePcmToWavBuffer } from "./audioDspCore";

/**
 * Generates a realistic procedural impulse response for spatial reverb presets
 * (Story Hall, Grand Cathedral, Siren Cavern, Theater Stage, Underwater Dream, Station PA)
 * — 0 KB external audio assets, 0 API tokens!
 */
function createProceduralImpulse(
  ctx: BaseAudioContext,
  options: {
    durationSec: number;
    decay: number;
    damping?: number; // 0 (bright) to 0.92 (dark)
    preDelaySec?: number;
    seed?: number;
  }
): AudioBuffer {
  const { durationSec, decay, damping = 0.62, preDelaySec = 0, seed: initSeed = 133742 } = options;
  const sampleRate = ctx.sampleRate;
  const preDelaySamples = Math.floor(sampleRate * preDelaySec);
  const length = Math.max(128, Math.floor(sampleRate * durationSec) + preDelaySamples);
  const impulse = ctx.createBuffer(1, length, sampleRate);
  const data = impulse.getChannelData(0);

  let seed = initSeed;
  let lastVal = 0;
  const decayLen = Math.max(1, length - preDelaySamples);

  for (let i = preDelaySamples; i < length; i++) {
    seed = (seed * 16807) % 2147483647;
    const white = (seed / 2147483647) * 2 - 1;
    lastVal = lastVal * damping + white * (1 - damping);
    const t = (i - preDelaySamples) / decayLen;
    // Smooth attack fade-in over first 8ms to avoid harsh metallic slap
    const attack = Math.min(1, (i - preDelaySamples) / Math.max(1, sampleRate * 0.008));
    const env = Math.pow(1 - t, decay) * attack;
    data[i] = lastVal * env;
  }

  return impulse;
}

/**
 * Creates a deterministic low-level filtered noise buffer for analog tape hiss or radio static.
 */
function createSubtleNoiseBuffer(
  ctx: BaseAudioContext,
  totalSamples: number,
  color: "pink" | "white",
  seedInit = 918273
): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.max(1, totalSamples), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let seed = seedInit;
  let b0 = 0,
    b1 = 0,
    b2 = 0;

  for (let i = 0; i < data.length; i++) {
    seed = (seed * 16807) % 2147483647;
    const white = (seed / 2147483647) * 2 - 1;
    if (color === "pink") {
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.12;
    } else {
      data[i] = white * 0.35;
    }
  }
  return buf;
}

/**
 * Generates an asymmetric soft-saturation or gritty overdrive transfer curve for WaveShaperNode.
 */
function createSaturationCurve(amount: number, mode: "warm" | "grit" = "grit"): Float32Array<ArrayBuffer> {
  const samples = 512;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    if (mode === "warm") {
      // Smooth tanh-like analog tube / magnetic tape saturation
      curve[i] = Math.tanh(x * (1 + amount * 0.15)) / Math.tanh(1 + amount * 0.15);
    } else {
      // Classic radio/telephone/horn overdrive curve
      curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
    }
  }
  return curve;
}

function getExtraTailSeconds(preset: AcousticPresetId, fineTune?: AcousticFineTune): number {
  let base = 0;
  switch (preset) {
    case "cathedral_echo":
      base = 1.6;
      break;
    case "abyss_cave":
      base = 1.35;
      break;
    case "station_pa":
      base = 1.1;
      break;
    case "underwater_dream":
      base = 0.95;
      break;
    case "story_hall":
      base = 0.75;
      break;
    case "stage_auditorium":
      base = 0.6;
      break;
    case "documentary_cinema":
      base = 0.35;
      break;
    case "midnight_radio":
      base = 0.2;
      break;
    default:
      base = 0;
      break;
  }
  const extraDepth = fineTune ? (fineTune.reverbDepthPct > 18 ? 0.9 + (fineTune.reverbDepthPct / 100) * 0.6 : 0) : 0;
  return Math.max(base, extraDepth);
}

function createBiquad(
  ctx: OfflineAudioContext,
  type: BiquadFilterType,
  frequency: number,
  gain = 0,
  Q = 1
): BiquadFilterNode {
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = frequency;
  f.gain.value = gain;
  f.Q.value = Q;
  return f;
}

function createCompressor(
  ctx: OfflineAudioContext,
  threshold: number,
  ratio: number,
  knee = 12,
  attack = 0.008,
  release = 0.15
): DynamicsCompressorNode {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = threshold;
  comp.ratio.value = ratio;
  comp.knee.value = knee;
  comp.attack.value = attack;
  comp.release.value = release;
  return comp;
}

/**
 * Applies zero-token Web Audio API studio acoustic mastering presets using OfflineAudioContext.
 * Because we render identically through OfflineAudioContext, the preview player and exported MP3/WAV
 * sound 100% identical with zero latency glitches or browser autoplay quirks!
 */
export async function applyAcousticPresetToWav(
  inputWavBuffer: ArrayBuffer,
  preset: AcousticPresetId,
  fineTune?: AcousticFineTune
): Promise<{ wavBuffer: ArrayBuffer; wavBlob: Blob; sampleRate: number; durationSec: number }> {
  const defaultTune = ACOUSTIC_PRESET_DEFAULTS[preset];
  const activeTune: AcousticFineTune = fineTune ?? defaultTune;
  const isNeutralClean =
    preset === "clean_studio" &&
    Math.abs(activeTune.warmthDb - defaultTune.warmthDb) < 0.08 &&
    Math.abs(activeTune.clarityPct - defaultTune.clarityPct) < 1.5 &&
    Math.abs(activeTune.reverbDepthPct - defaultTune.reverbDepthPct) < 1.5 &&
    Math.abs(activeTune.masterLufs - defaultTune.masterLufs) < 0.15;

  if (isNeutralClean) {
    const blob = new Blob([inputWavBuffer], { type: "audio/wav" });
    const view = new DataView(inputWavBuffer);
    const sr = inputWavBuffer.byteLength >= 28 ? view.getUint32(24, true) || 24000 : 24000;
    const dataBytes = Math.max(0, inputWavBuffer.byteLength - 44);
    return {
      wavBuffer: inputWavBuffer,
      wavBlob: blob,
      sampleRate: sr,
      durationSec: dataBytes / 2 / sr,
    };
  }

  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const OfflineCtx = window.OfflineAudioContext || (window as any).webkitOfflineAudioContext;
    if (!AudioCtx || !OfflineCtx) {
      throw new Error("Web Audio API unavailable");
    }

    const tempCtx = new AudioCtx();
    const decoded = await tempCtx.decodeAudioData(inputWavBuffer.slice(0));
    await tempCtx.close().catch(() => {});

    const targetSampleRate = decoded.sampleRate || 24000;
    const extraTailSamples = Math.floor(targetSampleRate * getExtraTailSeconds(preset, activeTune));
    const totalSamples = decoded.length + extraTailSamples;
    const offline = new OfflineCtx(1, totalSamples, targetSampleRate);

    const source = offline.createBufferSource();
    source.buffer = decoded;

    // Gentle safety limiter at the end of every chain so no preset ever clips harsh digital peaks
    const safetyLimiter = createCompressor(offline, -2.5, 12, 4, 0.002, 0.08);
    safetyLimiter.connect(offline.destination);

    // Fine-tuning mastering stage routed between presetBus and safetyLimiter
    const presetBus = offline.createGain();
    presetBus.gain.value = 1;

    const warmthDeltaDb = Math.max(-9, Math.min(9, activeTune.warmthDb - defaultTune.warmthDb));
    const clarityDeltaDb = Math.max(-7, Math.min(7, ((activeTune.clarityPct - defaultTune.clarityPct) / 50) * 4.5));
    const reverbDelta = (activeTune.reverbDepthPct - defaultTune.reverbDepthPct) / 100;
    const lufsDeltaDb = Math.max(-10, Math.min(8, activeTune.masterLufs - defaultTune.masterLufs));

    const tuneWarmth = createBiquad(offline, "lowshelf", 185, warmthDeltaDb);
    const tuneClarity = createBiquad(offline, "peaking", 3200, clarityDeltaDb, 1.05);
    const tuneDry = offline.createGain();
    tuneDry.gain.value = Math.max(0.68, 1 - Math.max(0, reverbDelta) * 0.25);

    const lufsMakeup = offline.createGain();
    lufsMakeup.gain.value = Math.max(0.28, Math.min(2.4, Math.pow(10, lufsDeltaDb / 20)));

    presetBus.connect(tuneWarmth);
    tuneWarmth.connect(tuneClarity);
    tuneClarity.connect(tuneDry);
    tuneDry.connect(lufsMakeup);

    if (reverbDelta > 0.015) {
      const fineConv = offline.createConvolver();
      fineConv.buffer = createProceduralImpulse(offline, {
        durationSec: 1.25 + reverbDelta * 0.9,
        decay: 2.5,
        damping: 0.66,
        preDelaySec: 0.018,
        seed: 71943,
      });
      const fineWetLp = createBiquad(offline, "lowpass", 3400);
      const fineWetGain = offline.createGain();
      fineWetGain.gain.value = Math.min(0.58, reverbDelta * 0.56);
      tuneClarity.connect(fineConv);
      fineConv.connect(fineWetLp);
      fineWetLp.connect(fineWetGain);
      fineWetGain.connect(lufsMakeup);
    }

    lufsMakeup.connect(safetyLimiter);

    switch (preset) {
      case "clean_studio": {
        source.connect(presetBus);
        break;
      }
      case "warm_broadcast": {
        const hp = createBiquad(offline, "highpass", 75);
        const lowWarmth = createBiquad(offline, "lowshelf", 185, 4.2);
        const presence = createBiquad(offline, "peaking", 2800, 2.0, 1.1);
        const deEsser = createBiquad(offline, "peaking", 6600, -2.8, 2.2);
        const comp = createCompressor(offline, -18, 3.2, 12, 0.008, 0.16);
        const makeup = offline.createGain();
        makeup.gain.value = 1.12;

        source.connect(hp);
        hp.connect(lowWarmth);
        lowWarmth.connect(presence);
        presence.connect(deEsser);
        deEsser.connect(comp);
        comp.connect(makeup);
        makeup.connect(presetBus);
        break;
      }

      case "midnight_radio": {
        const hp = createBiquad(offline, "highpass", 65);
        const fmBass = createBiquad(offline, "lowshelf", 145, 5.2);
        const velvetMid = createBiquad(offline, "peaking", 620, 1.5, 0.9);
        const silkHigh = createBiquad(offline, "highshelf", 7800, -3.5);
        const tubeSat = offline.createWaveShaper();
        tubeSat.curve = createSaturationCurve(6, "warm");
        const comp = createCompressor(offline, -20, 3.8, 16, 0.01, 0.22);

        const dry = offline.createGain();
        dry.gain.value = 0.94;
        const boothConv = offline.createConvolver();
        boothConv.buffer = createProceduralImpulse(offline, {
          durationSec: 0.28,
          decay: 3.6,
          damping: 0.72,
          seed: 44112,
        });
        const boothWet = offline.createGain();
        boothWet.gain.value = 0.1;

        const outGain = offline.createGain();
        outGain.gain.value = 1.16;

        source.connect(hp);
        hp.connect(fmBass);
        fmBass.connect(velvetMid);
        velvetMid.connect(silkHigh);
        silkHigh.connect(tubeSat);
        tubeSat.connect(comp);

        comp.connect(dry);
        dry.connect(outGain);
        comp.connect(boothConv);
        boothConv.connect(boothWet);
        boothWet.connect(outGain);

        outGain.connect(presetBus);
        break;
      }

      case "asmr_whisper": {
        const hp = createBiquad(offline, "highpass", 85);
        const proximityWarmth = createBiquad(offline, "lowshelf", 160, 2.8);
        const midScoop = createBiquad(offline, "peaking", 880, -2.4, 1.1);
        const breathAir = createBiquad(offline, "highshelf", 5200, 4.8);
        const shimmer = createBiquad(offline, "peaking", 8400, 3.0, 1.3);
        const gentleComp = createCompressor(offline, -24, 4.0, 18, 0.004, 0.14);
        const makeup = offline.createGain();
        makeup.gain.value = 1.2;

        source.connect(hp);
        hp.connect(proximityWarmth);
        proximityWarmth.connect(midScoop);
        midScoop.connect(breathAir);
        breathAir.connect(shimmer);
        shimmer.connect(gentleComp);
        gentleComp.connect(makeup);
        makeup.connect(presetBus);
        break;
      }

      case "documentary_cinema": {
        const hp = createBiquad(offline, "highpass", 55);
        const subPunch = createBiquad(offline, "peaking", 118, 4.6, 0.85);
        const mudCut = createBiquad(offline, "peaking", 360, -2.0, 1.3);
        const authority = createBiquad(offline, "peaking", 3200, 3.2, 1.1);
        const deEss = createBiquad(offline, "peaking", 6800, -2.5, 2.4);
        const comp = createCompressor(offline, -17, 4.2, 10, 0.006, 0.12);

        const dry = offline.createGain();
        dry.gain.value = 0.95;
        const theaterConv = offline.createConvolver();
        theaterConv.buffer = createProceduralImpulse(offline, {
          durationSec: 0.55,
          decay: 3.4,
          damping: 0.74,
          preDelaySec: 0.015,
          seed: 77531,
        });
        const wetGain = offline.createGain();
        wetGain.gain.value = 0.12;
        const makeup = offline.createGain();
        makeup.gain.value = 1.18;

        source.connect(hp);
        hp.connect(subPunch);
        subPunch.connect(mudCut);
        mudCut.connect(authority);
        authority.connect(deEss);
        deEss.connect(comp);

        comp.connect(dry);
        dry.connect(makeup);
        comp.connect(theaterConv);
        theaterConv.connect(wetGain);
        wetGain.connect(makeup);

        makeup.connect(presetBus);
        break;
      }

      case "story_hall": {
        const dryGain = offline.createGain();
        dryGain.gain.value = 0.88;

        const convolver = offline.createConvolver();
        convolver.buffer = createProceduralImpulse(offline, {
          durationSec: 1.15,
          decay: 2.9,
          damping: 0.62,
          seed: 133742,
        });

        const wetFilter = createBiquad(offline, "lowpass", 3600);
        const wetGain = offline.createGain();
        wetGain.gain.value = 0.24;

        const comp = createCompressor(offline, -16, 2.5);

        source.connect(dryGain);
        dryGain.connect(comp);

        source.connect(convolver);
        convolver.connect(wetFilter);
        wetFilter.connect(wetGain);
        wetGain.connect(comp);

        comp.connect(presetBus);
        break;
      }

      case "cathedral_echo": {
        const clarity = createBiquad(offline, "peaking", 2900, 1.8, 1.0);
        const dry = offline.createGain();
        dry.gain.value = 0.82;

        const conv = offline.createConvolver();
        conv.buffer = createProceduralImpulse(offline, {
          durationSec: 2.45,
          decay: 2.15,
          damping: 0.68,
          preDelaySec: 0.038,
          seed: 51923,
        });

        const wetHp = createBiquad(offline, "highpass", 190);
        const wetLp = createBiquad(offline, "lowpass", 2900);
        const wet = offline.createGain();
        wet.gain.value = 0.42;

        const comp = createCompressor(offline, -15, 2.6);

        source.connect(clarity);
        clarity.connect(dry);
        dry.connect(comp);

        clarity.connect(conv);
        conv.connect(wetHp);
        wetHp.connect(wetLp);
        wetLp.connect(wet);
        wet.connect(comp);

        comp.connect(presetBus);
        break;
      }

      case "abyss_cave": {
        const cavernResonance = createBiquad(offline, "peaking", 220, 3.6, 1.1);
        const darkRoll = createBiquad(offline, "lowpass", 5600);
        const dry = offline.createGain();
        dry.gain.value = 0.84;

        // Dual discrete rock-wall reflections
        const tap1 = offline.createDelay(0.5);
        tap1.delayTime.value = 0.165;
        const tap1Filter = createBiquad(offline, "lowpass", 2100);
        const tap1Gain = offline.createGain();
        tap1Gain.gain.value = 0.24;

        const tap2 = offline.createDelay(0.6);
        tap2.delayTime.value = 0.34;
        const tap2Filter = createBiquad(offline, "lowpass", 1500);
        const tap2Gain = offline.createGain();
        tap2Gain.gain.value = 0.15;

        // Deep watery cavern tail
        const conv = offline.createConvolver();
        conv.buffer = createProceduralImpulse(offline, {
          durationSec: 1.9,
          decay: 2.35,
          damping: 0.78,
          preDelaySec: 0.025,
          seed: 88211,
        });
        const wetLp = createBiquad(offline, "lowpass", 2400);
        const wetGain = offline.createGain();
        wetGain.gain.value = 0.34;

        const comp = createCompressor(offline, -16, 2.8);

        source.connect(cavernResonance);
        cavernResonance.connect(darkRoll);

        darkRoll.connect(dry);
        dry.connect(comp);

        darkRoll.connect(tap1);
        tap1.connect(tap1Filter);
        tap1Filter.connect(tap1Gain);
        tap1Gain.connect(comp);

        darkRoll.connect(tap2);
        tap2.connect(tap2Filter);
        tap2Filter.connect(tap2Gain);
        tap2Gain.connect(comp);

        darkRoll.connect(conv);
        conv.connect(wetLp);
        wetLp.connect(wetGain);
        wetGain.connect(comp);

        comp.connect(presetBus);
        break;
      }

      case "stage_auditorium": {
        const hp = createBiquad(offline, "highpass", 90);
        const stageWarmth = createBiquad(offline, "peaking", 260, 2.0, 0.9);
        const stageClarity = createBiquad(offline, "peaking", 3500, 2.8, 1.2);
        const dry = offline.createGain();
        dry.gain.value = 0.88;

        const conv = offline.createConvolver();
        conv.buffer = createProceduralImpulse(offline, {
          durationSec: 0.88,
          decay: 3.1,
          damping: 0.56,
          preDelaySec: 0.02,
          seed: 64209,
        });
        const wetHp = createBiquad(offline, "highpass", 240);
        const wetLp = createBiquad(offline, "lowpass", 4400);
        const wet = offline.createGain();
        wet.gain.value = 0.26;

        const comp = createCompressor(offline, -16, 2.8);

        source.connect(hp);
        hp.connect(stageWarmth);
        stageWarmth.connect(stageClarity);

        stageClarity.connect(dry);
        dry.connect(comp);

        stageClarity.connect(conv);
        conv.connect(wetHp);
        wetHp.connect(wetLp);
        wetLp.connect(wet);
        wet.connect(comp);

        comp.connect(presetBus);
        break;
      }

      case "underwater_dream": {
        const subLp1 = createBiquad(offline, "lowpass", 720, 0, 1.75);
        const subLp2 = createBiquad(offline, "lowpass", 1150, 0, 0.85);
        const swellBass = createBiquad(offline, "lowshelf", 190, 4.0);

        const dry = offline.createGain();
        dry.gain.value = 0.85;

        const conv = offline.createConvolver();
        conv.buffer = createProceduralImpulse(offline, {
          durationSec: 1.5,
          decay: 2.4,
          damping: 0.86,
          preDelaySec: 0.02,
          seed: 20489,
        });
        const wetGain = offline.createGain();
        wetGain.gain.value = 0.36;

        const makeup = offline.createGain();
        makeup.gain.value = 1.32;

        source.connect(subLp1);
        subLp1.connect(subLp2);
        subLp2.connect(swellBass);

        swellBass.connect(dry);
        dry.connect(makeup);

        swellBass.connect(conv);
        conv.connect(wetGain);
        wetGain.connect(makeup);

        makeup.connect(presetBus);
        break;
      }

      case "phone_call": {
        const hp = createBiquad(offline, "highpass", 380, 0, 0.9);
        const lp = createBiquad(offline, "lowpass", 3100, 0, 1.0);
        const midBoost = createBiquad(offline, "peaking", 1450, 4.5, 1.4);
        const shaper = offline.createWaveShaper();
        shaper.curve = createSaturationCurve(12, "grit");
        const comp = createCompressor(offline, -20, 5);
        const trim = offline.createGain();
        trim.gain.value = 0.92;

        source.connect(hp);
        hp.connect(lp);
        lp.connect(midBoost);
        midBoost.connect(shaper);
        shaper.connect(comp);
        comp.connect(trim);
        trim.connect(presetBus);
        break;
      }

      case "vintage_cassette": {
        const hp = createBiquad(offline, "highpass", 140, 0, 0.8);
        const lp = createBiquad(offline, "lowpass", 4600, 0, 0.85);
        const warmMid = createBiquad(offline, "peaking", 680, 2.6, 0.9);
        const tapeBump = createBiquad(offline, "peaking", 220, 2.2, 1.0);
        const tapeSat = offline.createWaveShaper();
        tapeSat.curve = createSaturationCurve(9, "warm");
        const comp = createCompressor(offline, -19, 3.6, 14, 0.012, 0.2);
        const makeup = offline.createGain();
        makeup.gain.value = 1.06;

        // Authentic subtle analog tape hiss bed (-46dB)
        const hissSource = offline.createBufferSource();
        hissSource.buffer = createSubtleNoiseBuffer(offline, totalSamples, "pink", 314159);
        const hissBp = createBiquad(offline, "bandpass", 3200, 0, 0.7);
        const hissGain = offline.createGain();
        hissGain.gain.value = 0.008;
        hissSource.connect(hissBp);
        hissBp.connect(hissGain);
        hissGain.connect(presetBus);
        hissSource.start(0);

        source.connect(hp);
        hp.connect(lp);
        lp.connect(warmMid);
        warmMid.connect(tapeBump);
        tapeBump.connect(tapeSat);
        tapeSat.connect(comp);
        comp.connect(makeup);
        makeup.connect(presetBus);
        break;
      }

      case "walkie_talkie": {
        const hp = createBiquad(offline, "highpass", 520, 0, 1.4);
        const lp = createBiquad(offline, "lowpass", 2350, 0, 1.5);
        const nasal = createBiquad(offline, "peaking", 1650, 6.0, 1.8);
        const grit = offline.createWaveShaper();
        grit.curve = createSaturationCurve(22, "grit");
        const comp = createCompressor(offline, -24, 8.5, 6, 0.003, 0.08);
        const trim = offline.createGain();
        trim.gain.value = 0.86;

        // Subtle RF static texture
        const staticSource = offline.createBufferSource();
        staticSource.buffer = createSubtleNoiseBuffer(offline, totalSamples, "white", 552211);
        const staticBp = createBiquad(offline, "bandpass", 1700, 0, 1.6);
        const staticGain = offline.createGain();
        staticGain.gain.value = 0.012;
        staticSource.connect(staticBp);
        staticBp.connect(staticGain);
        staticGain.connect(presetBus);
        staticSource.start(0);

        source.connect(hp);
        hp.connect(lp);
        lp.connect(nasal);
        nasal.connect(grit);
        grit.connect(comp);
        comp.connect(trim);
        trim.connect(presetBus);
        break;
      }

      case "station_pa": {
        const hornHp = createBiquad(offline, "highpass", 420, 0, 1.1);
        const hornPeak = createBiquad(offline, "peaking", 1950, 6.2, 1.5);
        const hornLp = createBiquad(offline, "lowpass", 3500, 0, 1.0);
        const hornDrive = offline.createWaveShaper();
        hornDrive.curve = createSaturationCurve(11, "grit");

        const dry = offline.createGain();
        dry.gain.value = 0.78;

        // Concrete station concourse slapback + hall reverb
        const slap = offline.createDelay(0.5);
        slap.delayTime.value = 0.195;
        const slapLp = createBiquad(offline, "lowpass", 2500);
        const slapGain = offline.createGain();
        slapGain.gain.value = 0.28;

        const conv = offline.createConvolver();
        conv.buffer = createProceduralImpulse(offline, {
          durationSec: 1.45,
          decay: 2.5,
          damping: 0.64,
          preDelaySec: 0.032,
          seed: 99317,
        });
        const wetGain = offline.createGain();
        wetGain.gain.value = 0.34;

        const comp = createCompressor(offline, -18, 4.5);
        const trim = offline.createGain();
        trim.gain.value = 0.9;

        source.connect(hornHp);
        hornHp.connect(hornPeak);
        hornPeak.connect(hornLp);
        hornLp.connect(hornDrive);

        hornDrive.connect(dry);
        dry.connect(comp);

        hornDrive.connect(slap);
        slap.connect(slapLp);
        slapLp.connect(slapGain);
        slapGain.connect(comp);

        hornDrive.connect(conv);
        conv.connect(wetGain);
        wetGain.connect(comp);

        comp.connect(trim);
        trim.connect(presetBus);
        break;
      }
    }

    source.start(0);
    const rendered = await offline.startRendering();
    const floatChannel = rendered.getChannelData(0);

    // Convert Float32 back to crisp Int16 WAV
    const pcm16 = new Int16Array(floatChannel.length);
    for (let i = 0; i < floatChannel.length; i++) {
      const clamped = Math.max(-1, Math.min(1, floatChannel[i]));
      pcm16[i] = clamped < 0 ? Math.round(clamped * 32768) : Math.round(clamped * 32767);
    }

    const wavBuffer = encodePcmToWavBuffer(pcm16, rendered.sampleRate);
    return {
      wavBuffer,
      wavBlob: new Blob([wavBuffer], { type: "audio/wav" }),
      sampleRate: rendered.sampleRate,
      durationSec: rendered.duration,
    };
  } catch (err) {
    console.warn("Web Audio acoustic preset fallback:", err);
    const view = new DataView(inputWavBuffer);
    const sr = inputWavBuffer.byteLength >= 28 ? view.getUint32(24, true) || 24000 : 24000;
    const dataBytes = Math.max(0, inputWavBuffer.byteLength - 44);
    return {
      wavBuffer: inputWavBuffer,
      wavBlob: new Blob([inputWavBuffer], { type: "audio/wav" }),
      sampleRate: sr,
      durationSec: dataBytes / 2 / sr,
    };
  }
}
