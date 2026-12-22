import type { AmbientBgmId, BuiltinSfxCategory, BuiltinSfxId } from "../types/studio";
import { encodePcmToWavBuffer } from "./audioDspCore";

export interface BuiltinSfxMeta {
  id: BuiltinSfxId;
  category: BuiltinSfxCategory;
  label: string;
  tag: string;
  durationSec: number;
  description: string;
}

export const SFX_CATEGORY_LABELS: Record<BuiltinSfxCategory, string> = {
  transition: "1. Chuyển cảnh & Nhấn mạnh",
  life: "2. Đời sống & Dựng cảnh",
  drama: "3. Cảm xúc, Kịch tính & Podcast",
  nature: "4. Thiên nhiên & Huyền ảo",
};

export const BUILTIN_SFX_LIBRARY: BuiltinSfxMeta[] = [
  // 1. Chuyển cảnh & nhấn mạnh nội dung
  {
    id: "whoosh",
    category: "transition",
    label: "Vuốt chuyển cảnh (Whoosh)",
    tag: "[Vuốt chuyển cảnh]",
    durationSec: 0.72,
    description: "Gió lướt nhanh êm ái, chuyển ý mới hoặc đổi cảnh truyện.",
  },
  {
    id: "bell_ding",
    category: "transition",
    label: "Tiếng ting điểm nhấn (Bell Ding)",
    tag: "[Ting]",
    durationSec: 1.45,
    description: "Chuông nhỏ sáng trong, đánh dấu ý quan trọng hoặc đáp án đúng.",
  },
  {
    id: "page_turn",
    category: "transition",
    label: "Lật trang sách (Page Turn)",
    tag: "[Lật sách]",
    durationSec: 0.78,
    description: "Giấy lật nhẹ nhàng chân thực, sang đoạn hoặc sang chương mới.",
  },
  {
    id: "camera_shutter",
    category: "transition",
    label: "Bấm máy ảnh (Camera Shutter)",
    tag: "[Máy ảnh]",
    durationSec: 0.42,
    description: "Tiếng tách màn trập sắc nét, gợi khoảnh khắc hoặc hồi tưởng.",
  },
  {
    id: "clock_tick",
    category: "transition",
    label: "Đồng hồ tích tắc (Clock Ticking)",
    tag: "[Đồng hồ]",
    durationSec: 2.0,
    description: "Nhịp kim giây gõ gỗ ấm đều, tạo cảm giác chờ đợi hoặc đếm ngược.",
  },
  // 2. Đời sống & dựng cảnh hội thoại
  {
    id: "door_knock",
    category: "life",
    label: "Tiếng gõ cửa (Door Knock)",
    tag: "[Gõ cửa]",
    durationSec: 1.15,
    description: "3 nhịp gõ gọn ấm trên cửa gỗ, mở đầu tình huống hoặc nhân vật đến.",
  },
  {
    id: "door_creak",
    category: "life",
    label: "Cửa gỗ kẽo kẹt (Creaking Door)",
    tag: "[Cửa kẽo kẹt]",
    durationSec: 1.45,
    description: "Bản lề gỗ rít trầm tự nhiên, gợi không khí trinh thám hoặc kỳ bí.",
  },
  {
    id: "footsteps",
    category: "life",
    label: "Tiếng bước chân (Footsteps)",
    tag: "[Bước chân]",
    durationSec: 1.85,
    description: "Bước chân nhẹ trên sàn gỗ vang ấm, gợi chuyển động tiến lại gần.",
  },
  {
    id: "keyboard_typing",
    category: "life",
    label: "Gõ bàn phím (Keyboard Typing)",
    tag: "[Gõ phím]",
    durationSec: 1.65,
    description: "Nhịp phím gõ lách tách gọn ấm, hợp cảnh công sở hoặc đọc tin nhắn.",
  },
  {
    id: "pouring_liquid",
    category: "life",
    label: "Rót nước / Rót trà (Pouring Liquid)",
    tag: "[Rót nước]",
    durationSec: 1.85,
    description: "Dòng trà chảy vào tách ấm áp, tạo khoảng nghỉ thư thái tự nhiên.",
  },
  // 3. Cảm xúc, kịch tính & podcast
  {
    id: "dramatic_boom",
    category: "drama",
    label: "Trống trầm kịch tính (Dramatic Boom)",
    tag: "[Trống trầm]",
    durationSec: 1.9,
    description: "Cú đánh trầm sâu và vang gọn, nhấn mạnh cú ngoặt bất ngờ.",
  },
  {
    id: "applause",
    category: "drama",
    label: "Tiếng vỗ tay (Applause)",
    tag: "[Vỗ tay]",
    durationSec: 2.2,
    description: "Đám đông vỗ tay ấm vừa phải, hợp đoạn kết bài hoặc sân khấu.",
  },
  {
    id: "record_scratch",
    category: "drama",
    label: "Kéo đĩa than (Record Scratch)",
    tag: "[Đĩa than]",
    durationSec: 0.72,
    description: "Ngắt nhịp đột ngột hài hước khi chuyển tông hoặc tình huống trớ trêu.",
  },
  {
    id: "pop_bubble",
    category: "drama",
    label: "Bộp nảy ý tưởng (Pop / Bubble)",
    tag: "[Bộp ý tưởng]",
    durationSec: 0.38,
    description: "Âm bật tròn nhẹ vui tai khi liệt kê mẹo hay hoặc chợt nảy ý tưởng.",
  },
  {
    id: "heartbeat",
    category: "drama",
    label: "Nhịp tim đập (Heartbeat Thump)",
    tag: "[Nhịp tim]",
    durationSec: 1.95,
    description: "Nhịp thình thịch trầm ấm, tăng cảm giác hồi hộp hoặc xúc động.",
  },
  // 4. Thiên nhiên & màu sắc huyền ảo
  {
    id: "distant_thunder",
    category: "nature",
    label: "Sấm rền từ xa (Distant Thunder)",
    tag: "[Sấm rền]",
    durationSec: 2.8,
    description: "Âm sấm trầm ầm ì từ xa, tạo không khí đêm mưa hoặc báo biến cố.",
  },
  {
    id: "howling_wind",
    category: "nature",
    label: "Gió rít nhẹ (Howling Wind)",
    tag: "[Gió rít]",
    durationSec: 2.6,
    description: "Làn gió lùa dịu qua không gian rộng, gợi cảm giác tĩnh lặng, hoang vu.",
  },
  {
    id: "wind_chimes",
    category: "nature",
    label: "Tiếng chuông gió (Wind Chimes)",
    tag: "[Chuông gió]",
    durationSec: 2.3,
    description: "Thanh âm chuông gió leng keng thanh thoát, hoài niệm và bình yên.",
  },
  {
    id: "magic_sparkle",
    category: "nature",
    label: "Phép thuật lấp lánh (Magic Sparkle)",
    tag: "[Phép thuật]",
    durationSec: 1.75,
    description: "Chuỗi nốt lấp lánh lướt êm dịu, hợp truyện cổ tích và kỳ ảo.",
  },
  {
    id: "water_drop",
    category: "nature",
    label: "Giọt nước rơi / Văng nước (Water Drop)",
    tag: "[Giọt nước]",
    durationSec: 1.25,
    description: "Tiếng giọt nước rơi vang nhẹ trong hang tĩnh, mộng mị và sâu lắng.",
  },
];

export interface AmbientBgmMeta {
  id: AmbientBgmId;
  label: string;
  category?: "music" | "nature" | "focus";
  description: string;
}

