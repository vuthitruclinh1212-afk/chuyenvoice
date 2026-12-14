import type { AcousticPresetId } from "../types/studio";
import { encodePcmToWavBuffer } from "./audioDspCore";

/**
 * Generates a realistic procedural studio hall impulse response (1.15s soft room reflections)
 * for the "Kể chuyện vang nhẹ (Story Hall)" preset — 0 KB external audio assets, 0 API tokens!
 */
function createStoryHallImpulse(ctx: BaseAudioContext, durationSec = 1.15, decay = 2.8): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.floor(sampleRate * durationSec);
  const impulse = ctx.createBuffer(1, length, sampleRate);
  const data = impulse.getChannelData(0);

  // Deterministic pseudo-random noise with smooth exponential decay & gentle low-pass warmth
  let seed = 133742;
  let lastVal = 0;
  for (let i = 0; i < length; i++) {
    seed = (seed * 16807) % 2147483647;
    const white = (seed / 2147483647) * 2 - 1;
    // Soften high frequencies for warm wooden story hall ambience
    lastVal = lastVal * 0.62 + white * 0.38;
    const env = Math.pow(1 - i / length, decay);
    data[i] = lastVal * env;
  }
  return impulse;
}

function createPhoneDistortionCurve(amount = 14): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

/**
 * Applies zero-token Web Audio API studio acoustic mastering presets using OfflineAudioContext.
 * Because we render identically through OfflineAudioContext, the preview player and exported MP3/WAV
 * sound 100% identical with zero latency glitches or browser autoplay quirks!
 */
export async function applyAcousticPresetToWav(
  inputWavBuffer: ArrayBuffer,
  preset: AcousticPresetId
): Promise<{ wavBuffer: ArrayBuffer; wavBlob: Blob; sampleRate: number; durationSec: number }> {
  if (preset === "clean_studio") {
    const blob = new Blob([inputWavBuffer], { type: "audio/wav" });
    // Read sampleRate quickly from header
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
    const extraTailSamples = preset === "story_hall" ? Math.floor(targetSampleRate * 0.75) : 0;
    const offline = new OfflineCtx(1, decoded.length + extraTailSamples, targetSampleRate);

    const source = offline.createBufferSource();
    source.buffer = decoded;

    if (preset === "warm_broadcast") {
      const hp = offline.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 75;

      const lowWarmth = offline.createBiquadFilter();
      lowWarmth.type = "lowshelf";
      lowWarmth.frequency.value = 185;
      lowWarmth.gain.value = 4.2;

      const presence = offline.createBiquadFilter();
      presence.type = "peaking";
      presence.frequency.value = 2800;
      presence.Q.value = 1.1;
      presence.gain.value = 2.0;

      const deEsser = offline.createBiquadFilter();
      deEsser.type = "peaking";
      deEsser.frequency.value = 6600;
      deEsser.Q.value = 2.2;
      deEsser.gain.value = -2.8;

      const comp = offline.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.knee.value = 12;
      comp.ratio.value = 3.2;
      comp.attack.value = 0.008;
      comp.release.value = 0.16;

      const makeup = offline.createGain();
      makeup.gain.value = 1.12;

      source.connect(hp);
      hp.connect(lowWarmth);
      lowWarmth.connect(presence);
      presence.connect(deEsser);
      deEsser.connect(comp);
      comp.connect(makeup);
      makeup.connect(offline.destination);
    } else if (preset === "story_hall") {
      const dryGain = offline.createGain();
      dryGain.gain.value = 0.88;

      const convolver = offline.createConvolver();
      convolver.buffer = createStoryHallImpulse(offline, 1.15, 2.9);

      const wetFilter = offline.createBiquadFilter();
      wetFilter.type = "lowpass";
      wetFilter.frequency.value = 3600;

      const wetGain = offline.createGain();
      wetGain.gain.value = 0.24;

      const comp = offline.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 2.5;

      source.connect(dryGain);
      dryGain.connect(comp);

      source.connect(convolver);
      convolver.connect(wetFilter);
      wetFilter.connect(wetGain);
      wetGain.connect(comp);

      comp.connect(offline.destination);
    } else if (preset === "phone_call") {
      const hp = offline.createBiquadFilter();
      hp.type = "highpass";
      hp.frequency.value = 380;
      hp.Q.value = 0.9;

      const lp = offline.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = 3100;
      lp.Q.value = 1.0;

      const midBoost = offline.createBiquadFilter();
      midBoost.type = "peaking";
      midBoost.frequency.value = 1450;
      midBoost.Q.value = 1.4;
      midBoost.gain.value = 4.5;

      const shaper = offline.createWaveShaper();
      shaper.curve = createPhoneDistortionCurve(12);

      const comp = offline.createDynamicsCompressor();
      comp.threshold.value = -20;
      comp.ratio.value = 5;

      const trim = offline.createGain();
      trim.gain.value = 0.92;

      source.connect(hp);
      hp.connect(lp);
      lp.connect(midBoost);
      midBoost.connect(shaper);
      shaper.connect(comp);
      comp.connect(trim);
      trim.connect(offline.destination);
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
