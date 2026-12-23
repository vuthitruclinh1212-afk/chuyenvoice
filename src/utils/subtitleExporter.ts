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