export const AMBIENT_BGM_LIBRARY: AmbientBgmMeta[] = [
  {
    id: "none",
    label: "Không nhạc nền",
    description: "Chỉ giữ giọng đọc gốc và hiệu ứng âm học.",
  },
  // --- Âm nhạc & Không gian thư giãn ---
  {
    id: "soft_music",
    label: "Nhạc nền nhẹ (Ambient Ấm)",
    category: "music",
    description: "Hợp âm Ambient ấm dịu tích hợp sẵn, tự giảm âm khi giọng cất lên (0 Token).",
  },
  {
    id: "lofi_chill",
    label: "Nhạc Lo-fi không lời (Lo-fi Chill Beats)",
    category: "music",
    description: "Tiết tấu chậm rãi với trống mềm, hợp âm đàn điện ấm và chút tiếng đĩa than vinyl cổ điển.",
  },
  {
    id: "soft_piano",
    label: "Piano tối giản (Soft Ambient Piano)",
    category: "music",
    description: "Những nốt piano rải chậm với khoảng lặng rộng và độ ngân mềm, hợp thơ ca & hồi ký.",
  },
  {
    id: "deep_pad",
    label: "Âm thanh không gian trầm (Deep Ambient Pad)",
    category: "music",
    description: "Dải synth pad trầm lắng chuyển động chậm không tiếng trống, hợp nội dung khoa học & triết lý.",
  },
  // --- Thiên nhiên & Thời tiết ---
  {
    id: "rain_window",
    label: "Tiếng mưa rơi trên mái kính (Rain on Window)",
    category: "nature",
    description: "Hạt mưa lộp bộp đều đặn xen lẫn độ vang trầm ấm trong phòng, cực hợp tâm sự & truyện đêm.",
  },
  {
    id: "ocean_breeze",
    label: "Sóng biển đêm và gió khơi (Ocean Waves & Sea Breeze)",
    category: "nature",
    description: "Sóng vỗ bờ nhịp nhàng hòa cùng tiếng gió biển sâu lắng, tạo không khí rộng mở huyền bí.",
  },
  {
    id: "fireplace",
    label: "Tiếng lò sưởi tí tách (Crackling Fireplace)",
    category: "nature",
    description: "Củi cháy lách tách ngẫu nhiên trên nền âm trầm ấm cúng, lý tưởng cho sách nói & kể chuyện.",
  },
  {
    id: "forest_stream",
    label: "Rừng sâu và suối chảy (Forest & Stream)",
    category: "nature",
    description: "Tiếng suối róc rách qua khe đá, lá cây xào xạc cùng tiếng chim hót từ xa đầy chiều sâu.",
  },
  {
    id: "night_crickets",
    label: "Đêm tĩnh mịch và tiếng dế kêu (Quiet Night & Crickets)",
    category: "nature",
    description: "Tiếng dế rả rích đều đặn kết hợp làn gió nhẹ, cực hợp làm nền cho truyện ngủ & nghe thụ động.",
  },
  {
    id: "rain",
    label: "Mưa rơi ngoài trời (Rain Ambient)",
    category: "nature",
    description: "Mưa đêm êm dịu tích hợp sẵn, tự động nhường dải thoại.",
  },
  {
    id: "ocean",
    label: "Sóng biển êm dịu (Ocean Surf)",
    category: "nature",
    description: "Sóng biển dạt dào theo nhịp thở tự nhiên, không tốn API.",
  },
  // --- Tập trung & Đời sống ---
  {
    id: "coffee_shop",
    label: "Không gian quán cà phê (Cozy Coffee Shop)",
    category: "focus",
    description: "Tiếng rì rầm mờ hậu cảnh, ly tách chạm nhẹ và hơi máy pha cà phê, hợp hội thoại & bản tin.",
  },
  {
    id: "brown_white_noise",
    label: "Âm thanh nâu và trắng (Brown & White Noise)",
    category: "focus",
    description: "Dải tần đều đặn như thác nước xa giúp che tạp âm hiệu quả khi nghe bài giảng dài.",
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
 * Second-order IIR Biquad filter (lowpass / bandpass / highpass) for warm, organic acoustic modeling.
 */
function applyBiquad(
  input: Float32Array,
  sampleRate: number,
  type: "lowpass" | "bandpass" | "highpass",
  freqHz: number,
  q = 1.0
): Float32Array {
  const f = Math.max(20, Math.min(sampleRate * 0.45, freqHz));
  const w0 = (2 * Math.PI * f) / sampleRate;
  const cosW = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.max(0.1, q));

  let b0 = 0, b1 = 0, b2 = 0;
  const a0 = 1 + alpha;
  const a1 = -2 * cosW;
  const a2 = 1 - alpha;

  if (type === "lowpass") {
    b0 = (1 - cosW) / 2;
    b1 = 1 - cosW;
    b2 = (1 - cosW) / 2;
  } else if (type === "highpass") {
    b0 = (1 + cosW) / 2;
    b1 = -(1 + cosW);
    b2 = (1 + cosW) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }

  const out = new Float32Array(input.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const nb0 = b0 / a0, nb1 = b1 / a0, nb2 = b2 / a0, na1 = a1 / a0, na2 = a2 / a0;
  for (let i = 0; i < input.length; i++) {
    const x0 = input[i];
    const y0 = nb0 * x0 + nb1 * x1 + nb2 * x2 - na1 * y1 - na2 * y2;
    out[i] = y0;
    x2 = x1; x1 = x0;
    y2 = y1; y1 = y0;
  }
  return out;
}

/**
 * Generates smooth pink noise (1/f spectrum, much warmer & more natural than harsh white noise).
 */
function generatePinkNoise(len: number, rand: () => number): Float32Array {
  const out = new Float32Array(len);
  let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < len; i++) {
    const white = rand() * 2 - 1;
    b0 = 0.99886 * b0 + white * 0.0555179;
    b1 = 0.99332 * b1 + white * 0.0750759;
    b2 = 0.96900 * b2 + white * 0.1538520;
    b3 = 0.86650 * b3 + white * 0.3104856;
    b4 = 0.55000 * b4 + white * 0.5329522;
    b5 = -0.7616 * b5 - white * 0.0168980;
    out[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.11;
    b6 = white * 0.115926;
  }
  return out;
}

/**
 * Adds a warm multi-tap studio room tail + lowpass air damping so SFX never sound dry or synthetic.
 */
function applyWarmRoomReverb(
  dry: Float32Array,
  sampleRate: number,
  wetMix = 0.18,
  decayScale = 1.0
): Float32Array {
  const taps = [
    { ms: 13, gain: 0.42 },
    { ms: 24, gain: 0.34 },
    { ms: 41, gain: 0.27 },
    { ms: 63, gain: 0.2 },
    { ms: 94, gain: 0.14 },
    { ms: 138, gain: 0.09 },
    { ms: 192, gain: 0.055 },
  ];
  const wet = new Float32Array(dry.length);
  for (const tap of taps) {
    const delay = Math.floor((tap.ms * decayScale * sampleRate) / 1000);
    for (let i = delay; i < dry.length; i++) {
      wet[i] += dry[i - delay] * tap.gain;
    }
  }
  const warmWet = applyBiquad(wet, sampleRate, "lowpass", 4200, 0.7);
  const out = new Float32Array(dry.length);
  for (let i = 0; i < dry.length; i++) {
    out[i] = dry[i] * (1 - wetMix * 0.25) + warmWet[i] * wetMix;
  }
  return out;
}

/**
 * Soft analog polish: removes DC offset, rolls off harsh digital fizz >8kHz, gently softens edges, and normalizes comfortably.
 */
function polishAndNormalizeSfx(
  raw: Float32Array,
  sampleRate: number,
  peakTarget = 0.68,
  lowpassHz = 7800
): Int16Array {
  // Remove DC offset
  let mean = 0;
  for (let i = 0; i < raw.length; i++) mean += raw[i];
  mean /= Math.max(1, raw.length);
  const centered = new Float32Array(raw.length);
  for (let i = 0; i < raw.length; i++) centered[i] = raw[i] - mean;

  const smoothed = lowpassHz > 0 ? applyBiquad(centered, sampleRate, "lowpass", lowpassHz, 0.7) : centered;

  // Click-free 4ms fade-in & 18ms fade-out
  const fadeIn = Math.min(Math.floor(raw.length / 8), Math.floor(sampleRate * 0.004));
  const fadeOut = Math.min(Math.floor(raw.length / 4), Math.floor(sampleRate * 0.018));
  for (let i = 0; i < fadeIn; i++) smoothed[i] *= i / fadeIn;
  for (let i = 0; i < fadeOut; i++) smoothed[smoothed.length - 1 - i] *= i / fadeOut;

  return normalizeFloatToInt16(smoothed, peakTarget);
}

/**
 * Generates pleasant, warm, physically-modeled 0-Token acoustic SFX in PCM (24kHz mono).
 */
export function generateBuiltinSfxPcm(sfxId: BuiltinSfxId, sampleRate = 24000): Int16Array {
  const canonicalId: BuiltinSfxId =
    sfxId === "door_open" ? "door_creak" : sfxId === "bell" ? "bell_ding" : sfxId;

  let seed = 104729;
  for (let i = 0; i < canonicalId.length; i++) {
    seed = (seed * 37 + canonicalId.charCodeAt(i)) % 2147483647;
  }
  const rand = createSeededRand(seed);

  // 1) Tiếng vuốt chuyển cảnh (Whoosh / Swoosh)
  if (canonicalId === "whoosh") {
    const dur = 0.72;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const out = new Float32Array(len);
    // Swept time-varying biquad bandpass for silky airy movement
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const u = i / len;
      const centerHz = 220 + 1350 * Math.pow(Math.sin(Math.PI * u), 1.4);
      const w0 = (2 * Math.PI * centerHz) / sampleRate;
      const alpha = Math.sin(w0) / (2 * 1.35);
      const a0 = 1 + alpha;
      const b0 = alpha / a0, b2 = -alpha / a0;
      const a1 = (-2 * Math.cos(w0)) / a0, a2 = (1 - alpha) / a0;
      const x0 = pink[i];
      const y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;

      const env = Math.pow(Math.sin(Math.PI * u), 1.65) * Math.exp(-t * 0.4);
      out[i] = y0 * env * 2.4;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.2, 0.9), sampleRate, 0.64, 6500);
  }

  // 2) Tiếng "ting" điểm nhấn (Bell Ding)
  if (canonicalId === "bell_ding") {
    const dur = 1.45;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    const baseHz = 1046.5; // C6 clear reception bell (warm, pleasant, not piercing)
    const partials = [
      { ratio: 1.0, amp: 0.72, decay: 2.6 },
      { ratio: 2.0, amp: 0.28, decay: 4.2 },
      { ratio: 2.98, amp: 0.14, decay: 6.0 },
      { ratio: 4.15, amp: 0.06, decay: 9.0 },
    ];
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const mallet = 1 - Math.exp(-t / 0.0035);
      let s = 0;
      for (const p of partials) {
        s += Math.sin(2 * Math.PI * baseHz * p.ratio * t) * p.amp * Math.exp(-t * p.decay);
      }
      // Subtle soft felt mallet transient
      const feltTap = Math.sin(2 * Math.PI * 1950 * t) * Math.exp(-t * 180) * 0.15;
      out[i] = (s + feltTap) * mallet;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.22, 1.1), sampleRate, 0.6, 6200);
  }

  // 3) Tiếng lật trang sách (Page Turn)
  if (canonicalId === "page_turn") {
    const dur = 0.78;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const chest = applyBiquad(pink, sampleRate, "bandpass", 920, 1.1);
    const fiber = applyBiquad(pink, sampleRate, "bandpass", 2850, 1.5);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const lift = Math.exp(-Math.pow((t - 0.16) / 0.075, 2)) * 0.75;
      const turnSweep = Math.exp(-Math.pow((t - 0.36) / 0.095, 2)) * 1.1;
      const settle = Math.exp(-Math.pow((t - 0.56) / 0.055, 2)) * 0.45;
      const env = lift + turnSweep + settle;
      const flutter = 0.8 + 0.2 * Math.sin(2 * Math.PI * 22 * t);
      out[i] = (chest[i] * 0.65 + fiber[i] * 0.95) * env * flutter;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.14, 0.65), sampleRate, 0.58, 5600);
  }

  // 4) Tiếng bấm máy ảnh (Camera Shutter: crisp mechanical "ka-chak")
  if (canonicalId === "camera_shutter") {
    const dur = 0.42;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const clickBand = applyBiquad(pink, sampleRate, "bandpass", 2300, 2.2);
    const bodyBand = applyBiquad(pink, sampleRate, "bandpass", 520, 2.8);
    const out = new Float32Array(len);
    const t1 = 0.045; // opening curtain
    const t2 = 0.098; // closing curtain
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const d1 = t >= t1 ? Math.exp(-(t - t1) * 185) : 0;
      const d2 = t >= t2 ? Math.exp(-(t - t2) * 145) * 1.15 : 0;
      const spring =
        (t >= t1 ? Math.sin(2 * Math.PI * 1680 * (t - t1)) * Math.exp(-(t - t1) * 120) * 0.22 : 0) +
        (t >= t2 ? Math.sin(2 * Math.PI * 1240 * (t - t2)) * Math.exp(-(t - t2) * 110) * 0.26 : 0);
      out[i] = (clickBand[i] * 1.8 + bodyBand[i] * 1.4) * (d1 + d2) + spring;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.16, 0.7), sampleRate, 0.68, 6800);
  }

  // 5) Tiếng đồng hồ tích tắc (Clock Ticking: 4 warm wooden escapement beats over 2.0s)
  if (canonicalId === "clock_tick") {
    const dur = 2.0;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    const noise = generatePinkNoise(len, rand);
    const beats = [
      { t: 0.12, fHi: 2150, fBox: 490, amp: 1.0 },
      { t: 0.62, fHi: 1720, fBox: 395, amp: 0.86 },
      { t: 1.12, fHi: 2150, fBox: 490, amp: 1.0 },
      { t: 1.62, fHi: 1720, fBox: 395, amp: 0.86 },
    ];
    for (const b of beats) {
      const idx0 = Math.floor(b.t * sampleRate);
      const beatLen = Math.floor(sampleRate * 0.08);
      for (let k = 0; k < beatLen && idx0 + k < len; k++) {
        const dt = k / sampleRate;
        const wood = Math.sin(2 * Math.PI * b.fBox * dt) * Math.exp(-dt * 95) * 0.45;
        const escapement = Math.sin(2 * Math.PI * b.fHi * dt) * Math.exp(-dt * 210) * 0.35;
        const mechClick = noise[idx0 + k] * Math.exp(-dt * 260) * 0.5;
        out[idx0 + k] += (wood + escapement + mechClick) * b.amp;
      }
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.18, 0.75), sampleRate, 0.64, 5200);
  }

  // 6) Tiếng gõ cửa (Door Knock: 3 hollow oak knocks)
  if (canonicalId === "door_knock") {
    const dur = 1.15;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    const knocks = [
      { t: 0.06, amp: 0.92, pitchMult: 1.0 },
      { t: 0.28, amp: 1.0, pitchMult: 1.03 },
      { t: 0.51, amp: 0.86, pitchMult: 0.97 },
    ];
    const pink = generatePinkNoise(len, rand);
    for (const kn of knocks) {
      const start = Math.floor(kn.t * sampleRate);
      const kLen = Math.floor(sampleRate * 0.14);
      for (let k = 0; k < kLen && start + k < len; k++) {
        const dt = k / sampleRate;
        const thump = Math.sin(2 * Math.PI * 112 * kn.pitchMult * dt) * Math.exp(-dt * 42) * 0.75;
        const oakBody = Math.sin(2 * Math.PI * 268 * kn.pitchMult * dt) * Math.exp(-dt * 68) * 0.48;
        const knuckleTap =
          (Math.sin(2 * Math.PI * 690 * dt) * 0.35 + pink[start + k] * 0.55) * Math.exp(-dt * 145);
        out[start + k] += (thump + oakBody + knuckleTap) * kn.amp;
      }
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.24, 1.0), sampleRate, 0.7, 3800);
  }

  // 7) Tiếng cửa gỗ kẽo kẹt (Creaking Door / legacy Mở cửa)
  if (canonicalId === "door_creak") {
    const dur = 1.45;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    // Stick-slip wooden hinge grains excited into a resonant door panel
    let phase = 0;
    const pink = generatePinkNoise(len, rand);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const env = t < 0.08 ? t / 0.08 : t > 1.25 ? Math.max(0, (1.45 - t) / 0.2) : 1;
      // Organic uneven swing speed
      const rateHz = 62 + 34 * Math.sin(Math.PI * 1.15 * (t / dur)) + 11 * Math.sin(2 * Math.PI * 4.5 * t);
      phase += rateHz / sampleRate;
      if (phase >= 1) {
        phase -= 1;
        // Inject a short woody stick-slip micro-pulse
        const pulseAmp = (0.45 + 0.35 * rand()) * env;
        const pLen = Math.floor(sampleRate * 0.014);
        for (let k = 0; k < pLen && i + k < len; k++) {
          const dt = k / sampleRate;
          out[i + k] +=
            (Math.sin(2 * Math.PI * 310 * dt) * 0.55 + pink[i + k] * 0.45) *
            Math.exp(-dt * 210) *
            pulseAmp;
        }
      }
    }
    // Resonant wooden door body shaping (warm mid wood cavity + gentle high hinge squeak)
    const woodLow = applyBiquad(out, sampleRate, "bandpass", 290, 3.2);
    const woodMid = applyBiquad(out, sampleRate, "bandpass", 640, 4.0);
    const combined = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      combined[i] = out[i] * 0.35 + woodLow[i] * 1.6 + woodMid[i] * 1.2;
    }
    // Subtle soft wooden latch settle near end
    const thudIdx = Math.floor(1.26 * sampleRate);
    for (let k = 0; k < Math.floor(sampleRate * 0.09) && thudIdx + k < len; k++) {
      const dt = k / sampleRate;
      combined[thudIdx + k] += Math.sin(2 * Math.PI * 95 * dt) * Math.exp(-dt * 38) * 0.32;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(combined, sampleRate, 0.25, 1.0), sampleRate, 0.65, 3600);
  }

  // 8) Tiếng bước chân (Footsteps: 4 natural footsteps on wood floor)
  if (canonicalId === "footsteps") {
    const dur = 1.85;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const grit = applyBiquad(pink, sampleRate, "bandpass", 1550, 1.4);
    const out = new Float32Array(len);
    const stepTimes = [0.08, 0.52, 0.96, 1.4];
    for (let s = 0; s < stepTimes.length; s++) {
      const heelIdx = Math.floor(stepTimes[s] * sampleRate);
      const soleIdx = Math.floor((stepTimes[s] + 0.065) * sampleRate);
      const stepScale = 0.88 + (s % 2) * 0.14;
      // Heel strike
      for (let k = 0; k < Math.floor(sampleRate * 0.11) && heelIdx + k < len; k++) {
        const dt = k / sampleRate;
        const lowFloor = Math.sin(2 * Math.PI * (88 + s * 3) * dt) * Math.exp(-dt * 38) * 0.55;
        const scuff = grit[heelIdx + k] * Math.exp(-dt * 85) * 0.85;
        out[heelIdx + k] += (lowFloor + scuff) * stepScale;
      }
      // Toe/sole tap
      for (let k = 0; k < Math.floor(sampleRate * 0.08) && soleIdx + k < len; k++) {
        const dt = k / sampleRate;
        const tap = Math.sin(2 * Math.PI * 145 * dt) * Math.exp(-dt * 52) * 0.32;
        const brush = grit[soleIdx + k] * Math.exp(-dt * 110) * 0.65;
        out[soleIdx + k] += (tap + brush) * stepScale * 0.78;
      }
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.22, 0.85), sampleRate, 0.66, 4200);
  }

  // 9) Tiếng gõ bàn phím (Keyboard Typing: crisp tactile cadence)
  if (canonicalId === "keyboard_typing") {
    const dur = 1.65;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const keyNoise = applyBiquad(pink, sampleRate, "bandpass", 2400, 1.8);
    const out = new Float32Array(len);
    const timings = [0.06, 0.16, 0.25, 0.37, 0.48, 0.66, 0.76, 0.88, 0.99, 1.12, 1.32];
    for (let i = 0; i < timings.length; i++) {
      const start = Math.floor(timings[i] * sampleRate);
      const isSpaceOrEnter = i === timings.length - 1 || i === 4;
      const bodyHz = isSpaceOrEnter ? 195 : 265 + (rand() - 0.5) * 45;
      const amp = isSpaceOrEnter ? 1.05 : 0.72 + rand() * 0.25;
      for (let k = 0; k < Math.floor(sampleRate * 0.055) && start + k < len; k++) {
        const dt = k / sampleRate;
        const thock = Math.sin(2 * Math.PI * bodyHz * dt) * Math.exp(-dt * 115) * 0.42;
        const capClick = keyNoise[start + k] * Math.exp(-dt * 210) * 1.45;
        out[start + k] += (thock + capClick) * amp;
      }
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.15, 0.65), sampleRate, 0.66, 5800);
  }

  // 10) Tiếng rót nước / rót trà (Pouring Liquid: rising-pitch liquid bubbles + warm stream)
  if (canonicalId === "pouring_liquid") {
    const dur = 1.85;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const stream = applyBiquad(pink, sampleRate, "bandpass", 920, 1.2);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const env = Math.min(1, u / 0.14) * Math.min(1, (1 - u) / 0.18);
      out[i] = stream[i] * env * 0.85;
    }
    // Authentic rising pitch water-bubble chirps as the cup fills!
    const bubbleCount = 82;
    for (let b = 0; b < bubbleCount; b++) {
      const u = b / bubbleCount;
      const pos = Math.floor((0.08 + u * 1.56 + (rand() - 0.5) * 0.025) * sampleRate);
      // Cup pitch steadily rises from ~460Hz to ~1180Hz as liquid fills
      const basePitch = 460 + u * 680 + (rand() - 0.5) * 180;
      const bLen = Math.floor(sampleRate * (0.016 + rand() * 0.014));
      const amp = 0.08 + rand() * 0.11;
      for (let k = 0; k < bLen && pos + k < len; k++) {
        if (pos + k < 0) continue;
        const dt = k / sampleRate;
        const progress = k / bLen;
        const hz = basePitch + progress * 240;
        out[pos + k] += Math.sin(2 * Math.PI * hz * dt) * Math.sin(Math.PI * progress) * amp;
      }
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.2, 0.75), sampleRate, 0.6, 5200);
  }

  // 11) Tiếng trống trầm kịch tính (Dramatic Boom / Bass Drop)
  if (canonicalId === "dramatic_boom") {
    const dur = 1.9;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const chestPunch = applyBiquad(pink, sampleRate, "lowpass", 340, 0.8);
    const out = new Float32Array(len);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const att = Math.min(1, t / 0.008);
      const instHz = 36 + 78 * Math.exp(-t * 14);
      phase += (2 * Math.PI * instHz) / sampleRate;
      const sub = Math.sin(phase) * Math.exp(-t * 1.85);
      const overtone = Math.sin(phase * 2.02) * 0.22 * Math.exp(-t * 4.5);
      const skinImpact = chestPunch[i] * Math.exp(-t * 14) * 1.1;
      out[i] = (sub + overtone + skinImpact) * att;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.22, 1.2), sampleRate, 0.74, 2400);
  }

  // 12) Tiếng vỗ tay (Applause: warm realistic room applause)
  if (canonicalId === "applause") {
    const dur = 2.2;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const roomBed = applyBiquad(pink, sampleRate, "bandpass", 950, 0.85);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const swell = Math.min(1, t / 0.35) * (t > 1.45 ? Math.max(0, 1 - (t - 1.45) / 0.75) : 1);
      out[i] = roomBed[i] * 0.55 * swell;
    }
    for (let c = 0; c < 62; c++) {
      const cTime = 0.08 + (c / 62) * 1.65 + (rand() - 0.5) * 0.06;
      const pos = Math.floor(cTime * sampleRate);
      const cLen = Math.floor(sampleRate * 0.042);
      const amp = 0.22 + rand() * 0.32;
      const palmHz = 480 + rand() * 440;
      for (let k = 0; k < cLen && pos + k < len; k++) {
        if (pos + k < 0) continue;
        const dt = k / sampleRate;
        const slap = (roomBed[pos + k] * 1.8 + Math.sin(2 * Math.PI * palmHz * dt) * 0.2) * Math.exp(-dt * 95);
        out[pos + k] += slap * amp;
      }
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.24, 1.1), sampleRate, 0.64, 4800);
  }

  // 13) Tiếng kéo đĩa than (Record Scratch: playful reverse vinyl whip)
  if (canonicalId === "record_scratch") {
    const dur = 0.72;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const out = new Float32Array(len);
    let groovePhase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const u = i / len;
      // Vinyl needle scrub velocity profile: +1 -> -2.2 -> +1.1 -> -1.4 -> stop
      let vel = 1.0;
      if (u < 0.22) vel = 1.0 - (u / 0.22) * 3.1;
      else if (u < 0.48) vel = -2.1 + ((u - 0.22) / 0.26) * 3.2;
      else if (u < 0.74) vel = 1.1 - ((u - 0.48) / 0.26) * 2.5;
      else vel = -1.4 * Math.max(0, 1 - (u - 0.74) / 0.26);

      groovePhase += (2 * Math.PI * 220 * vel) / sampleRate;
      const tone =
        Math.sin(groovePhase) * 0.55 +
        Math.sin(groovePhase * 2) * 0.25 +
        Math.sin(groovePhase * 3) * 0.12;
      const needleFriction = pink[i] * Math.min(1.5, Math.abs(vel)) * 0.25;
      const env = Math.min(1, t / 0.015) * (u > 0.76 ? Math.max(0, (1 - u) / 0.24) : 1);
      out[i] = (tone + needleFriction) * env;
    }
    const warmVinyl = applyBiquad(out, sampleRate, "bandpass", 780, 0.9);
    for (let i = 0; i < len; i++) out[i] = out[i] * 0.4 + warmVinyl[i] * 0.85;
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.12, 0.6), sampleRate, 0.62, 4200);
  }

  // 14) Tiếng "bộp" nảy ý tưởng (Pop / Bubble)
  if (canonicalId === "pop_bubble") {
    const dur = 0.38;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    let phase = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const env = t < 0.004 ? t / 0.004 : Math.exp(-(t - 0.004) * 44);
      const hz = 185 + 480 * (1 - Math.exp(-t * 68));
      phase += (2 * Math.PI * hz) / sampleRate;
      out[i] = (Math.sin(phase) * 0.85 + Math.sin(phase * 2) * 0.12) * env;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.18, 0.7), sampleRate, 0.66, 4800);
  }

  // 15) Tiếng nhịp tim đập (Heartbeat Thump: 2 warm chest lub-dub cycles)
  if (canonicalId === "heartbeat") {
    const dur = 1.95;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    const addBeat = (t0: number, fStart: number, fEnd: number, decay: number, amp: number) => {
      const start = Math.floor(t0 * sampleRate);
      const bLen = Math.floor(sampleRate * 0.22);
      let phase = 0;
      for (let k = 0; k < bLen && start + k < len; k++) {
        const dt = k / sampleRate;
        const att = Math.min(1, dt / 0.012);
        const f = fEnd + (fStart - fEnd) * Math.exp(-dt * 26);
        phase += (2 * Math.PI * f) / sampleRate;
        out[start + k] += Math.sin(phase) * att * Math.exp(-dt * decay) * amp;
      }
    };
    addBeat(0.08, 66, 36, 16, 1.0);   // Lub 1
    addBeat(0.28, 78, 44, 21, 0.72);  // Dub 1
    addBeat(1.02, 66, 36, 16, 1.0);   // Lub 2
    addBeat(1.22, 78, 44, 21, 0.72);  // Dub 2
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.15, 0.9), sampleRate, 0.74, 420);
  }

  // 16) Tiếng sấm rền từ xa (Distant Thunder)
  if (canonicalId === "distant_thunder") {
    const dur = 2.8;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const rumble = applyBiquad(pink, sampleRate, "lowpass", 190, 0.85);
    const crack = applyBiquad(pink, sampleRate, "bandpass", 420, 0.9);
    const out = new Float32Array(len);
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const swell1 = Math.exp(-Math.pow((t - 0.32) / 0.22, 2)) * 1.1;
      const swell2 = Math.exp(-Math.pow((t - 1.05) / 0.38, 2)) * 0.85;
      const swell3 = Math.exp(-Math.pow((t - 1.85) / 0.45, 2)) * 0.55;
      const crackEnv = Math.exp(-Math.pow((t - 0.26) / 0.12, 2)) * 0.35;
      out[i] = rumble[i] * 2.8 * (swell1 + swell2 + swell3) + crack[i] * crackEnv;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.32, 1.6), sampleRate, 0.72, 1200);
  }

  // 17) Tiếng gió rít nhẹ (Howling Wind)
  if (canonicalId === "howling_wind") {
    const dur = 2.6;
    const len = Math.floor(sampleRate * dur);
    const pink = generatePinkNoise(len, rand);
    const airBed = applyBiquad(pink, sampleRate, "lowpass", 480, 0.7);
    const out = new Float32Array(len);
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < len; i++) {
      const u = i / len;
      const whistleHz = 360 + 220 * Math.sin(Math.PI * u);
      const w0 = (2 * Math.PI * whistleHz) / sampleRate;
      const alpha = Math.sin(w0) / (2 * 11.5); // smooth howling bandpass Q
      const a0 = 1 + alpha;
      const b0 = alpha / a0, b2 = -alpha / a0;
      const a1 = (-2 * Math.cos(w0)) / a0, a2 = (1 - alpha) / a0;
      const x0 = pink[i];
      const y0 = b0 * x0 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = x0; y2 = y1; y1 = y0;

      const gustEnv = Math.pow(Math.sin(Math.PI * u), 1.35);
      out[i] = (airBed[i] * 0.9 + y0 * 0.55) * gustEnv;
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.25, 1.3), sampleRate, 0.6, 3600);
  }

  // 18) Tiếng chuông gió (Wind Chimes: dreamy pentatonic aluminum/bamboo chimes)
  if (canonicalId === "wind_chimes") {
    const dur = 2.3;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    const strikes = [
      { t: 0.08, hz: 1046.5, amp: 0.65 }, // C6
      { t: 0.24, hz: 1318.5, amp: 0.72 }, // E6
      { t: 0.42, hz: 1568.0, amp: 0.68 }, // G6
      { t: 0.68, hz: 1174.7, amp: 0.55 }, // D6
      { t: 0.92, hz: 1760.0, amp: 0.62 }, // A6
      { t: 1.18, hz: 1318.5, amp: 0.48 }, // E6
      { t: 1.44, hz: 1046.5, amp: 0.4 },  // C6
    ];
    for (const st of strikes) {
      const idx0 = Math.floor(st.t * sampleRate);
      for (let k = 0; idx0 + k < len && k < Math.floor(sampleRate * 1.4); k++) {
        const dt = k / sampleRate;
        const att = Math.min(1, dt / 0.004);
        const tube =
          Math.sin(2 * Math.PI * st.hz * dt) * 0.75 * Math.exp(-dt * 2.4) +
          Math.sin(2 * Math.PI * st.hz * 2.756 * dt) * 0.14 * Math.exp(-dt * 5.2);
        out[idx0 + k] += tube * att * st.amp;
      }
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.28, 1.3), sampleRate, 0.56, 6200);
  }

  // 19) Tiếng phép thuật lấp lánh (Magic Sparkle: ascending pentatonic harp/celesta glissando)
  if (canonicalId === "magic_sparkle") {
    const dur = 1.75;
    const len = Math.floor(sampleRate * dur);
    const out = new Float32Array(len);
    const notes = [523.25, 659.25, 783.99, 987.77, 1174.66, 1318.51, 1567.98, 1975.53, 2349.32, 2637.02];
    for (let n = 0; n < notes.length; n++) {
      const t0 = 0.05 + n * 0.075;
      const idx0 = Math.floor(t0 * sampleRate);
      const hz = notes[n];
      for (let k = 0; idx0 + k < len && k < Math.floor(sampleRate * 1.0); k++) {
        const dt = k / sampleRate;
        const att = Math.min(1, dt / 0.004);
        const shimmer =
          Math.sin(2 * Math.PI * hz * dt) * 0.65 * Math.exp(-dt * 2.9) +
          Math.sin(2 * Math.PI * hz * 2.0 * dt) * 0.22 * Math.exp(-dt * 4.5);
        out[idx0 + k] += shimmer * att * (0.65 + (n / notes.length) * 0.35);
      }
    }
    return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.3, 1.35), sampleRate, 0.58, 6800);
  }

  // 20) Tiếng giọt nước rơi / văng nước (Water Drop / Splash: authentic Minnaert bubble chirp + echo)
  const dur = 1.25;
  const len = Math.floor(sampleRate * dur);
  const out = new Float32Array(len);
  const pink = generatePinkNoise(len, rand);
  // Subtle micro-splash impulse right as drop touches surface
  const impactIdx = Math.floor(0.06 * sampleRate);
  for (let k = 0; k < Math.floor(sampleRate * 0.015); k++) {
    const dt = k / sampleRate;
    out[impactIdx + k] += pink[impactIdx + k] * Math.exp(-dt * 320) * 0.22;
  }
  // Classic resonant water bubble ("tõm!") sweeping gently UPWARDS in pitch
  let bubblePhase = 0;
  const bStart = Math.floor(0.065 * sampleRate);
  const bLen = Math.floor(sampleRate * 0.09);
  for (let k = 0; k < bLen; k++) {
    const dt = k / sampleRate;
    const u = k / bLen;
    const hz = 520 + 620 * Math.pow(u, 0.7);
    bubblePhase += (2 * Math.PI * hz) / sampleRate;
    const env = Math.min(1, dt / 0.0025) * Math.exp(-dt * 48);
    out[bStart + k] += Math.sin(bubblePhase) * env * 0.85;
  }
  return polishAndNormalizeSfx(applyWarmRoomReverb(out, sampleRate, 0.34, 1.65), sampleRate, 0.62, 5200);
}

