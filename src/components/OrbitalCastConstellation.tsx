import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { Pause, Play, Plus, X } from "lucide-react";
import { SIREN_ASSETS } from "../assets/sirenAssets";
import {
  ACOUSTIC_PRESETS,
  AcousticPresetId,
  DetectedCharacter,
  EMOTION_PRESETS,
  SubtitleCue,
  VOICE_CATALOG,
  VoiceId,
  VoiceSynthesisMode,
} from "../types/studio";
import type { TimelineTrackItem } from "../shared/scriptParser";
import { formatTimecode } from "../utils/audioEngine";
import { computeScaledCues } from "../utils/subtitleExporter";
import { GoldDossierCorners, MiniSirenWave } from "./SirenChrome";

interface OrbitalCastConstellationProps {
  characters: DetectedCharacter[];
  tracks: TimelineTrackItem[];
  estimatedTotalSec: number;
  voiceMode: VoiceSynthesisMode;
  onChangeVoiceMode: (mode: VoiceSynthesisMode) => void;
  maleVoice: VoiceId;
  onChangeMaleVoice: (v: VoiceId) => void;
  femaleVoice: VoiceId;
  onChangeFemaleVoice: (v: VoiceId) => void;
  singleVoice: VoiceId;
  onChangeSingleVoice: (v: VoiceId) => void;
  onAssignCharacterVoice: (charKey: string, voice: VoiceId) => void;
  onToggleCharacterGender: (charKey: string, gender: "male" | "female") => void;
  onAddRoleTemplate: (name: string, gender: "male" | "female") => void;
  selectedEmotionIdx: number;
  onChangeEmotionIdx: (idx: number) => void;
  globalSpeed: number;
  onChangeGlobalSpeed: (val: number) => void;
  globalPitch: number;
  onChangeGlobalPitch: (val: number) => void;
  pauseBetweenMs: number;
  acousticPreset: AcousticPresetId;
  estimatedApiCalls: number;
  masterAudioUrl: string | null;
  masterDurationSec: number;
  baseDurationSec: number;
  cues: SubtitleCue[];
  isGenerating: boolean;
  onGenerateVoice: () => void;
  onBackToScript: () => void;
}

interface DialogueLink {
  fromKey: string;
  toKey: string;
  bidirectional: boolean;
  label: string;
}

interface DossierLineItem {
  id: string;
  lineIndex: number;
  lineNumber: number;
  text: string;
  emotionHint: string;
  startSec: number;
  endSec: number;
  accurate: boolean;
}

const SATELLITE_SLOTS: { xPct: number; yPct: number }[] = [
  { xPct: 12, yPct: 74 }, // Bottom-left (Narrator)
  { xPct: 80, yPct: 22 }, // Top-right (Captain)
  { xPct: 87, yPct: 56 }, // Mid-right (Chorus)
  { xPct: 13, yPct: 26 }, // Top-left
  { xPct: 28, yPct: 88 }, // Lower-left
  { xPct: 79, yPct: 84 }, // Lower-right
];

const ORBITAL_SPARKLES: { cx: number; cy: number; r: number; o: number }[] = [
  { cx: 112, cy: 232, r: 2.2, o: 0.7 },
  { cx: 174, cy: 134, r: 3.1, o: 0.85 },
  { cx: 295, cy: 84, r: 1.8, o: 0.6 },
  { cx: 536, cy: 102, r: 2.4, o: 0.75 },
  { cx: 642, cy: 168, r: 3.2, o: 0.9 },
  { cx: 684, cy: 298, r: 2.0, o: 0.65 },
  { cx: 598, cy: 404, r: 2.8, o: 0.8 },
  { cx: 486, cy: 448, r: 1.9, o: 0.6 },
  { cx: 248, cy: 446, r: 2.6, o: 0.75 },
  { cx: 164, cy: 416, r: 2.1, o: 0.7 },
  { cx: 88, cy: 332, r: 2.9, o: 0.85 },
  { cx: 422, cy: 70, r: 2.0, o: 0.55 },
];

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(
  cx: number,
  cy: number,
  r: number,
  startAngle: number,
  endAngle: number,
  clockwise = true
) {
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const delta = Math.abs(endAngle - startAngle);
  const largeArcFlag = delta <= 180 ? "0" : "1";
  const sweepFlag = clockwise ? "1" : "0";
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArcFlag} ${sweepFlag} ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function getSpotlightArtwork(char: DetectedCharacter): string {
  if (char.roleType === "narrator" || char.roleType === "title") {
    return SIREN_ASSETS.orbGoldAstrolabe;
  }
  return char.gender === "female"
    ? SIREN_ASSETS.spotlightSiren
    : SIREN_ASSETS.spotlightCaptain;
}

function getSatelliteOrbArtwork(char: DetectedCharacter, idx: number): string {
  if (char.roleType === "narrator" || char.roleType === "title") {
    return SIREN_ASSETS.orbGoldAstrolabe;
  }
  if (char.gender === "male") {
    return SIREN_ASSETS.orbPearlSilver;
  }
  return idx % 2 === 0 ? SIREN_ASSETS.orbVioletMist : SIREN_ASSETS.orbGoldAstrolabe;
}

