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

function parseFlexibleTimestampToSec(raw: string): number | null {
  const clean = raw.trim().replace(",", ".");
  const parts = clean.split(":").map((p) => Number(p));
  if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;
  if (parts.length === 3) {
    return parts[0] * 3600 + parts[1] * 60 + parts[2];
  }
  if (parts.length === 2) {
    return parts[0] * 60 + parts[1];
  }
  return null;
}

/**
 * Parses external .SRT (and .VTT / .LRC) subtitle files into SubtitleCue[] cleanly for 0-token Dictation practice.
 */
export function parseSrtToCues(rawContent: string): SubtitleCue[] {
  const normalized = rawContent.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  if (!normalized) return [];

  const cues: SubtitleCue[] = [];

  // Check if SRT / VTT timestamp blocks exist
  const timeRangeLineRegex =
    /^(\d{1,2}:\d{2}(?::\d{2})?(?:[,.]\d{1,3})?)\s*-->\s*(\d{1,2}:\d{2}(?::\d{2})?(?:[,.]\d{1,3})?)(?:\s+.*)?$/;

  if (/-->/.test(normalized)) {
    const blocks = normalized.split(/\n{2,}/);
    for (const block of blocks) {
      const lines = block
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      if (lines.length === 0) continue;
      if (/^WEBVTT/i.test(lines[0])) continue;

      const timeIdx = lines.findIndex((l) => timeRangeLineRegex.test(l));
      if (timeIdx === -1) continue;

      const match = lines[timeIdx].match(timeRangeLineRegex);
      if (!match) continue;

      const startSec = parseFlexibleTimestampToSec(match[1]);
      const endSec = parseFlexibleTimestampToSec(match[2]);
      if (startSec === null || endSec === null) continue;

      const textLines = lines
        .slice(timeIdx + 1)
        .map((l) =>
          l
            .replace(/<[^>]+>/g, "")
            .replace(/\{\\[^}]+\}/g, "")
            .trim()
        )
        .filter(Boolean);

      if (textLines.length === 0) continue;
      let spokenText = textLines.join(" ").replace(/\s+/g, " ").trim();
      let speakerName = "Tệp SRT";

      const spMatch = spokenText.match(/^([A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,22}):\s+(.+)$/);
      if (spMatch && !/^\d+$/.test(spMatch[1].trim())) {
        speakerName = spMatch[1].trim();
        spokenText = spMatch[2].trim();
      }

      if (!spokenText) continue;
      cues.push({
        index: cues.length + 1,
        speakerName,
        characterKey: speakerName.toLowerCase().replace(/\s+/g, "-") || "srt",
        gender: "male",
        text: spokenText,
        startSec: Math.round(startSec * 1000) / 1000,
        endSec: Math.round(Math.max(startSec + 0.25, endSec) * 1000) / 1000,
      });
    }
    return cues;
  }

  // Fallback: LRC format [mm:ss.xx] line
  const lrcLines = normalized.split("\n");
  const lrcParsed: { startSec: number; text: string }[] = [];
  for (const line of lrcLines) {
    const m = line.trim().match(/^\[(\d{1,2}:\d{2}(?:[.,]\d{1,3})?)\]\s*(.+)$/);
    if (!m) continue;
    const sec = parseFlexibleTimestampToSec(m[1]);
    const txt = m[2].trim();
    if (sec !== null && txt) {
      lrcParsed.push({ startSec: sec, text: txt });
    }
  }
  for (let i = 0; i < lrcParsed.length; i++) {
    const cur = lrcParsed[i];
    const nextStart = lrcParsed[i + 1]?.startSec;
    const endSec =
      typeof nextStart === "number" && nextStart > cur.startSec ? nextStart : cur.startSec + 3.5;
    cues.push({
      index: cues.length + 1,
      speakerName: "Tệp LRC",
      characterKey: "lrc",
      gender: "male",
      text: cur.text,
      startSec: Math.round(cur.startSec * 1000) / 1000,
      endSec: Math.round(Math.max(cur.startSec + 0.25, endSec) * 1000) / 1000,
    });
  }

  return cues;
}

/**
 * Parses flexible user timestamp input:
 * - "14.25" or "14,25" -> 14.25s
 * - "01:14.25" -> 74.25s
 * - "00:01:14,250" -> 74.25s
 */
export function parseCueTimeInput(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(",", ".");
  if (!normalized.includes(":")) {
    const secs = Number(normalized);
    if (!Number.isFinite(secs) || secs < 0) return null;
    return Math.round(secs * 1000) / 1000;
  }
  const parsed = parseFlexibleTimestampToSec(normalized);
  if (parsed === null || !Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed * 1000) / 1000;
}