const sfxWavCache = new Map<BuiltinSfxId, ArrayBuffer>();

export function getBuiltinSfxWavBuffer(sfxId: BuiltinSfxId, sampleRate = 24000): ArrayBuffer {
  const canonicalId: BuiltinSfxId =
    sfxId === "door_open" ? "door_creak" : sfxId === "bell" ? "bell_ding" : sfxId;
  if (sampleRate === 24000) {
    const hit = sfxWavCache.get(canonicalId);
    if (hit) return hit.slice(0);
  }
  const pcm = generateBuiltinSfxPcm(canonicalId, sampleRate);
  const wav = encodePcmToWavBuffer(pcm, sampleRate);
  if (sampleRate === 24000) {
    sfxWavCache.set(canonicalId, wav);
  }
  return wav.slice(0);
}

function crossfadeLoopSeam(out: Float32Array, seamSamples: number) {
  const seam = Math.min(Math.floor(out.length / 4), Math.max(1, seamSamples));
  for (let k = 0; k < seam; k++) {
    const alpha = k / seam;
    out[k] = out[k] * alpha + out[out.length - seam + k] * (1 - alpha);
  }
}

function normalizeLoopRms(out: Float32Array, targetRms = 0.16): Float32Array {
  let sumSq = 0;
  for (let i = 0; i < out.length; i++) {
    sumSq += out[i] * out[i];
  }
  const rms = Math.sqrt(sumSq / Math.max(1, out.length));
  if (rms > 1e-6) {
    const gain = Math.min(3.5, targetRms / rms);
    for (let i = 0; i < out.length; i++) {
      out[i] = Math.max(-0.92, Math.min(0.92, out[i] * gain));
    }
  }
  return out;
}

