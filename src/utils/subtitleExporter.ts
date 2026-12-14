import type { SubtitleCue } from "../types/studio";

function formatSrtTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.floor((clamped % 1) * 1000);
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")},${String(ms).padStart(3, "0")}`;
}

function formatLrcTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.floor((clamped % 1) * 100);
  return `[${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(centis).padStart(2, "0")}]`;
}

/**
 * Scales base 1.0x cue timestamps to match the current master duration after speed & pause DSP.
 */
export function computeScaledCues(
  cues: SubtitleCue[],
  baseDurationSec: number,
  actualMasterDurationSec: number
): SubtitleCue[] {
  if (cues.length === 0) return [];
  const scale =
    baseDurationSec > 0.1 && actualMasterDurationSec > 0.1
      ? actualMasterDurationSec / baseDurationSec
      : 1;

  return cues.map((cue, idx) => ({
    ...cue,
    index: idx + 1,
    startSec: Math.round(cue.startSec * scale * 1000) / 1000,
    endSec: Math.round(Math.max(cue.startSec * scale + 0.35, cue.endSec * scale) * 1000) / 1000,
  }));
}

export function generateSrtContent(
  cues: SubtitleCue[],
  baseDurationSec: number,
  actualMasterDurationSec: number,
  includeSpeakerPrefix = true
): string {
  const scaled = computeScaledCues(cues, baseDurationSec, actualMasterDurationSec);
  return scaled
    .map((cue, idx) => {
      const prefix =
        includeSpeakerPrefix && cue.speakerName && cue.speakerName !== "Người dẫn chuyện" && !cue.isTitle
          ? `${cue.speakerName}: `
          : "";
      return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${prefix}${cue.text}\n`;
    })
    .join("\n");
}

export function generateLrcContent(
  cues: SubtitleCue[],
  baseDurationSec: number,
  actualMasterDurationSec: number,
  title = "VoxStage AI"
): string {
  const scaled = computeScaledCues(cues, baseDurationSec, actualMasterDurationSec);
  const header = `[ti:${title}]\n[by:VoxStage AI Siren Studio]\n\n`;
  const body = scaled
    .map((cue) => {
      const prefix =
        cue.speakerName && cue.speakerName !== "Người dẫn chuyện" && !cue.isTitle
          ? `[${cue.speakerName}] `
          : "";
      return `${formatLrcTimestamp(cue.startSec)}${prefix}${cue.text}`;
    })
    .join("\n");
  return header + body + "\n";
}