export const OrbitalCastConstellation: React.FC<OrbitalCastConstellationProps> = ({
  characters,
  tracks,
  estimatedTotalSec,
  voiceMode,
  onChangeVoiceMode,
  maleVoice,
  femaleVoice,
  singleVoice,
  onChangeSingleVoice,
  onAssignCharacterVoice,
  onToggleCharacterGender,
  onAddRoleTemplate,
  selectedEmotionIdx,
  onChangeEmotionIdx,
  globalSpeed,
  onChangeGlobalSpeed,
  globalPitch,
  onChangeGlobalPitch,
  pauseBetweenMs,
  acousticPreset,
  estimatedApiCalls,
  masterAudioUrl,
  masterDurationSec,
  baseDurationSec,
  cues,
  isGenerating,
  onGenerateVoice,
  onBackToScript,
}) => {
  const uid = useId().replace(/:/g, "");
  const [selectedCharKey, setSelectedCharKey] = useState<string>(
    () => characters.find((c) => c.roleType === "character")?.key || characters[0]?.key || ""
  );
  const [summonOpen, setSummonOpen] = useState(false);
  const [summonName, setSummonName] = useState("");
  const [summonGender, setSummonGender] = useState<"male" | "female">("female");
  const [summonVoice, setSummonVoice] = useState<VoiceId>("Kore");

  const [auditionPlayingKey, setAuditionPlayingKey] = useState<string | null>(null);
  const auditionAudioRef = useRef<HTMLAudioElement | null>(null);

  const ensembleAudioRef = useRef<HTMLAudioElement | null>(null);
  const ensembleGraphRef = useRef<{
    el: HTMLAudioElement;
    ctx: AudioContext;
    analyser: AnalyserNode;
    freqData: Uint8Array<ArrayBuffer>;
  } | null>(null);
  const tideCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const tideContainerRef = useRef<HTMLDivElement | null>(null);
  const [isEnsemblePlaying, setIsEnsemblePlaying] = useState(false);
  const [ensembleTimeSec, setEnsembleTimeSec] = useState(0);
  const [ensembleAudioDuration, setEnsembleAudioDuration] = useState(masterDurationSec);
  const [activeLineId, setActiveLineId] = useState<string | null>(null);

  useEffect(() => {
    if (characters.length === 0) return;
    if (!characters.some((c) => c.key === selectedCharKey)) {
      const preferred =
        characters.find((c) => c.roleType === "character") || characters[0];
      setSelectedCharKey(preferred.key);
    }
  }, [characters, selectedCharKey]);

  useEffect(() => {
    setEnsembleAudioDuration(masterDurationSec);
  }, [masterDurationSec]);

  useEffect(() => {
    return () => {
      if (auditionAudioRef.current) {
        auditionAudioRef.current.pause();
        auditionAudioRef.current = null;
      }
      if (ensembleAudioRef.current) {
        ensembleAudioRef.current.pause();
      }
      if (ensembleGraphRef.current) {
        ensembleGraphRef.current.ctx.close().catch(() => {});
        ensembleGraphRef.current = null;
      }
    };
  }, []);

  const activeChar = useMemo(
    () =>
      characters.find((c) => c.key === selectedCharKey) ||
      characters[0] || {
        key: "default",
        name: "Người dẫn chuyện",
        gender: "female" as const,
        roleType: "narrator" as const,
        voiceName: femaleVoice,
        lineCount: 0,
        emotionHint: "Tự nhiên",
        sampleText: "Chưa có lời thoại nào trong kịch bản.",
      },
    [characters, selectedCharKey, femaleVoice]
  );

  const activeVoiceOption = useMemo(
    () => VOICE_CATALOG.find((v) => v.id === activeChar.voiceName) || VOICE_CATALOG[0],
    [activeChar.voiceName]
  );

  const satellites = useMemo(
    () => characters.filter((c) => c.key !== activeChar.key),
    [characters, activeChar.key]
  );

  const maxLineCount = useMemo(
    () => Math.max(1, ...characters.map((c) => c.lineCount)),
    [characters]
  );

  // Dialogue interaction links from the actual script
  const dialogueLinks = useMemo<DialogueLink[]>(() => {
    const turnSpeakers: { key: string; name: string }[] = [];
    for (const item of tracks) {
      if (item.type === "turn") {
        const last = turnSpeakers[turnSpeakers.length - 1];
        if (!last || last.key !== item.turn.characterKey) {
          turnSpeakers.push({ key: item.turn.characterKey, name: item.turn.speakerName });
        }
      }
    }
    const directed = new Set<string>();
    for (let i = 0; i < turnSpeakers.length - 1; i++) {
      const a = turnSpeakers[i];
      const b = turnSpeakers[i + 1];
      if (a.key !== b.key) {
        directed.add(`${a.key}>>>${b.key}`);
      }
    }

    const nameMap = new Map(characters.map((c) => [c.key, c.name]));
    const links: DialogueLink[] = [];
    const seenPairs = new Set<string>();

    for (const edge of directed) {
      const [fromKey, toKey] = edge.split(">>>");
      const pairId = [fromKey, toKey].sort().join("||");
      if (seenPairs.has(pairId)) continue;
      seenPairs.add(pairId);
      if (fromKey !== activeChar.key && toKey !== activeChar.key) continue;

      const reverse = directed.has(`${toKey}>>>${fromKey}`);
      const otherKey = fromKey === activeChar.key ? toKey : fromKey;
      const otherName = nameMap.get(otherKey) || otherKey;

      links.push({
        fromKey,
        toKey,
        bidirectional: reverse,
        label: reverse
          ? `${activeChar.name} ⇄ ${otherName}`
          : fromKey === activeChar.key
          ? `${activeChar.name} → ${otherName}`
          : `${otherName} → ${activeChar.name}`,
      });
    }
    return links.slice(0, 4);
  }, [tracks, characters, activeChar]);

  // Filtered Dossier Dialogue Items with timestamps
  const dossierLines = useMemo<DossierLineItem[]>(() => {
    const hasMaster = Boolean(masterAudioUrl) && cues.length > 0 && masterDurationSec > 0;
    const scaled = hasMaster
      ? computeScaledCues(cues, baseDurationSec, masterDurationSec)
      : [];
    const scaleRatio = hasMaster && baseDurationSec > 0 ? masterDurationSec / baseDurationSec : 1;
    const totalEst = Math.max(0.1, estimatedTotalSec);
    const targetDur = hasMaster ? masterDurationSec : totalEst;

    const results: DossierLineItem[] = [];
    let cueIdx = 0;
    let lastEndSec = 0;
    let estCursor = 0;
    let lineSeq = 1;

    for (const item of tracks) {
      if (item.type === "silence") {
        if (hasMaster) {
          lastEndSec = Math.min(masterDurationSec, lastEndSec + item.seconds * scaleRatio);
        } else {
          estCursor += item.seconds;
        }
        continue;
      }
      if (item.type === "sfx") {
        if (hasMaster) {
          const found = scaled.slice(cueIdx, cueIdx + 4).findIndex((c) => c.isSfx);
          if (found >= 0) {
            cueIdx += found + 1;
            lastEndSec = scaled[cueIdx - 1].endSec;
          } else {
            lastEndSec = Math.min(masterDurationSec, lastEndSec + item.durationSec * scaleRatio);
          }
        } else {
          estCursor += item.durationSec;
        }
        continue;
      }

      let startSec = 0;
      let endSec = 0;
      let accurate = false;

      if (hasMaster) {
        const snippet = item.turn.cleanText.slice(0, 16).toLowerCase();
        let foundIdx = -1;
        for (let j = cueIdx; j < Math.min(scaled.length, cueIdx + 6); j++) {
          const c = scaled[j];
          if (c.isSfx) continue;
          if (
            c.characterKey === item.turn.characterKey ||
            (snippet && c.text.toLowerCase().includes(snippet)) ||
            item.turn.isTitle
          ) {
            foundIdx = j;
            break;
          }
        }
        if (foundIdx >= 0) {
          startSec = scaled[foundIdx].startSec;
          endSec = scaled[foundIdx].endSec;
          cueIdx = foundIdx + 1;
          lastEndSec = endSec;
          accurate = true;
        } else {
          startSec = lastEndSec;
          endSec = Math.min(masterDurationSec, startSec + item.estimatedDurationSec * scaleRatio);
          lastEndSec = endSec;
        }
      } else {
        startSec = (estCursor / totalEst) * targetDur;
        estCursor += item.estimatedDurationSec;
        endSec = (estCursor / totalEst) * targetDur;
      }

      if (item.turn.characterKey === activeChar.key) {
        results.push({
          id: item.id,
          lineIndex: lineSeq++,
          lineNumber: item.turn.lineNumber,
          text: item.turn.cleanText,
          emotionHint: item.turn.emotionHint,
          startSec,
          endSec,
          accurate,
        });
      }
    }

    return results;
  }, [tracks, activeChar.key, masterAudioUrl, cues, baseDurationSec, masterDurationSec, estimatedTotalSec]);

  const stopAudition = () => {
    if (auditionAudioRef.current) {
      auditionAudioRef.current.onended = null;
      auditionAudioRef.current.pause();
      auditionAudioRef.current = null;
    }
    setAuditionPlayingKey(null);
  };

  const playVoiceSample = (keyId: string, voiceId: VoiceId) => {
    if (auditionPlayingKey === keyId) {
      stopAudition();
      return;
    }
    stopAudition();
    const voice = VOICE_CATALOG.find((v) => v.id === voiceId) || VOICE_CATALOG[0];
    const audio = new Audio(voice.sampleAudioUrl);
    audio.playbackRate = Math.max(0.65, Math.min(1.6, globalSpeed));
    auditionAudioRef.current = audio;
    audio.onended = () => stopAudition();
    audio.onerror = () => stopAudition();
    audio
      .play()
      .then(() => setAuditionPlayingKey(keyId))
      .catch(() => stopAudition());
  };

  const ensureEnsembleAnalyser = () => {
    const el = ensembleAudioRef.current;
    if (!el) return null;
    if (ensembleGraphRef.current && ensembleGraphRef.current.el === el) {
      if (ensembleGraphRef.current.ctx.state === "suspended") {
        ensembleGraphRef.current.ctx.resume().catch(() => {});
      }
      return ensembleGraphRef.current;
    }
    if (ensembleGraphRef.current) {
      ensembleGraphRef.current.ctx.close().catch(() => {});
      ensembleGraphRef.current = null;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const source = ctx.createMediaElementSource(el);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;
      source.connect(analyser);
      analyser.connect(ctx.destination);
      const freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
      const graph = { el, ctx, analyser, freqData };
      ensembleGraphRef.current = graph;
      return graph;
    } catch {
      return null;
    }
  };

  const spaceToggleRef = useRef<() => void>(() => {});

  const handleToggleEnsemblePlay = () => {
    if (!masterAudioUrl || !ensembleAudioRef.current) {
      playVoiceSample(`spotlight-${activeChar.key}`, activeChar.voiceName);
      return;
    }
    const el = ensembleAudioRef.current;
    if (isEnsemblePlaying) {
      el.pause();
      return;
    }
    stopAudition();
    ensureEnsembleAnalyser();
    el.play().catch(() => {});
  };

  spaceToggleRef.current = handleToggleEnsemblePlay;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null;
      const tag = active?.tagName?.toUpperCase() || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || active?.isContentEditable) {
        return;
      }
      if (e.code === "Space" || e.key === " ") {
        e.preventDefault();
        spaceToggleRef.current();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const handlePlayLine = (line: DossierLineItem) => {
    if (masterAudioUrl && ensembleAudioRef.current) {
      stopAudition();
      const el = ensembleAudioRef.current;
      ensureEnsembleAnalyser();
      el.currentTime = Math.max(0, line.startSec);
      setEnsembleTimeSec(line.startSec);
      setActiveLineId(line.id);
      el.play().catch(() => {});
    } else {
      setActiveLineId(line.id);
      playVoiceSample(`line-${line.id}`, activeChar.voiceName);
    }
  };

  const handleSeekTideWave = (clientX: number) => {
    if (!tideContainerRef.current || !ensembleAudioRef.current || !masterAudioUrl) return;
    const rect = tideContainerRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
    const targetSec = ratio * (ensembleAudioDuration || masterDurationSec || estimatedTotalSec);
    ensembleAudioRef.current.currentTime = targetSec;
    setEnsembleTimeSec(targetSec);
  };

  // Interactive SVG Curved Arc Dragging Helpers (viewBox 460x460, center 230,230)
  const arcSvgRef = useRef<SVGSVGElement | null>(null);
  const draggingArcRef = useRef<"speed" | "pitch" | "emotion" | null>(null);

  const updateArcFromPointer = (
    arcKind: "speed" | "pitch" | "emotion",
    clientX: number,
    clientY: number
  ) => {
    const svg = arcSvgRef.current;
    if (!svg) return;
    const rect = svg.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
    if (deg < 0) deg += 360;

    if (arcKind === "speed") {
      const clamped = Math.max(264, Math.min(326, deg));
      const t = (clamped - 264) / (326 - 264);
      const val = Math.round((0.5 + t * 1.5) * 20) / 20;
      onChangeGlobalSpeed(Math.max(0.5, Math.min(2.0, val)));
    } else if (arcKind === "pitch") {
      const clamped = Math.max(50, Math.min(130, deg));
      const t = 1 - (clamped - 50) / (130 - 50);
      const val = Math.round(-6 + t * 12);
      onChangeGlobalPitch(Math.max(-6, Math.min(6, val)));
    } else if (arcKind === "emotion") {
      const clamped = Math.max(198, Math.min(248, deg));
      const t = (clamped - 198) / (248 - 198);
      const idx = Math.round(t * (EMOTION_PRESETS.length - 1));
      onChangeEmotionIdx(Math.max(0, Math.min(EMOTION_PRESETS.length - 1, idx)));
    }
  };

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      if (!draggingArcRef.current) return;
      updateArcFromPointer(draggingArcRef.current, e.clientX, e.clientY);
    };
    const onUp = () => {
      draggingArcRef.current = null;
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };
  });

  // Medallion Arc Geometry (viewBox 460x460, center 230,230, main arc radius 176)
  const ARC_R = 176;
  const CX = 230;
  const CY = 230;

  const speedRatio = (globalSpeed - 0.5) / 1.5;
  const speedAngle = 264 + speedRatio * 62;
  const speedBead = polarToCartesian(CX, CY, ARC_R, speedAngle);

  const pitchRatio = (globalPitch + 6) / 12;
  const pitchAngle = 130 - pitchRatio * 80;
  const pitchBead = polarToCartesian(CX, CY, ARC_R, pitchAngle);
  const pitchPlusPos = polarToCartesian(CX, CY, ARC_R + 2, 43);
  const pitchMinusPos = polarToCartesian(CX, CY, ARC_R + 2, 137);

  const emotionRatio =
    EMOTION_PRESETS.length > 1 ? selectedEmotionIdx / (EMOTION_PRESETS.length - 1) : 0;
  const emotionAngle = 198 + emotionRatio * 50;
  const emotionBead = polarToCartesian(CX, CY, ARC_R, emotionAngle);

  // Bottom Intertwined Gold + Turquoise + Violet Ensemble Tide Canvas matching image_e5c81af7.png
  useEffect(() => {
    const canvas = tideCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let rafId = 0;
    const startTs = performance.now();
    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;

    const draw = (now: number) => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth || 1200;
      const h = canvas.clientHeight || 96;
      if (canvas.width !== Math.floor(w * dpr) || canvas.height !== Math.floor(h * dpr)) {
        canvas.width = Math.floor(w * dpr);
        canvas.height = Math.floor(h * dpr);
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, w, h);

      const totalDur = Math.max(
        1,
        ensembleAudioDuration || masterDurationSec || estimatedTotalSec
      );
      const progress = masterAudioUrl ? Math.min(1, ensembleTimeSec / totalDur) : 0;
      const midY = h * 0.5;
      const elapsed = reduceMotion ? 0 : (now - startTs) * 0.001;

      let liveEnergy = 0;
      const activePlaying = isEnsemblePlaying || Boolean(auditionPlayingKey);
      if (isEnsemblePlaying && ensembleGraphRef.current) {
        const { analyser, freqData } = ensembleGraphRef.current;
        analyser.getByteFrequencyData(freqData);
        let sum = 0;
        for (let i = 0; i < 42; i++) sum += freqData[i];
        liveEnergy = sum / (42 * 255);
      } else if (activePlaying) {
        liveEnergy = 0.34 + 0.14 * Math.sin(elapsed * 4.5);
      }

      // Soft central glow under crescent button
      const centerGlow = ctx.createRadialGradient(w * 0.5, midY, 4, w * 0.5, midY, 170);
      centerGlow.addColorStop(0, "rgba(165, 243, 252, 0.24)");
      centerGlow.addColorStop(0.55, "rgba(250, 240, 215, 0.09)");
      centerGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = centerGlow;
      ctx.fillRect(w * 0.5 - 180, 0, 360, h);

      // Intertwined sinuous gold, turquoise, and violet wave strands
      const ribbons = [
        { color: "#f6dfaa", glow: "rgba(246,223,170,0.7)", freq: 0.014, phase: 0.3, amp: 18, width: 1.9 },
        { color: "#72f1e8", glow: "rgba(114,241,232,0.72)", freq: 0.018, phase: 1.9, amp: 15, width: 1.6 },
        { color: "#c9b8ff", glow: "rgba(201,184,255,0.65)", freq: 0.012, phase: 3.7, amp: 16, width: 1.5 },
        { color: "#ffecc2", glow: "rgba(255,236,194,0.45)", freq: 0.022, phase: 5.1, amp: 9, width: 1.1 },
      ];

      for (const rib of ribbons) {
        ctx.save();
        ctx.beginPath();
        for (let x = 0; x <= w; x += 3) {
          const norm = x / w;
          const env = Math.pow(Math.sin(norm * Math.PI), 0.7);
          const centerPinch = Math.abs(norm - 0.5) < 0.045 ? 0.25 : 1;
          const motionAmp = rib.amp * (0.78 + liveEnergy * 1.4) * env * centerPinch;
          const y =
            midY +
            Math.sin(x * rib.freq + elapsed * 1.35 + rib.phase) * motionAmp +
            Math.cos(x * rib.freq * 0.52 - elapsed * 0.95) * (motionAmp * 0.38);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = rib.color;
        ctx.lineWidth = rib.width;
        ctx.shadowColor = rib.glow;
        ctx.shadowBlur = 14;
        ctx.stroke();
        ctx.restore();
      }

      // Thin luminous horizon ruler with tick marks & end dots
      const lineGrad = ctx.createLinearGradient(0, 0, w, 0);
      lineGrad.addColorStop(0, "rgba(230, 211, 167, 0.35)");
      lineGrad.addColorStop(0.5, "rgba(255, 255, 255, 0.85)");
      lineGrad.addColorStop(1, "rgba(230, 211, 167, 0.35)");
      ctx.strokeStyle = lineGrad;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(14, midY);
      ctx.lineTo(w - 14, midY);
      ctx.stroke();

      // Horizon tick marks
      ctx.strokeStyle = "rgba(250, 240, 215, 0.36)";
      ctx.lineWidth = 1;
      const tickStep = Math.max(24, w / 42);
      for (let tx = 20; tx < w - 20; tx += tickStep) {
        const major = Math.round(tx / tickStep) % 5 === 0;
        const th = major ? 5 : 2.5;
        ctx.beginPath();
        ctx.moveTo(tx, midY - th);
        ctx.lineTo(tx, midY + th);
        ctx.stroke();
      }

      // Glowing terminal pearls at both ends of horizon
      for (const endX of [14, w - 14]) {
        ctx.fillStyle = "#faf0d7";
        ctx.shadowColor = "#faf0d7";
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(endX, midY, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }

      // Playhead bead when audio is playing/scrubbed
      if (masterAudioUrl && progress > 0) {
        const px = 14 + progress * (w - 28);
        ctx.fillStyle = "#ffffff";
        ctx.shadowColor = "#67e8f9";
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(px, midY, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
      if (!reduceMotion) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [
    isEnsemblePlaying,
    auditionPlayingKey,
    ensembleTimeSec,
    ensembleAudioDuration,
    masterDurationSec,
    estimatedTotalSec,
    masterAudioUrl,
  ]);

  const activeAcousticLabel =
    ACOUSTIC_PRESETS.find((p) => p.id === acousticPreset)?.name || "Phòng thu chuẩn";
  const currentEmotion = EMOTION_PRESETS[selectedEmotionIdx] || EMOTION_PRESETS[0];
  const displayDuration = ensembleAudioDuration || masterDurationSec || estimatedTotalSec;
  const activeIsNarrator =
    activeChar.roleType === "narrator" || activeChar.roleType === "title";

  const handleConfirmSummon = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = summonName.trim();
    if (!clean) return;
    const key = clean.toLowerCase().replace(/\s+/g, "-");
    onAddRoleTemplate(clean, summonGender);
    onAssignCharacterVoice(key, summonVoice);
    setSelectedCharKey(key);
    setSummonName("");
    setSummonOpen(false);
  };

  const speedTextId = `speed-curve-${uid}`;
  const pitchTextId = `pitch-curve-${uid}`;
  const emotionTextId = `emotion-curve-${uid}`;
  const emotionHintPathId = `emotion-hint-${uid}`;

  return (
    <section className="relative flex-1 flex flex-col justify-between gap-2 min-h-[700px] bg-transparent border-0">
      {/* Hidden Master Audio Element for Ensemble + Dossier Line Playback */}
      {masterAudioUrl && (
        <audio
          ref={ensembleAudioRef}
          src={masterAudioUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = (e.currentTarget as HTMLAudioElement).duration;
            if (isFinite(d) && d > 0) setEnsembleAudioDuration(d);
          }}
          onTimeUpdate={(e) => setEnsembleTimeSec((e.currentTarget as HTMLAudioElement).currentTime)}
          onPlay={() => setIsEnsemblePlaying(true)}
          onPause={() => setIsEnsemblePlaying(false)}
          onEnded={() => {
            setIsEnsemblePlaying(false);
            setActiveLineId(null);
          }}
          className="hidden"
        />
      )}

      {/* TOP UNBOXED CELESTIAL HEADER STRIP */}
      <div className="relative z-20 flex flex-wrap items-start justify-between gap-3 pt-1">
        <div>
          <h2 className="font-display text-xl sm:text-[23px] font-medium tracking-[0.16em] text-[#f5e7c6] uppercase drop-shadow-[0_2px_12px_rgba(2,14,26,0.9)]">
            HỆ QUỸ ĐẠO DIỄN VIÊN
          </h2>
          <p className="text-[11px] font-mono tracking-[0.16em] text-[#a5f3fc]/80 uppercase mt-0.5">
            ORBITAL CAST CONSTELLATION · {characters.length} VAI · {Math.max(1, estimatedApiCalls)} API
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-full bg-[#061e30]/75 backdrop-blur-md p-0.5 border border-[rgba(230,211,167,0.3)]">
            <button
              type="button"
              onClick={() => onChangeVoiceMode("auto_multi")}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                voiceMode === "auto_multi"
                  ? "bg-gradient-to-r from-[#22d3ee]/28 to-[#e6d3a7]/25 text-white border border-[rgba(165,243,252,0.5)]"
                  : "text-[#bfe3f2] hover:text-white"
              }`}
            >
              Đa vai
            </button>
            <button
              type="button"
              onClick={() => onChangeVoiceMode("single")}
              className={`px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-all ${
                voiceMode === "single"
                  ? "bg-gradient-to-r from-[#c4b5fd]/28 to-[#67e8f9]/25 text-white border border-[rgba(196,181,253,0.5)]"
                  : "text-[#bfe3f2] hover:text-white"
              }`}
            >
              1 Giọng
            </button>
          </div>

          <button
            type="button"
            onClick={onBackToScript}
            className="px-3.5 py-1.5 rounded-full bg-[#061e30]/75 hover:bg-[#0e3957] backdrop-blur-md border border-[rgba(230,211,167,0.36)] text-xs font-medium text-[#faf0d7] whitespace-nowrap shrink-0 cursor-pointer transition-colors"
          >
            Quay lại Kịch Bản
          </button>
        </div>
      </div>

      {/* MAIN STAGE: LEFT-CENTER NOCTURNAL CONSTELLATION + RIGHT FLOATING ACTOR DOSSIER */}
      <div className="relative z-10 flex-1 grid grid-cols-1 xl:grid-cols-[1fr_400px] gap-6 items-center">
        {/* ================= LEFT-CENTER: ORBITAL CONSTELLATION ================= */}
        <div className="relative min-h-[500px] sm:min-h-[550px] flex items-center justify-center">
          {/* Ambient volumetric sunlight cone aligned with top ocean god-rays behind center medallion */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[520px] h-[520px] rounded-full opacity-75"
            style={{
              background:
                "radial-gradient(circle at 50% 44%, rgba(165, 243, 252, 0.24) 0%, rgba(56, 189, 248, 0.09) 42%, transparent 72%)",
            }}
          />

          {/* Sweeping Golden Elliptical Orbit Curves, Star Sparkles & Dialogue Threads */}
          <svg
            aria-hidden="true"
            viewBox="0 0 820 540"
            className="pointer-events-none hidden md:block absolute inset-0 w-full h-full"
            preserveAspectRatio="xMidYMid meet"
          >
            <defs>
              <linearGradient id={`orbitGrad-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#faf0d7" stopOpacity="0.58" />
                <stop offset="50%" stopColor="#67e8f9" stopOpacity="0.32" />
                <stop offset="100%" stopColor="#e6d3a7" stopOpacity="0.52" />
              </linearGradient>
              <filter id={`starGlow-${uid}`} x="-40%" y="-40%" width="180%" height="180%">
                <feGaussianBlur stdDeviation="2.4" result="b" />
                <feMerge>
                  <feMergeNode in="b" />
                  <feMergeNode in="SourceGraphic" />
                </feMerge>
              </filter>
            </defs>

            {/* Primary & Secondary Sweeping Golden Elliptical Orbits */}
            <ellipse
              cx="410"
              cy="272"
              rx="348"
              ry="194"
              fill="none"
              stroke={`url(#orbitGrad-${uid})`}
              strokeWidth="1.2"
              transform="rotate(-8 410 272)"
            />
            <ellipse
              cx="410"
              cy="272"
              rx="294"
              ry="166"
              fill="none"
              stroke="rgba(250, 240, 215, 0.28)"
              strokeWidth="0.9"
              strokeDasharray="3 5"
              transform="rotate(9 410 272)"
            />
            <ellipse
              cx="410"
              cy="272"
              rx="376"
              ry="216"
              fill="none"
              stroke="rgba(165, 243, 252, 0.16)"
              strokeWidth="0.8"
              transform="rotate(-3 410 272)"
            />

            {/* Tiny Celestial Sparkles / Dust Motes along the Orbits */}
            {ORBITAL_SPARKLES.map((sp, i) => (
              <g key={i} opacity={sp.o} filter={`url(#starGlow-${uid})`}>
                <circle cx={sp.cx} cy={sp.cy} r={sp.r * 0.55} fill="#fff7e2" />
                <path
                  d={`M ${sp.cx} ${sp.cy - sp.r * 2.2} L ${sp.cx + 0.6} ${sp.cy - 0.6} L ${sp.cx + sp.r * 2.2} ${sp.cy} L ${sp.cx + 0.6} ${sp.cy + 0.6} L ${sp.cx} ${sp.cy + sp.r * 2.2} L ${sp.cx - 0.6} ${sp.cy + 0.6} L ${sp.cx - sp.r * 2.2} ${sp.cy} L ${sp.cx - 0.6} ${sp.cy - 0.6} Z`}
                  fill="#faf0d7"
                />
              </g>
            ))}

            {/* Curved Dialogue Interaction Threads between Spotlight & Interacting Satellites */}
            {satellites.slice(0, SATELLITE_SLOTS.length).map((sat, idx) => {
              const slot = SATELLITE_SLOTS[idx];
              const link = dialogueLinks.find(
                (l) => l.fromKey === sat.key || l.toKey === sat.key
              );
              const sx = (slot.xPct / 100) * 820;
              const sy = (slot.yPct / 100) * 540;
              // Anchor near outer edge of spotlight medallion rather than behind center face
              const angleToSat = Math.atan2(sy - 272, sx - 410);
              const startX = 410 + Math.cos(angleToSat) * 145;
              const startY = 272 + Math.sin(angleToSat) * 145;
              const endX = sx - Math.cos(angleToSat) * 34;
              const endY = sy - Math.sin(angleToSat) * 34;
              const mx = (startX + endX) / 2;
              const my = (startY + endY) / 2 + (idx % 2 === 0 ? -38 : 34);

              return (
                <g key={sat.key}>
                  <path
                    d={`M ${startX.toFixed(1)} ${startY.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${endX.toFixed(1)} ${endY.toFixed(1)}`}
                    fill="none"
                    stroke={link ? "rgba(250, 240, 215, 0.56)" : "rgba(165, 243, 252, 0.2)"}
                    strokeWidth={link ? "1.1" : "0.75"}
                    strokeDasharray={link ? undefined : "2 5"}
                  />
                  {link && (
                    <>
                      <circle cx={startX} cy={startY} r="2.2" fill="#faf0d7" />
                      <circle cx={endX} cy={endY} r="2.2" fill="#faf0d7" />
                      <text
                        x={mx}
                        y={my + (idx % 2 === 0 ? -7 : 14)}
                        textAnchor="middle"
                        fill="#faf0d7"
                        fontSize="11.5"
                        fontFamily="'Cormorant Garamond', Georgia, serif"
                        letterSpacing="0.06em"
                        opacity="0.92"
                      >
                        {link.label}
                      </text>
                    </>
                  )}
                </g>
              );
            })}
          </svg>

          {/* CENTER ACTIVE SPOTLIGHT MEDALLION + CURVED <textPath> ARCS */}
          <div className="relative z-20 flex flex-col items-center">
            {/* Character Name & Role Title directly above Nacre Medallion */}
            <div className="text-center mb-1">
              <div className="font-display text-2xl sm:text-[28px] font-medium tracking-[0.14em] text-[#f9eed4] uppercase leading-tight drop-shadow-[0_2px_16px_rgba(103,232,249,0.4)]">
                {activeChar.name}
              </div>
              <div className="font-mono text-[10.5px] tracking-[0.22em] text-[#a5f3fc]/90 uppercase mt-0.5">
                {voiceMode === "single"
                  ? `1 GIỌNG · ${singleVoice}`
                  : activeChar.roleType === "narrator"
                  ? `DẪN CHUYỆN · ${activeVoiceOption.name}`
                  : activeChar.roleType === "title"
                  ? `TỰA ĐỀ · ${activeVoiceOption.name}`
                  : `VAI CHÍNH · ${activeVoiceOption.name}`}
              </div>
            </div>

            {/* Medallion + 3 Hugging Curved Arcs (420px desktop / 330px mobile) */}
            <div className="relative w-[330px] h-[330px] sm:w-[420px] sm:h-[420px] flex items-center justify-center">
              {/* Interactive Curved Arc Controls SVG with Curved <textPath> Typography */}
              <svg
                ref={arcSvgRef}
                viewBox="0 0 460 460"
                className="absolute inset-0 w-full h-full z-20 overflow-visible select-none"
              >
                <defs>
                  <linearGradient id={`arcSp-${uid}`} x1="0" y1="1" x2="0" y2="0">
                    <stop offset="0%" stopColor="#67e8f9" stopOpacity="0.45" />
                    <stop offset="100%" stopColor="#faf0d7" stopOpacity="0.98" />
                  </linearGradient>
                  <linearGradient id={`arcPt-${uid}`} x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#faf0d7" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.82" />
                  </linearGradient>
                  <linearGradient id={`arcEm-${uid}`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#c4b5fd" stopOpacity="0.72" />
                    <stop offset="100%" stopColor="#67e8f9" stopOpacity="0.98" />
                  </linearGradient>
                  <radialGradient id={`pearlBead-${uid}`} cx="35%" cy="32%" r="65%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="55%" stopColor="#f5eee0" />
                    <stop offset="100%" stopColor="#8ed4e8" />
                  </radialGradient>

                  {/* Curved SVG Text Paths matching reference layout */}
                  <path
                    id={speedTextId}
                    d={describeArc(CX, CY, 201, 260, 330, true)}
                    fill="none"
                  />
                  <path
                    id={pitchTextId}
                    d={describeArc(CX, CY, 201, 46, 134, true)}
                    fill="none"
                  />
                  {/* Bottom-left counter-clockwise path so curved text reads upright left-to-right */}
                  <path
                    id={emotionTextId}
                    d={describeArc(CX, CY, 202, 250, 196, false)}
                    fill="none"
                  />
                  <path
                    id={emotionHintPathId}
                    d={describeArc(CX, CY, 160, 246, 200, false)}
                    fill="none"
                  />
                </defs>

                {/* ===== 1. LEFT-UPPER ARC: SPEED (264°..326°) ===== */}
                <path
                  d={describeArc(CX, CY, ARC_R, 264, 326, true)}
                  fill="none"
                  stroke="rgba(165, 243, 252, 0.22)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    draggingArcRef.current = "speed";
                    updateArcFromPointer("speed", e.clientX, e.clientY);
                  }}
                />
                <path
                  d={describeArc(CX, CY, ARC_R, 264, speedAngle, true)}
                  fill="none"
                  stroke={`url(#arcSp-${uid})`}
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  className="pointer-events-none"
                />
                {Array.from({ length: 15 }).map((_, idx) => {
                  const a = 264 + idx * (62 / 14);
                  const p1 = polarToCartesian(CX, CY, 184, a);
                  const p2 = polarToCartesian(CX, CY, idx % 3 === 0 ? 193 : 189, a);
                  return (
                    <line
                      key={`sp-${idx}`}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke="rgba(250, 240, 215, 0.58)"
                      strokeWidth={idx % 3 === 0 ? "1.3" : "0.85"}
                    />
                  );
                })}
                <text
                  fill="#f8ecd0"
                  fontSize="11.5"
                  fontFamily="'Be Vietnam Pro', sans-serif"
                  fontWeight="500"
                  letterSpacing="0.14em"
                >
                  <textPath href={`#${speedTextId}`} startOffset="50%" textAnchor="middle">
                    TỐC ĐỘ · {globalSpeed.toFixed(2)}x
                  </textPath>
                </text>
                <circle
                  cx={speedBead.x}
                  cy={speedBead.y}
                  r="8.5"
                  fill={`url(#pearlBead-${uid})`}
                  stroke="rgba(255,255,255,0.9)"
                  strokeWidth="1.4"
                  className="cursor-grab active:cursor-grabbing drop-shadow-[0_0_12px_rgba(103,232,249,0.95)]"
                  onPointerDown={(e) => {
                    draggingArcRef.current = "speed";
                    updateArcFromPointer("speed", e.clientX, e.clientY);
                  }}
                />

                {/* ===== 2. RIGHT ARC: PITCH (50°..130°) ===== */}
                <path
                  d={describeArc(CX, CY, ARC_R, 50, 130, true)}
                  fill="none"
                  stroke="rgba(165, 243, 252, 0.24)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    draggingArcRef.current = "pitch";
                    updateArcFromPointer("pitch", e.clientX, e.clientY);
                  }}
                />
                <path
                  d={describeArc(CX, CY, ARC_R, pitchAngle, 130, true)}
                  fill="none"
                  stroke={`url(#arcPt-${uid})`}
                  strokeWidth="3.8"
                  strokeLinecap="round"
                  className="pointer-events-none"
                />
                {Array.from({ length: 17 }).map((_, idx) => {
                  const a = 50 + idx * (80 / 16);
                  const p1 = polarToCartesian(CX, CY, 159, a);
                  const p2 = polarToCartesian(CX, CY, idx % 4 === 0 ? 168 : 164, a);
                  return (
                    <line
                      key={`pt-${idx}`}
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke="rgba(250, 240, 215, 0.56)"
                      strokeWidth={idx % 4 === 0 ? "1.3" : "0.85"}
                    />
                  );
                })}
                <text
                  x={pitchPlusPos.x}
                  y={pitchPlusPos.y + 4}
                  textAnchor="middle"
                  fill="#faf0d7"
                  fontSize="13"
                  fontFamily="'JetBrains Mono', monospace"
                >
                  +
                </text>
                <text
                  x={pitchMinusPos.x}
                  y={pitchMinusPos.y + 4}
                  textAnchor="middle"
                  fill="#a5f3fc"
                  fontSize="14"
                  fontFamily="'JetBrains Mono', monospace"
                >
                  -
                </text>
                <text
                  fill="#f8ecd0"
                  fontSize="11.5"
                  fontFamily="'Be Vietnam Pro', sans-serif"
                  fontWeight="500"
                  letterSpacing="0.14em"
                >
                  <textPath href={`#${pitchTextId}`} startOffset="50%" textAnchor="middle">
                    CAO ĐỘ · {globalPitch > 0 ? `+${globalPitch}` : globalPitch} ST
                  </textPath>
                </text>
                <circle
                  cx={pitchBead.x}
                  cy={pitchBead.y}
                  r="8.5"
                  fill={`url(#pearlBead-${uid})`}
                  stroke="rgba(255,255,255,0.9)"
                  strokeWidth="1.4"
                  className="cursor-grab active:cursor-grabbing drop-shadow-[0_0_12px_rgba(250,240,215,0.95)]"
                  onPointerDown={(e) => {
                    draggingArcRef.current = "pitch";
                    updateArcFromPointer("pitch", e.clientX, e.clientY);
                  }}
                />

                {/* ===== 3. BOTTOM-LEFT ARC: EMOTION PRESET (198°..248°) ===== */}
                <path
                  d={describeArc(CX, CY, ARC_R, 198, 248, true)}
                  fill="none"
                  stroke="rgba(165, 243, 252, 0.22)"
                  strokeWidth="9"
                  strokeLinecap="round"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    draggingArcRef.current = "emotion";
                    updateArcFromPointer("emotion", e.clientX, e.clientY);
                  }}
                />
                <path
                  d={describeArc(CX, CY, ARC_R, 198, emotionAngle, true)}
                  fill="none"
                  stroke={`url(#arcEm-${uid})`}
                  strokeWidth="4"
                  strokeLinecap="round"
                  className="pointer-events-none"
                />
                <text
                  fill="#bfe3f2"
                  fontSize="9.5"
                  fontFamily="'Be Vietnam Pro', sans-serif"
                  opacity="0.82"
                >
                  <textPath href={`#${emotionHintPathId}`} startOffset="50%" textAnchor="middle">
                    {currentEmotion.shortLabel}
                  </textPath>
                </text>
                <text
                  fill="#f8ecd0"
                  fontSize="11"
                  fontFamily="'Be Vietnam Pro', sans-serif"
                  fontWeight="500"
                  letterSpacing="0.14em"
                >
                  <textPath href={`#${emotionTextId}`} startOffset="50%" textAnchor="middle">
                    SẮC THÁI GIỌNG
                  </textPath>
                </text>
                <circle
                  cx={emotionBead.x}
                  cy={emotionBead.y}
                  r="8.5"
                  fill={`url(#pearlBead-${uid})`}
                  stroke="rgba(255,255,255,0.9)"
                  strokeWidth="1.4"
                  className="cursor-grab active:cursor-grabbing drop-shadow-[0_0_12px_rgba(196,181,253,0.95)]"
                  onPointerDown={(e) => {
                    draggingArcRef.current = "emotion";
                    updateArcFromPointer("emotion", e.clientX, e.clientY);
                  }}
                />
              </svg>

              {/* Mother-of-Pearl Medallion Center Portrait */}
              <div className="relative z-10 w-[212px] h-[212px] sm:w-[272px] sm:h-[272px] rounded-full p-[16px] sm:p-[20px] nacre-medallion-ring flex items-center justify-center">
                <div className="relative w-full h-full rounded-full overflow-hidden border border-[#faf0d7]/85 bg-[#041422] shadow-[inset_0_0_24px_rgba(2,12,24,0.85)]">
                  <img
                    src={getSpotlightArtwork(activeChar)}
                    alt={activeChar.name}
                    referrerPolicy="no-referrer"
                    className={`w-full h-full object-cover transition-all duration-500 ${
                      activeIsNarrator ? "scale-[1.24]" : "scale-[1.06]"
                    }`}
                  />
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_30%_22%,rgba(255,255,255,0.16),transparent_52%)]"
                  />
                </div>

                {/* Pearl Audition Button + Concentric Turquoise Sonar Ripples at Bottom Rim */}
                <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 z-30 flex items-center justify-center">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[78px] h-[78px] rounded-full border border-[#67e8f9]/45 shadow-[0_0_18px_rgba(103,232,249,0.35)]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute w-[96px] h-[96px] rounded-full border border-[#a5f3fc]/22"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      playVoiceSample(`spotlight-${activeChar.key}`, activeChar.voiceName)
                    }
                    title={`Nghe thử giọng mẫu ${activeVoiceOption.name} (0 Token)`}
                    className={`relative w-13 h-13 sm:w-14 sm:h-14 rounded-full flex items-center justify-center cursor-pointer transition-transform hover:scale-110 border-2 border-white/95 ${
                      auditionPlayingKey === `spotlight-${activeChar.key}`
                        ? "bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#a5f3fc_55%,#22d3ee_100%)] shadow-[0_0_32px_#67e8f9]"
                        : "bg-[radial-gradient(circle_at_35%_30%,#ffffff_0%,#f8f0e3_55%,#b8c9d4_100%)] shadow-[0_0_24px_rgba(165,243,252,0.75)]"
                    }`}
                  >
                    {auditionPlayingKey === `spotlight-${activeChar.key}` ? (
                      <Pause className="w-5 h-5 text-[#08243a]" />
                    ) : (
                      <Play className="w-5 h-5 text-[#08243a] ml-0.5" />
                    )}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* BORDERLESS GLASS SATELLITE ORBS ON DESKTOP ORBITAL POSITIONS */}
          <div className="hidden md:block pointer-events-none absolute inset-0 z-20">
            {satellites.slice(0, SATELLITE_SLOTS.length).map((sat, idx) => {
              const slot = SATELLITE_SLOTS[idx];
              const sizePx = Math.round(
                62 + Math.min(1, sat.lineCount / maxLineCount) * 44
              ); // 62px..106px proportional to dialogue lineCount
              const isTargetedFirstOrb = idx === 0;
              const isTargetedSecondOrb = idx === 1;
              const isTargetedThirdOrb = idx === 2;
              const isCustomTransparentOrb =
                isTargetedFirstOrb || isTargetedSecondOrb || isTargetedThirdOrb;
              const orbUrl = isTargetedFirstOrb
                ? "/assets/aistudio/Gemini_Generated_Image_7ed16be70e5d915d_69552b77.png"
                : isTargetedSecondOrb
                ? "/assets/aistudio/Gemini_Generated_Image_bf7672b404d2a282_ab9e24df.png"
                : isTargetedThirdOrb
                ? "/assets/aistudio/Gemini_Generated_Image_5e808b41b5b82595_efd1ac22.png"
                : getSatelliteOrbArtwork(sat, idx);

              return (
                <button
                  key={sat.key}
                  type="button"
                  onClick={() => setSelectedCharKey(sat.key)}
                  style={{
                    left: `${slot.xPct}%`,
                    top: `${slot.yPct}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                  title={`Bấm để đưa ${sat.name} (${sat.lineCount} câu) vào tâm điểm`}
                  className="pointer-events-auto absolute flex flex-col items-center gap-1 group cursor-pointer"
                >
                  <div
                    style={{ width: `${sizePx}px`, height: `${sizePx}px` }}
                    className="orbital-satellite-orb relative flex items-center justify-center rounded-full"
                  >
                    <img
                      src={orbUrl}
                      alt={sat.name}
                      referrerPolicy="no-referrer"
                      style={isCustomTransparentOrb ? undefined : { mixBlendMode: "screen" }}
                      className={`w-full h-full object-contain select-none pointer-events-none ${
                        isTargetedFirstOrb || isTargetedSecondOrb ? "scale-[1.06]" : "scale-[1.18]"
                      }`}
                    />
                  </div>
                  {/* Unboxed Typography Directly Below Orb */}
                  <div className="text-center leading-tight mt-0.5">
                    <div className="font-display text-[13px] font-medium tracking-[0.14em] text-[#faf0d7] uppercase group-hover:text-white drop-shadow-[0_2px_8px_rgba(2,10,18,0.95)]">
                      {sat.name}
                    </div>
                    <div className="font-mono text-[10px] tracking-[0.14em] text-[#bfe3f2]/85 uppercase">
                      {sat.lineCount} CÂU
                    </div>
                  </div>
                </button>
              );
            })}

            {/* BARE SHINING 8-POINT GOLD STAR: + THÊM DIỄN VIÊN (NO PILL BOX!) */}
            <div
              style={{ left: "66%", top: "84%", transform: "translate(-50%, -50%)" }}
              className="pointer-events-auto absolute flex items-center"
            >
              <button
                type="button"
                onClick={() => setSummonOpen((v) => !v)}
                className="group inline-flex items-center gap-2 cursor-pointer transition-transform hover:scale-105"
              >
                {/* 8-Point Gold Diffraction Star Flare SVG */}
                <svg
                  aria-hidden="true"
                  viewBox="0 0 64 64"
                  className="w-11 h-11 orbital-star-twinkle drop-shadow-[0_0_16px_rgba(250,240,215,0.85)]"
                >
                  <defs>
                    <radialGradient id={`starCore-${uid}`} cx="50%" cy="50%" r="50%">
                      <stop offset="0%" stopColor="#ffffff" stopOpacity="1" />
                      <stop offset="35%" stopColor="#faf0d7" stopOpacity="0.85" />
                      <stop offset="100%" stopColor="#e6d3a7" stopOpacity="0" />
                    </radialGradient>
                  </defs>
                  <circle cx="32" cy="32" r="24" fill={`url(#starCore-${uid})`} opacity="0.55" />
                  <path
                    d="M32 4 L34.5 27.5 L58 32 L34.5 36.5 L32 60 L29.5 36.5 L6 32 L29.5 27.5 Z"
                    fill="#fff8e6"
                  />
                  <path
                    d="M17 17 L32 29 L47 17 L35 32 L47 47 L32 35 L17 47 L29 32 Z"
                    fill="#faf0d7"
                    opacity="0.85"
                  />
                </svg>
                <span className="font-display text-xs sm:text-[13px] font-semibold tracking-[0.16em] text-[#faf0d7] group-hover:text-white uppercase whitespace-nowrap drop-shadow-[0_2px_10px_rgba(2,12,22,0.95)]">
                  + THÊM DIỄN VIÊN
                </span>
              </button>

              {summonOpen && (
                <form
                  onSubmit={handleConfirmSummon}
                  className="absolute bottom-12 left-1/2 -translate-x-1/2 w-64 z-40 rounded-xl bg-[#072136]/95 backdrop-blur-xl border border-[rgba(230,211,167,0.5)] shadow-2xl p-3 space-y-2.5"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-[#faf0d7]">
                      Triệu hồi nhân vật mới
                    </span>
                    <button
                      type="button"
                      onClick={() => setSummonOpen(false)}
                      className="text-[#bfe3f2] hover:text-white cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <input
                    type="text"
                    placeholder="VD: Hải Ly, Thuyền Trưởng..."
                    value={summonName}
                    onChange={(e) => setSummonName(e.target.value)}
                    autoFocus
                    className="w-full px-2.5 py-1.5 rounded-lg bg-[#051828] border border-[rgba(165,243,252,0.35)] text-xs text-white focus:outline-none focus:border-[#67e8f9]"
                  />
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSummonGender("male");
                        setSummonVoice(maleVoice);
                      }}
                      className={`flex-1 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                        summonGender === "male"
                          ? "bg-[#67e8f9]/25 border-[#67e8f9] text-white"
                          : "bg-[#051828] border-white/15 text-[#bfe3f2]"
                      }`}
                    >
                      Nam
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSummonGender("female");
                        setSummonVoice(femaleVoice);
                      }}
                      className={`flex-1 py-1 rounded-md text-xs font-semibold border cursor-pointer ${
                        summonGender === "female"
                          ? "bg-[#c4b5fd]/25 border-[#c4b5fd] text-white"
                          : "bg-[#051828] border-white/15 text-[#bfe3f2]"
                      }`}
                    >
                      Nữ
                    </button>
                  </div>
                  <select
                    aria-label="Chọn giọng cho nhân vật mới"
                    value={summonVoice}
                    onChange={(e) => setSummonVoice(e.target.value as VoiceId)}
                    className="w-full px-2 py-1.5 rounded-lg bg-[#051828] border border-[rgba(165,243,252,0.35)] text-xs text-white"
                  >
                    {VOICE_CATALOG.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="w-full py-1.5 rounded-lg bg-gradient-to-r from-[#faf0d7] to-[#67e8f9] text-[#061c2e] text-xs font-bold cursor-pointer"
                  >
                    Thêm vào Kịch Bản &amp; Quỹ Đạo
                  </button>
                </form>
              )}
            </div>
          </div>

          {/* Mobile Responsive Satellite Switcher (< md) */}
          <div className="md:hidden w-full mt-6 flex flex-wrap items-center justify-center gap-3">
            {satellites.map((sat, idx) => (
              <button
                key={sat.key}
                type="button"
                onClick={() => setSelectedCharKey(sat.key)}
                className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#061e30]/75 border border-[rgba(230,211,167,0.32)] text-xs text-[#f4fbff] cursor-pointer"
              >
                <img
                  src={getSatelliteOrbArtwork(sat, idx)}
                  alt={sat.name}
                  referrerPolicy="no-referrer"
                  style={{ mixBlendMode: "screen" }}
                  className="w-7 h-7 rounded-full object-contain"
                />
                <span className="font-semibold">{sat.name}</span>
                <span className="font-mono text-[10px] text-[#a5f3fc]">
                  {sat.lineCount} câu
                </span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                const name = `Nhân vật ${characters.length + 1}`;
                onAddRoleTemplate(name, "female");
              }}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-[#faf0d7]/15 border border-[#faf0d7]/45 text-xs font-semibold text-[#faf0d7] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Thêm Diễn Viên
            </button>
          </div>
        </div>

        {/* ================= RIGHT: FLOATING GOLD-FILIGREE ACTOR DOSSIER ================= */}
        <aside className="siren-dossier-card relative rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4 max-h-[545px]">
          <GoldDossierCorners />

          {/* Dossier Top Metadata & Voice Preset Control */}
          <div className="relative z-10 space-y-2.5 pb-3 border-b border-[rgba(224,198,140,0.22)]">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-base sm:text-[18px] font-medium tracking-[0.1em] text-[#f5e7c6] uppercase">
                  HỒ SƠ THOẠI: {activeChar.name}
                </h3>
                <p className="text-[11px] text-[#bfe3f2]/80 mt-0.5">
                  Giọng lồng tiếng gán cho vai:
                </p>
              </div>
              <MiniSirenWave
                tone={activeChar.gender === "female" ? "amethyst" : "teal"}
                seed={activeChar.lineCount + 3}
              />
            </div>

            <div className="flex items-center gap-2">
              <select
                aria-label="Chọn giọng đọc cho nhân vật đang xem"
                value={voiceMode === "single" ? singleVoice : activeChar.voiceName}
                onChange={(e) => {
                  const nextV = e.target.value as VoiceId;
                  if (voiceMode === "single") {
                    onChangeSingleVoice(nextV);
                  } else {
                    onAssignCharacterVoice(activeChar.key, nextV);
                  }
                }}
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#041726]/90 border border-[rgba(224,198,140,0.34)] text-xs text-[#f4fbff] cursor-pointer focus:outline-none focus:border-[#67e8f9]"
              >
                {VOICE_CATALOG.map((v) => (
                  <option key={v.id} value={v.id} className="bg-[#061e30]">
                    {v.label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() =>
                  onToggleCharacterGender(
                    activeChar.key,
                    activeChar.gender === "female" ? "male" : "female"
                  )
                }
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer ${
                  activeChar.gender === "female"
                    ? "bg-[#c4b5fd]/18 border-[#c4b5fd]/45 text-[#ede9fe]"
                    : "bg-[#67e8f9]/18 border-[#67e8f9]/45 text-[#cffafe]"
                }`}
              >
                {activeChar.gender === "female" ? "Nữ" : "Nam"}
              </button>
            </div>

            {/* Subtle vocal trait micro-tags matching reference Dossier */}
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {[
                activeVoiceOption.tone,
                activeChar.emotionHint || currentEmotion.shortLabel,
                activeVoiceOption.sirenTitle,
                `${activeChar.lineCount} câu thoại`,
              ].map((trait) => (
                <span
                  key={trait}
                  className="px-2 py-0.5 rounded bg-[#0c2d45]/55 border border-[rgba(224,198,140,0.28)] text-[10.5px] text-[#e8dec5]"
                >
                  {trait}
                </span>
              ))}
            </div>
          </div>

          {/* Unboxed Timeline Dialogue List with Hollow Nodes & Waveforms */}
          <div className="relative z-10 flex-1 min-h-0 overflow-y-auto pr-1.5">
            {dossierLines.length === 0 ? (
              <div className="py-10 text-center text-xs text-[#bfe3f2]/80 px-4">
                Chưa có câu thoại nào của nhân vật này. Hãy thêm dòng{" "}
                <strong className="text-[#faf0d7]">{activeChar.name}: ...</strong> ở tab Kịch Bản.
              </div>
            ) : (
              <div className="relative ml-2 border-l border-[rgba(224,198,140,0.24)] pl-4 space-y-5 py-1">
                {dossierLines.map((line) => {
                  const isThisLinePlaying =
                    (masterAudioUrl &&
                      isEnsemblePlaying &&
                      ensembleTimeSec >= line.startSec - 0.05 &&
                      ensembleTimeSec <= line.endSec + 0.15) ||
                    auditionPlayingKey === `line-${line.id}`;
                  const isSelected = activeLineId === line.id;

                  return (
                    <div key={line.id} className="relative group">
                      {/* Hollow Timeline Circle Node on the Left Rail */}
                      <span
                        aria-hidden="true"
                        className={`absolute -left-[21.5px] top-1 w-2.5 h-2.5 rounded-full border transition-colors ${
                          isThisLinePlaying || isSelected
                            ? "border-[#67e8f9] bg-[#67e8f9] shadow-[0_0_10px_#67e8f9]"
                            : "border-[#e6d3a7]/70 bg-[#061826]"
                        }`}
                      />

                      <div className="flex items-center justify-between gap-2 text-[11px] font-mono text-[#a5f3fc]/90 mb-1">
                        <span className="tabular-nums">
                          Câu {String(line.lineIndex).padStart(2, "0")} [{formatTimecode(line.startSec)}]
                        </span>
                        {line.emotionHint && (
                          <span className="text-[10px] text-[#e6d3a7]/85 truncate max-w-[140px]">
                            {line.emotionHint}
                          </span>
                        )}
                      </div>

                      <p className="text-[12.5px] text-[#f4fbff]/95 leading-relaxed mb-2.5">
                        {line.text}
                      </p>

                      <div className="flex items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => handlePlayLine(line)}
                          title={
                            masterAudioUrl
                              ? `Nghe câu này tại mốc ${formatTimecode(line.startSec)}`
                              : `Nghe thử chất giọng ${activeVoiceOption.name} (0 Token)`
                          }
                          className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 border cursor-pointer transition-transform hover:scale-105 ${
                            isThisLinePlaying
                              ? "bg-[#67e8f9] border-white text-[#061c2e] shadow-[0_0_12px_#67e8f9]"
                              : "bg-[#0a273d]/90 border-[rgba(224,198,140,0.42)] text-[#faf0d7]"
                          }`}
                        >
                          {isThisLinePlaying ? (
                            <Pause className="w-3 h-3" />
                          ) : (
                            <Play className="w-3 h-3 ml-0.5" />
                          )}
                        </button>

                        {/* Symmetric Gold/Cyan Horizontal Mini Waveform */}
                        <div className="flex-1 flex items-center gap-[2px] h-5 overflow-hidden">
                          {Array.from({ length: 30 }).map((_, bIdx) => {
                            const centerEnv =
                              1 - Math.abs(bIdx - 14.5) / 15.5;
                            const hPct =
                              18 +
                              centerEnv *
                                ((Math.sin(bIdx * 0.85 + line.lineIndex * 1.9) + 1) * 42);
                            return (
                              <span
                                key={bIdx}
                                style={{ height: `${Math.round(hPct)}%` }}
                                className={`flex-1 rounded-full transition-colors ${
                                  isThisLinePlaying
                                    ? "bg-[#67e8f9]"
                                    : bIdx % 3 === 0
                                    ? "bg-[#e6d3a7]/70"
                                    : "bg-[#bfe3f2]/45"
                                }`}
                              />
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Dossier Footer Acoustic Synthesis Summary + Accessible Fine Sliders */}
          <div className="relative z-10 pt-2.5 border-t border-[rgba(224,198,140,0.2)] space-y-2">
            <div className="grid grid-cols-2 gap-2 text-[10.5px]">
              <label className="flex items-center gap-1.5 text-[#bfe3f2]">
                <span className="text-[#e6d3a7] whitespace-nowrap">Tốc độ</span>
                <input
                  type="range"
                  aria-label="Chỉnh tốc độ lồng tiếng"
                  min={0.5}
                  max={2.0}
                  step={0.05}
                  value={globalSpeed}
                  onChange={(e) => onChangeGlobalSpeed(parseFloat(e.target.value))}
                  className="siren-slider flex-1"
                />
              </label>
              <label className="flex items-center gap-1.5 text-[#bfe3f2]">
                <span className="text-[#a5f3fc] whitespace-nowrap">Cao độ</span>
                <input
                  type="range"
                  aria-label="Chỉnh cao độ lồng tiếng"
                  min={-6}
                  max={6}
                  step={1}
                  value={globalPitch}
                  onChange={(e) => onChangeGlobalPitch(parseInt(e.target.value, 10))}
                  className="siren-slider flex-1"
                />
              </label>
            </div>
            <div className="flex items-center justify-between gap-2 text-[10.5px] font-mono text-[#bfe3f2]/85">
              <button
                type="button"
                onClick={() =>
                  onChangeEmotionIdx((selectedEmotionIdx + 1) % EMOTION_PRESETS.length)
                }
                className="truncate hover:text-[#faf0d7] cursor-pointer text-left"
                title="Bấm để chuyển sắc thái cảm xúc"
              >
                Tổng hợp: {globalSpeed.toFixed(2)}x · {globalPitch > 0 ? `+${globalPitch}` : globalPitch}st ·{" "}
                {currentEmotion.shortLabel} · {pauseBetweenMs === 0 ? "Tự nhiên" : `+${pauseBetweenMs}ms`} ·{" "}
                {activeAcousticLabel}
              </button>
              {!masterAudioUrl && (
                <button
                  type="button"
                  disabled={isGenerating}
                  onClick={onGenerateVoice}
                  className="text-[#faf0d7] hover:text-[#67e8f9] font-semibold underline underline-offset-2 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isGenerating ? "Đang tạo..." : "Tạo audio"}
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* ================= BOTTOM: FULL-BLEED INTERTWINED TIDE WAVE + CRESCENT PLAY ================= */}
      <div className="relative z-20 pt-2">
        {/* Subtle 4-point water reflection star accent on bottom right matching reference */}
        <svg
          aria-hidden="true"
          viewBox="0 0 36 36"
          className="pointer-events-none hidden sm:block absolute right-12 -top-8 w-8 h-8 text-[#9ec0d4]/55"
        >
          <path
            d="M18 0 L20.5 15.5 L36 18 L20.5 20.5 L18 36 L15.5 20.5 L0 18 L15.5 15.5 Z"
            fill="currentColor"
          />
        </svg>

        <div
          ref={tideContainerRef}
          onClick={(e) => handleSeekTideWave(e.clientX)}
          className={`relative h-[94px] w-full ${
            masterAudioUrl ? "cursor-pointer" : "cursor-default"
          }`}
        >
          <canvas ref={tideCanvasRef} className="w-full h-full block" />

          {/* Centered Iridescent Mother-of-Pearl Crescent Moon Play Ensemble Control */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center">
            <div className="text-[11px] font-display tracking-[0.2em] text-[#f5e7c6] uppercase whitespace-nowrap drop-shadow-[0_1px_8px_rgba(2,10,18,0.95)]">
              {masterAudioUrl ? "PHÁT HỢP XƯỚNG" : "NGHE THỬ VAI CHÍNH"}
            </div>
            <div className="text-[10px] font-mono tracking-[0.16em] text-[#a5f3fc]/90 mb-0.5 whitespace-nowrap">
              [ SPACE ] · {formatTimecode(masterAudioUrl ? ensembleTimeSec : 0)} / {formatTimecode(displayDuration)}
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                handleToggleEnsemblePlay();
              }}
              aria-label={isEnsemblePlaying ? "Tạm dừng hợp xướng" : "Phát hợp xướng dàn diễn viên"}
              className="relative w-20 h-13 flex items-center justify-center cursor-pointer group transition-transform hover:scale-105"
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 96 60"
                className="absolute inset-0 w-full h-full drop-shadow-[0_0_18px_rgba(250,240,215,0.7)]"
              >
                <defs>
                  <linearGradient id={`crescent-${uid}`} x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#ffffff" />
                    <stop offset="45%" stopColor="#faf0d7" />
                    <stop offset="100%" stopColor="#a5f3fc" />
                  </linearGradient>
                </defs>
                <path
                  d="M 10 6 C 16 40, 80 40, 86 6 C 88 38, 70 56, 48 56 C 26 56, 8 38, 10 6 Z"
                  fill={`url(#crescent-${uid})`}
                  opacity="0.94"
                />
              </svg>
              <span className="relative z-10 w-8 h-8 rounded-full bg-[#092942]/90 border border-white/85 flex items-center justify-center text-[#faf0d7] shadow-inner -mt-2">
                {isEnsemblePlaying || auditionPlayingKey === `spotlight-${activeChar.key}` ? (
                  <Pause className="w-3.5 h-3.5" />
                ) : (
                  <Play className="w-3.5 h-3.5 ml-0.5" />
                )}
              </span>
            </button>
          </div>
        </div>

        {/* Bottom Timecode Ruler matching reference */}
        <div className="flex items-center justify-between text-[10.5px] font-mono text-[#bfe3f2]/80 px-2 pt-0.5 tabular-nums">
          <span>00:00</span>
          <span>{formatTimecode(displayDuration * 0.25)}</span>
          <span>{formatTimecode(displayDuration * 0.5)}</span>
          <span>{formatTimecode(displayDuration * 0.75)}</span>
          <span>{formatTimecode(displayDuration)}</span>
        </div>
      </div>
    </section>
  );
};