/**
 * Generates a seamlessly loopable 12-second 24kHz mono Float32 buffer for all 13 built-in 0-Token BGM tracks.
 */
export function generateBuiltinAmbientLoop(
  bgmId: Exclude<AmbientBgmId, "none" | "custom">,
  sampleRate = 24000
): Float32Array {
  const durSec = 12;
  const len = Math.floor(sampleRate * durSec);
  const out = new Float32Array(len);

  let seed = 8011;
  for (let i = 0; i < bgmId.length; i++) {
    seed = (seed * 31 + bgmId.charCodeAt(i)) % 2147483647;
  }
  const rand = createSeededRand(seed);

  if (bgmId === "soft_music") {
    // Warm ambient electric-piano / pad chords (3s each: Cadd9, Fmaj7, Am7, G6)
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
        for (const hz of freqs) {
          sum += Math.sin(2 * Math.PI * hz * t) * 0.28 + Math.sin(2 * Math.PI * hz * 2 * t) * 0.05;
        }
        const idx = start + i;
        if (idx < len) out[idx] = sum * env * 0.35;
      }
    }
    return normalizeLoopRms(out, 0.16);
  }

  if (bgmId === "rain") {
    let b0 = 0, b1 = 0, b2 = 0, lp = 0;
    for (let i = 0; i < len; i++) {
      const white = rand() * 2 - 1;
      b0 = 0.996 * b0 + white * 0.09;
      b1 = 0.96 * b1 + white * 0.24;
      b2 = 0.65 * b2 + white * 0.42;
      const pink = (b0 + b1 + b2) * 0.22;
      lp = lp * 0.72 + pink * 0.28;
      out[i] = lp * 0.7;
    }
    for (let d = 0; d < 180; d++) {
      const pos = Math.floor(rand() * (len - 400));
      const freq = 900 + rand() * 1900;
      const amp = 0.04 + rand() * 0.08;
      for (let k = 0; k < 280; k++) {
        const dt = k / sampleRate;
        out[pos + k] += Math.sin(2 * Math.PI * freq * dt) * Math.exp(-dt * 120) * amp;
      }
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.15));
    return normalizeLoopRms(out, 0.16);
  }

  if (bgmId === "ocean") {
    let brown = 0, pink = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const white = rand() * 2 - 1;
      brown = brown * 0.97 + white * 0.03;
      pink = pink * 0.88 + white * 0.12;
      const wave1 = 0.35 + 0.65 * Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 6), 1.6);
      const foamMod = 0.25 + 0.75 * Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * (t - 0.6)) / 6), 2.4);
      out[i] = brown * 2.2 * wave1 + pink * 0.28 * foamMod;
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.25));
    return normalizeLoopRms(out, 0.16);
  }

  // 1) Tiếng mưa rơi trên mái kính (Rain on Window)
  if (bgmId === "rain_window") {
    let brown = 0, lp1 = 0, lp2 = 0;
    for (let i = 0; i < len; i++) {
      const white = rand() * 2 - 1;
      brown = brown * 0.986 + white * 0.014; // deep indoor enclosed rain warmth
      lp1 = lp1 * 0.88 + white * 0.12;
      lp2 = lp2 * 0.78 + lp1 * 0.22;
      const roomRes = Math.sin(2 * Math.PI * 105 * (i / sampleRate)) * brown * 0.25;
      out[i] = brown * 2.6 + lp2 * 0.48 + roomRes;
    }
    // Distinct glass-pane raindrops with subtle double-tap resonance
    for (let d = 0; d < 280; d++) {
      const pos = Math.floor(rand() * (len - 520));
      const freq = 1050 + rand() * 2100;
      const amp = 0.045 + rand() * 0.095;
      for (let k = 0; k < 260; k++) {
        const dt = k / sampleRate;
        const ring = Math.sin(2 * Math.PI * freq * dt) * Math.exp(-dt * 145);
        const glassTick = Math.sin(2 * Math.PI * (freq * 1.48) * dt) * Math.exp(-dt * 240) * 0.4;
        out[pos + k] += (ring + glassTick) * amp;
      }
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.2));
    return normalizeLoopRms(out, 0.16);
  }

  // 2) Sóng biển đêm và gió khơi (Ocean Waves & Sea Breeze)
  if (bgmId === "ocean_breeze") {
    let brown = 0, windLp = 0, foamLp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const white = rand() * 2 - 1;
      brown = brown * 0.978 + white * 0.022;
      windLp = windLp * 0.92 + white * 0.08;
      foamLp = foamLp * 0.8 + white * 0.2;

      const surf = 0.25 + 0.75 * Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * t) / 6), 1.85);
      const recedeFoam = 0.18 + 0.82 * Math.pow(0.5 - 0.5 * Math.cos((2 * Math.PI * (t - 0.85)) / 6), 2.5);
      const seaBreeze = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 12 + 0.9));
      const breezeWhistle = Math.sin(2 * Math.PI * (190 + 35 * Math.sin((2 * Math.PI * t) / 4)) * t) * windLp * 0.35;

      out[i] = brown * 2.5 * surf + foamLp * 0.24 * recedeFoam + windLp * 0.45 * seaBreeze + breezeWhistle;
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.35));
    return normalizeLoopRms(out, 0.16);
  }

  // 3) Nhạc Lo-fi không lời (Lo-fi Chill Beats) — 80 BPM -> 4 bars cleanly in 12s
  if (bgmId === "lofi_chill") {
    const chords = [
      [174.61, 220.0, 261.63, 329.63, 392.0], // Fmaj9
      [164.81, 196.0, 246.94, 293.66],        // Em7
      [146.83, 174.61, 220.0, 261.63, 329.63],// Dm9
      [130.81, 164.81, 196.0, 246.94, 293.66],// Cmaj9
    ];
    const barSamples = Math.floor(len / 4);
    const beatSamples = Math.floor(barSamples / 4); // 0.75s/beat (80 BPM)
    let epLp = 0;
    let vinylLp = 0;

    for (let bar = 0; bar < 4; bar++) {
      const barStart = bar * barSamples;
      const freqs = chords[bar];
      for (let i = 0; i < barSamples; i++) {
        const idx = barStart + i;
        if (idx >= len) break;
        const tGlobal = idx / sampleRate;
        const tBar = i / sampleRate;
        // Subtle vinyl wow pitch wobble
        const wow = 1 + 0.0022 * Math.sin(2 * Math.PI * 0.55 * tGlobal);
        const chordEnv = Math.min(1, tBar / 0.06) * Math.exp(-tBar * 0.38);

        let ep = 0;
        for (const f of freqs) {
          ep += Math.sin(2 * Math.PI * f * wow * tBar) * 0.24 + Math.sin(2 * Math.PI * f * 2 * wow * tBar) * 0.035;
        }
        epLp = epLp * 0.76 + ep * 0.24;

        // Warm vinyl hiss floor
        const w = rand() * 2 - 1;
        vinylLp = vinylLp * 0.9 + w * 0.1;
        out[idx] = epLp * chordEnv * 0.9 + vinylLp * 0.04;
      }

      // Soft Lo-fi Kick (beat 1 & syncopated beat 2.5 & beat 3)
      for (const beatOffset of [0, 1.5, 2]) {
        const hitPos = barStart + Math.floor(beatOffset * beatSamples);
        for (let k = 0; k < Math.floor(sampleRate * 0.24); k++) {
          const idx = hitPos + k;
          if (idx >= len) break;
          const dt = k / sampleRate;
          const f = 52 + 78 * Math.exp(-dt * 28);
          out[idx] += Math.sin(2 * Math.PI * f * dt) * Math.exp(-dt * 12) * 0.34;
        }
      }

      // Soft Brushed Snare (beats 2 & 4)
      for (const beatOffset of [1, 3]) {
        const hitPos = barStart + Math.floor(beatOffset * beatSamples);
        let snLp = 0;
        for (let k = 0; k < Math.floor(sampleRate * 0.14); k++) {
          const idx = hitPos + k;
          if (idx >= len) break;
          const dt = k / sampleRate;
          const n = rand() * 2 - 1;
          snLp = snLp * 0.78 + n * 0.22;
          const thump = Math.sin(2 * Math.PI * 185 * dt) * Math.exp(-dt * 32);
          out[idx] += (snLp * 0.65 + thump * 0.35) * Math.exp(-dt * 20) * 0.18;
        }
      }
    }

    // Subtle nostalgic vinyl crackle pops
    for (let p = 0; p < 70; p++) {
      const pos = Math.floor(rand() * (len - 40));
      const amp = (0.04 + rand() * 0.06) * (rand() > 0.5 ? 1 : -1);
      for (let k = 0; k < 24; k++) {
        out[pos + k] += amp * Math.exp(-k / 4);
      }
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.08));
    return normalizeLoopRms(out, 0.16);
  }

  // 4) Tiếng lò sưởi tí tách (Crackling Fireplace)
  if (bgmId === "fireplace") {
    let emberBrown = 0, roarLp = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const white = rand() * 2 - 1;
      emberBrown = emberBrown * 0.99 + white * 0.01;
      roarLp = roarLp * 0.94 + white * 0.06;
      const flicker = 0.65 + 0.35 * Math.sin(2 * Math.PI * 0.42 * t + 0.5 * Math.sin(2 * Math.PI * 1.1 * t));
      out[i] = (emberBrown * 3.8 + roarLp * 0.35) * flicker;
    }
    // Random wood crackles & warm snaps
    for (let c = 0; c < 145; c++) {
      const pos = Math.floor(rand() * (len - 900));
      const isHeavySnap = rand() > 0.72;
      const decay = isHeavySnap ? 95 : 220;
      const freq = isHeavySnap ? 650 + rand() * 750 : 1800 + rand() * 2800;
      const amp = isHeavySnap ? 0.16 + rand() * 0.18 : 0.07 + rand() * 0.1;
      let snapLp = 0;
      const dur = isHeavySnap ? 650 : 280;
      for (let k = 0; k < dur; k++) {
        const dt = k / sampleRate;
        const raw = (rand() * 2 - 1) * 0.65 + Math.sin(2 * Math.PI * freq * dt) * 0.35;
        snapLp = snapLp * 0.5 + raw * 0.5;
        out[pos + k] += snapLp * Math.exp(-dt * decay) * amp;
      }
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.2));
    return normalizeLoopRms(out, 0.16);
  }

  // 5) Rừng sâu và suối chảy (Forest & Stream)
  if (bgmId === "forest_stream") {
    let streamPink = 0, waterLp = 0, leafHp = 0, prevW = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const w = rand() * 2 - 1;
      streamPink = streamPink * 0.92 + w * 0.08;
      waterLp = waterLp * 0.75 + streamPink * 0.25;
      const leafMod = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin((2 * Math.PI * t) / 4), 1.7);
      const hp = w - prevW * 0.78;
      prevW = w;
      leafHp = leafHp * 0.7 + hp * 0.3;

      const babbleMod = 0.72 + 0.28 * Math.sin(2 * Math.PI * 2.4 * t) * Math.cos(2 * Math.PI * 0.9 * t);
      out[i] = waterLp * 1.15 * babbleMod + leafHp * 0.09 * leafMod;
    }
    // Gentle stream bubbles
    for (let b = 0; b < 95; b++) {
      const pos = Math.floor(rand() * (len - 900));
      const f0 = 380 + rand() * 520;
      const bLen = Math.floor(sampleRate * 0.032);
      for (let k = 0; k < bLen; k++) {
        const u = k / bLen;
        const hz = f0 + u * 260;
        out[pos + k] += Math.sin(2 * Math.PI * hz * (k / sampleRate)) * Math.sin(Math.PI * u) * 0.045;
      }
    }
    // Distant gentle forest bird chirps (4 spaced calls)
    const birdTimes = [1.4, 4.3, 7.6, 10.1];
    for (const bt of birdTimes) {
      const pos = Math.floor(bt * sampleRate);
      const chirpLen = Math.floor(sampleRate * 0.22);
      const fBase = 2350 + rand() * 750;
      for (let k = 0; k < chirpLen; k++) {
        if (pos + k >= len) break;
        const dt = k / sampleRate;
        const u = k / chirpLen;
        const f = fBase + 520 * Math.sin(Math.PI * 2 * u);
        const env = Math.sin(Math.PI * u) * Math.exp(-u * 1.2);
        out[pos + k] += Math.sin(2 * Math.PI * f * dt) * env * 0.055;
      }
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.25));
    return normalizeLoopRms(out, 0.16);
  }

  // 6) Piano tối giản (Soft Ambient Piano)
  if (bgmId === "soft_piano") {
    const notes = [
      { time: 0.2, hz: 261.63 }, // C4
      { time: 1.4, hz: 392.0 },  // G4
      { time: 2.8, hz: 493.88 }, // B4
      { time: 4.1, hz: 329.63 }, // E4
      { time: 5.5, hz: 440.0 },  // A4
      { time: 6.9, hz: 349.23 }, // F4
      { time: 8.3, hz: 523.25 }, // C5
      { time: 9.7, hz: 392.0 },  // G4
    ];
    for (const n of notes) {
      const start = Math.floor(n.time * sampleRate);
      const dur = Math.floor(sampleRate * 3.4);
      for (let k = 0; k < dur; k++) {
        const dt = k / sampleRate;
        const idx = (start + k) % len; // wraps reverb tail smoothly inside 12s loop!
        const att = Math.min(1, dt / 0.018);
        const body =
          Math.sin(2 * Math.PI * n.hz * dt) * 0.65 * Math.exp(-dt * 1.15) +
          Math.sin(2 * Math.PI * n.hz * 2 * dt) * 0.18 * Math.exp(-dt * 2.1) +
          Math.sin(2 * Math.PI * n.hz * 3 * dt) * 0.05 * Math.exp(-dt * 3.4);
        out[idx] += body * att * 0.28;
      }
    }
    return normalizeLoopRms(out, 0.15);
  }

  // 7) Không gian quán cà phê (Cozy Coffee Shop)
  if (bgmId === "coffee_shop") {
    let murmurA = 0, murmurB = 0, roomPink = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const w = rand() * 2 - 1;
      roomPink = roomPink * 0.94 + w * 0.06;
      murmurA = murmurA * 0.91 + w * 0.09;
      murmurB = murmurB * 0.85 + murmurA * 0.15;
      const chatterEnv = 0.55 + 0.45 * Math.sin(2 * Math.PI * 1.3 * t) * Math.cos(2 * Math.PI * 0.45 * t);
      const formantVoice =
        Math.sin(2 * Math.PI * (240 + 45 * Math.sin(2 * Math.PI * 1.9 * t)) * t) * murmurB * 0.42;
      out[i] = roomPink * 0.65 + (murmurB * 0.45 + formantVoice) * chatterEnv;
    }
    // Gentle ceramic cup / saucer clinks
    for (let c = 0; c < 8; c++) {
      const pos = Math.floor((0.9 + c * 1.42 + rand() * 0.35) * sampleRate);
      const clinkLen = Math.floor(sampleRate * 0.12);
      const f1 = 2650 + rand() * 450;
      const f2 = 4150 + rand() * 550;
      for (let k = 0; k < clinkLen; k++) {
        if (pos + k >= len) break;
        const dt = k / sampleRate;
        const env = Math.exp(-dt * 45);
        out[pos + k] +=
          (Math.sin(2 * Math.PI * f1 * dt) * 0.6 + Math.sin(2 * Math.PI * f2 * dt) * 0.4) * env * 0.09;
      }
    }
    // Distant espresso steam wand hiss (2 gentle swells)
    for (const sTime of [3.2, 8.8]) {
      const pos = Math.floor(sTime * sampleRate);
      const sLen = Math.floor(sampleRate * 1.1);
      let sHp = 0, prev = 0;
      for (let k = 0; k < sLen; k++) {
        if (pos + k >= len) break;
        const u = k / sLen;
        const w = rand() * 2 - 1;
        const hp = w - prev * 0.72;
        prev = w;
        sHp = sHp * 0.65 + hp * 0.35;
        out[pos + k] += sHp * Math.sin(Math.PI * u) * 0.05;
      }
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.2));
    return normalizeLoopRms(out, 0.15);
  }

  // 8) Âm thanh không gian trầm (Deep Ambient Pad)
  if (bgmId === "deep_pad") {
    // Seamless 12s harmonic drift: periods are exact divisors of 12s so wrap is phase-continuous
    const layers = [
      { hz: 65.41, amp: 0.38, modCycles: 1 },  // C2
      { hz: 98.0, amp: 0.28, modCycles: 2 },   // G2
      { hz: 146.83, amp: 0.2, modCycles: 3 },  // D3
      { hz: 155.56, amp: 0.16, modCycles: 2 }, // Eb3
      { hz: 233.08, amp: 0.1, modCycles: 1 },  // Bb3
    ];
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      let val = 0;
      for (let l = 0; l < layers.length; l++) {
        const layer = layers[l];
        const lfo = 0.55 + 0.45 * Math.sin((2 * Math.PI * layer.modCycles * t) / durSec + l * 1.1);
        const detune = 1 + 0.0018 * Math.sin((2 * Math.PI * t) / durSec + l);
        val += Math.sin(2 * Math.PI * layer.hz * detune * t) * layer.amp * lfo;
      }
      out[i] = val;
    }
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.3));
    return normalizeLoopRms(out, 0.16);
  }

  // 9) Đêm tĩnh mịch và tiếng dế kêu (Quiet Night & Crickets)
  if (bgmId === "night_crickets") {
    let nightAir = 0;
    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const w = rand() * 2 - 1;
      nightAir = nightAir * 0.975 + w * 0.025;
      const breeze = 0.55 + 0.45 * Math.sin((2 * Math.PI * t) / 6);
      out[i] = nightAir * 0.95 * breeze;
    }
    // Rhythmic nocturnal cricket chirps (4-pulse bursts)
    const addCricketTrain = (carrierHz: number, phaseOffsetSec: number, intervalSec: number, amp: number) => {
      for (let startSec = phaseOffsetSec; startSec < durSec - 0.3; startSec += intervalSec) {
        const pos = Math.floor(startSec * sampleRate);
        const burstLen = Math.floor(sampleRate * 0.16);
        for (let k = 0; k < burstLen; k++) {
          if (pos + k >= len) break;
          const dt = k / sampleRate;
          const pulseEnv = Math.pow(Math.max(0, Math.sin(Math.PI * 4 * (k / burstLen))), 1.6);
          const outer = Math.sin(Math.PI * (k / burstLen));
          out[pos + k] += Math.sin(2 * Math.PI * carrierHz * dt) * pulseEnv * outer * amp;
        }
      }
    };
    addCricketTrain(4080, 0.15, 0.88, 0.075);
    addCricketTrain(3680, 0.55, 1.15, 0.045);
    crossfadeLoopSeam(out, Math.floor(sampleRate * 0.2));
    return normalizeLoopRms(out, 0.14);
  }

  // 10) Âm thanh nâu và trắng (Brown & White Noise)
  let brown = 0, softWhiteLp = 0;
  for (let i = 0; i < len; i++) {
    const w = rand() * 2 - 1;
    brown = brown * 0.988 + w * 0.012;
    softWhiteLp = softWhiteLp * 0.58 + w * 0.42; // gently rolled-off airy white noise
    out[i] = brown * 3.4 + softWhiteLp * 0.14;
  }
  crossfadeLoopSeam(out, Math.floor(sampleRate * 0.2));
  return normalizeLoopRms(out, 0.16);
}

const bgmWavCache = new Map<string, ArrayBuffer>();

/**
 * Returns a cached WAV ArrayBuffer for quick 0-Token BGM preview playback in the UI.
 */
export function getBuiltinBgmWavBuffer(
  bgmId: Exclude<AmbientBgmId, "none" | "custom">,
  sampleRate = 24000
): ArrayBuffer {
  const key = `${bgmId}:${sampleRate}`;
  const hit = bgmWavCache.get(key);
  if (hit) return hit.slice(0);
  const floatLoop = generateBuiltinAmbientLoop(bgmId, sampleRate);
  const pcm = new Int16Array(floatLoop.length);
  for (let i = 0; i < floatLoop.length; i++) {
    const v = Math.max(-1, Math.min(1, floatLoop[i]));
    pcm[i] = v < 0 ? Math.round(v * 32768) : Math.round(v * 32767);
  }
  const wav = encodePcmToWavBuffer(pcm, sampleRate);
  bgmWavCache.set(key, wav);
  return wav.slice(0);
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