export function formatEditableTimestamp(sec: number): string {
  const clamped = Math.max(0, sec);
  const hours = Math.floor(clamped / 3600);
  const mins = Math.floor((clamped % 3600) / 60);
  const secs = Math.floor(clamped % 60);
  const ms = Math.round((clamped % 1) * 1000);
  const safeMs = ms >= 1000 ? 999 : ms;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(safeMs).padStart(3, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}.${String(safeMs).padStart(3, "0")}`;
}

export function sortAndReindexCues(cues: SubtitleCue[]): SubtitleCue[] {
  return [...cues]
    .sort((a, b) => a.startSec - b.startSec || a.endSec - b.endSec)
    .map((cue, idx) => {
      const startSec = Math.max(0, Math.round(cue.startSec * 1000) / 1000);
      const endSec = Math.max(
        Math.round((startSec + 0.2) * 1000) / 1000,
        Math.round(cue.endSec * 1000) / 1000
      );
      return {
        ...cue,
        index: idx + 1,
        startSec,
        endSec,
      };
    });
}

export function shiftCuesOffset(
  cues: SubtitleCue[],
  deltaSec: number,
  fromIndex = 0
): SubtitleCue[] {
  return cues.map((cue, idx) => {
    if (idx < fromIndex) return { ...cue, index: idx + 1 };
    const startSec = Math.max(0, Math.round((cue.startSec + deltaSec) * 1000) / 1000);
    const dur = Math.max(0.2, cue.endSec - cue.startSec);
    const endSec = Math.max(
      Math.round((startSec + 0.2) * 1000) / 1000,
      Math.round(Math.max(cue.endSec + deltaSec, startSec + dur) * 1000) / 1000
    );
    return {
      ...cue,
      index: idx + 1,
      startSec,
      endSec,
    };
  });
}

export function splitCueAtTime(
  cues: SubtitleCue[],
  index: number,
  splitTimeSec?: number
): SubtitleCue[] {
  const target = cues[index];
  if (!target) return cues;
  const dur = Math.max(0.4, target.endSec - target.startSec);
  const ratioPoint =
    typeof splitTimeSec === "number" &&
    splitTimeSec > target.startSec + 0.15 &&
    splitTimeSec < target.endSec - 0.15
      ? splitTimeSec
      : target.startSec + dur / 2;
  const midSec = Math.round(ratioPoint * 1000) / 1000;
  const ratio = Math.min(0.85, Math.max(0.15, (midSec - target.startSec) / dur));

  const trimmed = target.text.trim();
  const words = trimmed.split(/\s+/).filter(Boolean);
  let leftText = trimmed;
  let rightText = trimmed;

  if (words.length >= 2) {
    const splitWordIdx = Math.max(1, Math.min(words.length - 1, Math.round(words.length * ratio)));
    leftText = words.slice(0, splitWordIdx).join(" ");
    rightText = words.slice(splitWordIdx).join(" ");
  } else if (trimmed.length >= 2) {
    const splitCharIdx = Math.max(
      1,
      Math.min(trimmed.length - 1, Math.round(trimmed.length * ratio))
    );
    leftText = trimmed.slice(0, splitCharIdx);
    rightText = trimmed.slice(splitCharIdx);
  }

  const first: SubtitleCue = {
    ...target,
    text: leftText,
    endSec: midSec,
  };
  const second: SubtitleCue = {
    ...target,
    text: rightText,
    startSec: midSec,
    endSec: Math.max(Math.round((midSec + 0.25) * 1000) / 1000, target.endSec),
  };

  const next = [...cues.slice(0, index), first, second, ...cues.slice(index + 1)];
  return next.map((c, idx) => ({ ...c, index: idx + 1 }));
}

export function mergeCueWithNext(cues: SubtitleCue[], index: number): SubtitleCue[] {
  const cur = cues[index];
  const nextCue = cues[index + 1];
  if (!cur || !nextCue) return cues;
  const merged: SubtitleCue = {
    ...cur,
    text: `${cur.text.trim()} ${nextCue.text.trim()}`.trim(),
    startSec: Math.min(cur.startSec, nextCue.startSec),
    endSec: Math.max(cur.endSec, nextCue.endSec),
  };
  const next = [...cues.slice(0, index), merged, ...cues.slice(index + 2)];
  return next.map((c, idx) => ({ ...c, index: idx + 1 }));
}

export function scaleEditedCuesBackToBase(
  editedScaledCues: SubtitleCue[],
  baseDurationSec: number,
  masterDurationSec: number
): SubtitleCue[] {
  if (editedScaledCues.length === 0) return [];
  const invScale =
    baseDurationSec > 0.1 && masterDurationSec > 0.1
      ? baseDurationSec / masterDurationSec
      : 1;
  const scaledBack = editedScaledCues.map((cue) => {
    const startSec = Math.max(0, Math.round(cue.startSec * invScale * 1000) / 1000);
    const endSec = Math.max(
      Math.round((startSec + 0.2) * 1000) / 1000,
      Math.round(cue.endSec * invScale * 1000) / 1000
    );
    return {
      ...cue,
      startSec,
      endSec,
    };
  });
  return sortAndReindexCues(scaledBack);
}

const DEFAULT_NEUTRAL_SPEAKERS = new Set(["Người dẫn chuyện", "Tệp SRT", "Tệp LRC"]);

export function generateRawSrtFromCues(
  cues: SubtitleCue[],
  includeSpeakerPrefix = true
): string {
  return sortAndReindexCues(cues)
    .map((cue, idx) => {
      const prefix =
        includeSpeakerPrefix &&
        cue.speakerName &&
        !DEFAULT_NEUTRAL_SPEAKERS.has(cue.speakerName) &&
        !cue.isTitle
          ? `${cue.speakerName}: `
          : "";
      return `${idx + 1}\n${formatSrtTimestamp(cue.startSec)} --> ${formatSrtTimestamp(cue.endSec)}\n${prefix}${cue.text}\n`;
    })
    .join("\n");
}

export function generateRawLrcFromCues(
  cues: SubtitleCue[],
  title = "VoxStage AI"
): string {
  const header = `[ti:${title}]\n[by:VoxStage AI Siren Studio]\n\n`;
  const body = sortAndReindexCues(cues)
    .map((cue) => {
      const prefix =
        cue.speakerName &&
        !DEFAULT_NEUTRAL_SPEAKERS.has(cue.speakerName) &&
        !cue.isTitle
          ? `[${cue.speakerName}] `
          : "";
      return `${formatLrcTimestamp(cue.startSec)}${prefix}${cue.text}`;
    })
    .join("\n");
  return header + body + "\n";
}
