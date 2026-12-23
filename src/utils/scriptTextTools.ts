import { COMBINED_INLINE_EVENT_REGEX } from "../shared/scriptParser";

export interface FindReplaceOptions {
  query: string;
  replacement: string;
  useRegex: boolean;
  matchCase: boolean;
  wholeWord: boolean;
}

export interface TextMatchRange {
  start: number;
  end: number;
  text: string;
}

export interface BatchReplaceRule {
  id: string;
  find: string;
  replace: string;
  enabled: boolean;
  matchCase?: boolean;
  wholeWord?: boolean;
  useRegex?: boolean;
}

export interface LongSentenceSpan {
  index: number;
  start: number;
  end: number;
  wordCount: number;
  hasComma: boolean;
  preview: string;
}

const BATCH_RULES_STORAGE_KEY = "voxstage_batch_replace_rules_v1";

export const DEFAULT_BATCH_REPLACE_RULES: BatchReplaceRule[] = [
  { id: "rule-ko", find: "ko", replace: "không", enabled: true, wholeWord: true, matchCase: false },
  { id: "rule-dc", find: "đc", replace: "được", enabled: true, wholeWord: true, matchCase: false },
  { id: "rule-mk", find: "mk", replace: "mình", enabled: true, wholeWord: true, matchCase: false },
  { id: "rule-tphcm", find: "TP.HCM", replace: "Thành phố Hồ Chí Minh", enabled: true, wholeWord: true, matchCase: false },
  { id: "rule-hcm", find: "HCM", replace: "Hồ Chí Minh", enabled: false, wholeWord: true, matchCase: true },
  { id: "rule-hn", find: "HN", replace: "Hà Nội", enabled: false, wholeWord: true, matchCase: true },
  { id: "rule-vs", find: "vs", replace: "với", enabled: false, wholeWord: true, matchCase: false },
];

export function loadBatchReplaceRules(): BatchReplaceRule[] {
  try {
    if (typeof window === "undefined" || !window.localStorage) {
      return DEFAULT_BATCH_REPLACE_RULES;
    }
    const raw = window.localStorage.getItem(BATCH_RULES_STORAGE_KEY);
    if (!raw) return DEFAULT_BATCH_REPLACE_RULES;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_BATCH_REPLACE_RULES;
    return parsed.filter(
      (r): r is BatchReplaceRule =>
        Boolean(r && typeof r.id === "string" && typeof r.find === "string" && typeof r.replace === "string")
    );
  } catch {
    return DEFAULT_BATCH_REPLACE_RULES;
  }
}

export function saveBatchReplaceRules(rules: BatchReplaceRule[]): void {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      window.localStorage.setItem(BATCH_RULES_STORAGE_KEY, JSON.stringify(rules));
    }
  } catch {
    // ignore storage quota failures
  }
}

function escapeRegexLiteral(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function unescapeReplacementEscapes(rep: string): string {
  return rep.replace(/\\n/g, "\n").replace(/\\t/g, "\t");
}

/**
 * Builds a Unicode-aware RegExp for Find & Replace.
 * Uses \p{L}\p{N}_ lookarounds instead of ASCII \b so Vietnamese diacritics work accurately!
 */
export function buildFindRegex(
  options: Pick<FindReplaceOptions, "query" | "useRegex" | "matchCase" | "wholeWord">
): { regex: RegExp | null; error: string | null } {
  if (!options.query) {
    return { regex: null, error: null };
  }
  try {
    const core = options.useRegex ? options.query : escapeRegexLiteral(options.query);
    const pattern = options.wholeWord
      ? `(?<![\\p{L}\\p{N}_])(?:${core})(?![\\p{L}\\p{N}_])`
      : core;
    const flags = options.matchCase ? "gu" : "giu";
    return { regex: new RegExp(pattern, flags), error: null };
  } catch (err: any) {
    return {
      regex: null,
      error: err?.message ? `Biểu thức Regex không hợp lệ: ${err.message}` : "Regex không hợp lệ.",
    };
  }
}

export function findMatches(
  text: string,
  options: Pick<FindReplaceOptions, "query" | "useRegex" | "matchCase" | "wholeWord">
): { matches: TextMatchRange[]; error: string | null } {
  if (!options.query) return { matches: [], error: null };
  const { regex, error } = buildFindRegex(options);
  if (!regex) return { matches: [], error };

  const matches: TextMatchRange[] = [];
  let m: RegExpExecArray | null;
  let guard = 0;
  while ((m = regex.exec(text)) !== null && guard < 10000) {
    guard++;
    const matched = m[0];
    matches.push({
      start: m.index,
      end: m.index + matched.length,
      text: matched,
    });
    if (matched.length === 0) {
      regex.lastIndex += 1;
    }
  }
  return { matches, error: null };
}

export function replaceAllMatches(
  text: string,
  options: FindReplaceOptions
): { text: string; count: number; error: string | null } {
  if (!options.query) return { text, count: 0, error: null };
  const { regex, error } = buildFindRegex(options);
  if (!regex) return { text, count: 0, error };

  const rep = options.useRegex ? unescapeReplacementEscapes(options.replacement) : options.replacement;
  let count = 0;
  const nextText = text.replace(regex, (...args) => {
    count++;
    if (!options.useRegex) return rep;
    const fullMatch = args[0] as string;
    const captures = args.slice(1, -2) as string[];
    return rep.replace(/\$(\$|&|\d+)/g, (tok, key: string) => {
      if (key === "$") return "$";
      if (key === "&") return fullMatch;
      const idx = parseInt(key, 10) - 1;
      return captures[idx] ?? "";
    });
  });

  return { text: nextText, count, error: null };
}

export function replaceSingleMatchAt(
  text: string,
  matchIndex: number,
  options: FindReplaceOptions
): { text: string; replaced: boolean; nextCount: number; error: string | null } {
  const { matches, error } = findMatches(text, options);
  if (error || matches.length === 0) {
    return { text, replaced: false, nextCount: 0, error };
  }
  const safeIdx = ((matchIndex % matches.length) + matches.length) % matches.length;
  const target = matches[safeIdx];
  const { regex } = buildFindRegex(options);
  const rep = options.useRegex ? unescapeReplacementEscapes(options.replacement) : options.replacement;

  let replacementStr = rep;
  if (options.useRegex && regex) {
    regex.lastIndex = 0;
    const m = regex.exec(target.text);
    if (m) {
      replacementStr = rep.replace(/\$(\$|&|\d+)/g, (_tok, key: string) => {
        if (key === "$") return "$";
        if (key === "&") return m[0];
        const idx = parseInt(key, 10) - 1;
        return m[idx + 1] ?? "";
      });
    }
  }

  const nextText = text.slice(0, target.start) + replacementStr + text.slice(target.end);
  return {
    text: nextText,
    replaced: true,
    nextCount: Math.max(0, matches.length - 1),
    error: null,
  };
}

/**
 * 1) Batch Replace: applies all enabled rules sequentially and reports total substitutions.
 */
export function applyBatchReplaceRules(
  text: string,
  rules: BatchReplaceRule[]
): { text: string; totalReplaced: number; appliedRules: number } {
  let current = text;
  let totalReplaced = 0;
  let appliedRules = 0;

  for (const rule of rules) {
    if (!rule.enabled || !rule.find) continue;
    const res = replaceAllMatches(current, {
      query: rule.find,
      replacement: rule.replace,
      useRegex: Boolean(rule.useRegex),
      matchCase: Boolean(rule.matchCase),
      wholeWord: rule.wholeWord ?? false,
    });
    if (!res.error && res.count > 0) {
      current = res.text;
      totalReplaced += res.count;
      appliedRules++;
    }
  }

  return { text: current, totalReplaced, appliedRules };
}

function isProtectedControlLine(trimmed: string): boolean {
  if (!trimmed) return false;
  if (/^\[(tựa đề|tua de|tiêu đề|tieu de|title)\]/i.test(trimmed)) return true;
  const tagCheck = new RegExp(`^(?:${COMBINED_INLINE_EVENT_REGEX.source})+$`, "i");
  if (tagCheck.test(trimmed)) return true;
  if (/^#{1,6}\s+/.test(trimmed)) return true;
  if (/^[-*•]\s+/.test(trimmed) || /^\d+[.)]\s+/.test(trimmed)) return true;
  if (/^\[?[A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,26}?\]?(?:\s*[(\[（][^)\]）]{1,60}[)\]）])?\s*[:：]\s*\S/.test(trimmed)) {
    return true;
  }
  return false;
}

/**
 * 4) Join Broken Lines: merges PDF-style hard line wraps inside sentences
 * while preserving paragraph blank lines, headings, lists, tags, and character dialogue lines.
 */
export function joinBrokenLines(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const trimmed = raw.trim();

    if (!trimmed) {
      if (out.length > 0 && out[out.length - 1] !== "") {
        out.push("");
      }
      continue;
    }

    if (out.length === 0 || out[out.length - 1] === "") {
      out.push(trimmed);
      continue;
    }

    const prev = out[out.length - 1];
    const prevEndsSentence = /[.!?…;。！？；:：]$/.test(prev);
    const prevIsPureTag = new RegExp(`^(?:${COMBINED_INLINE_EVENT_REGEX.source})$`, "i").test(prev.trim());
    const prevIsTitle = /^\[(tựa đề|tua de|tiêu đề|tieu de|title)\]/i.test(prev.trim()) || /^#{1,6}\s+/.test(prev.trim());

    if (!prevEndsSentence && !prevIsPureTag && !prevIsTitle && !isProtectedControlLine(trimmed)) {
      const prevEndsHyphenWord = /[A-Za-zÀ-ỹ]-$/.test(prev) && /^[a-zà-ỹ]/.test(trimmed);
      if (prevEndsHyphenWord) {
        out[out.length - 1] = prev.slice(0, -1) + trimmed;
      } else {
        const bothCjk = /[\u4e00-\u9fff]$/.test(prev) && /^[\u4e00-\u9fff]/.test(trimmed);
        out[out.length - 1] = bothCjk ? `${prev}${trimmed}` : `${prev} ${trimmed}`;
      }
    } else {
      out.push(trimmed);
    }
  }

  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * 5) Clean redundant spaces & blank lines.
 */
export function normalizeWhitespaceAndBlankLines(text: string): string {
  const lines = text
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[\t \u00A0]+/g, " ").trim());

  const compacted: string[] = [];
  for (const line of lines) {
    if (!line) {
      if (compacted.length > 0 && compacted[compacted.length - 1] !== "") {
        compacted.push("");
      }
    } else {
      compacted.push(line);
    }
  }
  return compacted.join("\n").trim();
}

/**
 * 6) Strip URLs, Emojis, and Markdown syntax while preserving VoxStage control tags ([Nghỉ Xs], [Tựa đề], SFX).
 */
export function stripUrlsEmojisAndMarkdown(text: string): string {
  const preservedTags: string[] = [];
  const tokenPrefix = "\uE000VOXTAG_";

  let work = text.replace(
    new RegExp(
      `\\[(?:tựa đề|tua de|tiêu đề|tieu de|title|nam|male|giọng nam|vai nam|nữ|nu|female|giọng nữ|vai nữ|người dẫn chuyện|dẫn chuyện|narrator)\\]|${COMBINED_INLINE_EVENT_REGEX.source}`,
      "gi"
    ),
    (m) => {
      const idx = preservedTags.push(m) - 1;
      return `${tokenPrefix}${idx}\uE001`;
    }
  );

  work = work.replace(/\[([^\]]+)\]\((?:https?:\/\/|www\.)[^)]+\)/gi, "$1");
  work = work.replace(/\b(?:https?:\/\/|ftp:\/\/|www\.)[^\s<>()]+/gi, "");
  work = work
    .replace(/^\s{0,3}#{1,6}\s+/gm, "")
    .replace(/^\s*([-*_])\1{2,}\s*$/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/__(.+?)__/g, "$1")
    .replace(/~~(.+?)~~/g, "$1")
    .replace(/`{1,3}([^`]+)`{1,3}/g, "$1");

  work = work.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "");

  work = work.replace(/\uE000VOXTAG_(\d+)\uE001/g, (_, idxStr: string) => {
    return preservedTags[Number(idxStr)] ?? "";
  });

  return normalizeWhitespaceAndBlankLines(work);
}

/**
 * 7) Strip bracketed notes & citations: (...), [...], [1], [2].
 */
export function stripBracketedNotes(
  text: string,
  options: { preserveControlTags?: boolean; onlyCitations?: boolean } = {}
): string {
  const { preserveControlTags = true, onlyCitations = false } = options;

  if (onlyCitations) {
    return normalizeWhitespaceAndBlankLines(
      text.replace(/\[\s*\d+(?:\s*[-–,]\s*\d+)*\s*\]/g, "")
    );
  }

  const preservedTags: string[] = [];
  const tokenPrefix = "\uE000VOXTAG_";

  let work = text;
  if (preserveControlTags) {
    work = work.replace(
      new RegExp(
        `\\[(?:tựa đề|tua de|tiêu đề|tieu de|title|nam|male|giọng nam|vai nam|nữ|nu|female|giọng nữ|vai nữ|người dẫn chuyện|dẫn chuyện|narrator)\\]|${COMBINED_INLINE_EVENT_REGEX.source}`,
        "gi"
      ),
      (m) => {
        const idx = preservedTags.push(m) - 1;
        return `${tokenPrefix}${idx}\uE001`;
      }
    );
  }

  work = work
    .replace(/\([^()\n]{1,220}\)/g, "")
    .replace(/\[[^[\]\n]{1,220}\]/g, "")
    .replace(/（[^（）\n]{1,220}）/g, "");

  if (preserveControlTags) {
    work = work.replace(/\uE000VOXTAG_(\d+)\uE001/g, (_, idxStr: string) => {
      return preservedTags[Number(idxStr)] ?? "";
    });
  }

  work = work.replace(/\s+([,.!?;:])/g, "$1");
  return normalizeWhitespaceAndBlankLines(work);
}

/**
 * 8) Remove duplicate lines while preserving original sequence and pause/SFX markers.
 */
export function removeDuplicateLines(text: string): { text: string; removedCount: number } {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const seen = new Set<string>();
  const kept: string[] = [];
  let removedCount = 0;

  const pureTagRegex = new RegExp(`^(?:${COMBINED_INLINE_EVENT_REGEX.source})$`, "i");

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) {
      if (kept.length > 0 && kept[kept.length - 1] !== "") {
        kept.push("");
      }
      continue;
    }
    if (pureTagRegex.test(trimmed)) {
      kept.push(line);
      continue;
    }
    const normKey = trimmed.replace(/\s+/g, " ").toLowerCase();
    if (seen.has(normKey)) {
      removedCount++;
      continue;
    }
    seen.add(normKey);
    kept.push(line);
  }

  return {
    text: kept.join("\n").replace(/\n{3,}/g, "\n\n").trim(),
    removedCount,
  };
}

/**
 * 9) Add prefix and/or suffix to every line.
 */
export function addPrefixSuffixToLines(
  text: string,
  prefix: string,
  suffix: string,
  skipTagOnlyLines = true
): string {
  const pureTagRegex = new RegExp(`^(?:${COMBINED_INLINE_EVENT_REGEX.source})$`, "i");
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  return lines
    .map((line) => {
      const trimmed = line.trim();
      if (!trimmed) return line;
      if (skipTagOnlyLines && pureTagRegex.test(trimmed)) return line;
      return `${prefix}${trimmed}${suffix}`;
    })
    .join("\n");
}

/**
 * 10) Normalize punctuation for natural TTS prosody.
 */
export function normalizePunctuationForTts(text: string): string {
  const pureTagRegex = new RegExp(`^(?:${COMBINED_INLINE_EVENT_REGEX.source})$`, "i");
  const lines = text.replace(/\r\n/g, "\n").split("\n");

  const fixed = lines.map((raw) => {
    const trimmed = raw.trim();
    if (!trimmed) return "";
    if (pureTagRegex.test(trimmed)) return trimmed;

    let line = trimmed
      .replace(/\s+([,.;!?…])/g, "$1")
      .replace(/([,;!?])([^\s\d"')\]”’.,;!?])/g, "$1 $2")
      .replace(/\.([^\s\dA-ZÀ-Ỹ"')\]”’.])/g, ". $1")
      .replace(/[ \t]{2,}/g, " ")
      .trim();

    const isTitleTag = /^\[(tựa đề|tua de|tiêu đề|tieu de|title)\]/i.test(line);
    const endsWithInlineTag = new RegExp(`(?:${COMBINED_INLINE_EVENT_REGEX.source})\\s*$`, "i").test(line);
    const hasTerminal = /[.!?…:。！？："')\]”’]$/.test(line);

    if (!isTitleTag && !endsWithInlineTag && !hasTerminal) {
      const endPunct = /[\u4e00-\u9fff]$/.test(line) ? "。" : ".";
      line = `${line}${endPunct}`;
    }
    return line;
  });

  return fixed.join("\n");
}

export type CaseConversionMode = "lower" | "sentence" | "title" | "upper";

/**
 * 11) Convert text case safely while preserving VoxStage inline tags.
 */
export function convertTextCase(text: string, mode: CaseConversionMode): string {
  const preservedTags: string[] = [];
  const tokenPrefix = "\uE000VOXTAG_";

  let work = text.replace(
    new RegExp(
      `\\[(?:tựa đề|tua de|tiêu đề|tieu de|title|nam|male|giọng nam|vai nam|nữ|nu|female|giọng nữ|vai nữ|người dẫn chuyện|dẫn chuyện|narrator)\\]|${COMBINED_INLINE_EVENT_REGEX.source}`,
      "gi"
    ),
    (m) => {
      const idx = preservedTags.push(m) - 1;
      return `${tokenPrefix}${idx}\uE001`;
    }
  );

  if (mode === "lower") {
    work = work.toLocaleLowerCase("vi-VN");
  } else if (mode === "upper") {
    work = work.toLocaleUpperCase("vi-VN");
  } else if (mode === "title") {
    work = work
      .toLocaleLowerCase("vi-VN")
      .replace(/(^|[\s(\["'“‘])([\p{L}])/gu, (_m, lead: string, ch: string) => {
        return `${lead}${ch.toLocaleUpperCase("vi-VN")}`;
      });
  } else if (mode === "sentence") {
    work = work
      .toLocaleLowerCase("vi-VN")
      .replace(/(^|[.!?…\n]\s*|[:：]\s+)([\p{L}])/gu, (_m, lead: string, ch: string) => {
        return `${lead}${ch.toLocaleUpperCase("vi-VN")}`;
      });
  }

  return work.replace(
    /\uE000voxtag_(\d+)\uE001/gi,
    (_, idxStr: string) => preservedTags[Number(idxStr)] ?? ""
  );
}

/**
 * 12) Split long paragraphs into one sentence per line.
 */
export function splitBySentence(text: string): string {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const result: string[] = [];

  for (const raw of lines) {
    const trimmed = raw.trim();
    if (!trimmed) {
      if (result.length > 0 && result[result.length - 1] !== "") {
        result.push("");
      }
      continue;
    }

    const splitLine = trimmed
      .replace(/([.!?…]+["')\]”’]?)\s+(?=[\p{L}\p{N}"'(\[“‘])/gu, "$1\n")
      .replace(/([。！？]+)\s*(?=[\p{L}\p{N}\u4e00-\u9fff“「『])/gu, "$1\n");

    for (const part of splitLine.split("\n")) {
      const p = part.trim();
      if (p) result.push(p);
    }
  }

  return result.join("\n");
}

/**
 * 13) Split or Join lines by a chosen delimiter.
 */
export function splitOrJoinByDelimiter(
  text: string,
  delimiter: string,
  action: "split" | "join"
): string {
  const sep = delimiter || ",";
  if (action === "split") {
    const regex = new RegExp(`\\s*${escapeRegexLiteral(sep)}\\s*`, "g");
    return text
      .replace(/\r\n/g, "\n")
      .split("\n")
      .flatMap((line) => line.split(regex))
      .map((item) => item.trim())
      .filter(Boolean)
      .join("\n");
  } else {
    const joiner = sep.length === 1 && !/\s/.test(sep) ? `${sep} ` : sep;
    return text
      .replace(/\r\n/g, "\n")
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean)
      .join(joiner);
  }
}

/**
 * 14) Helper for Ctrl+D: extracts the word around caret if nothing is highlighted yet.
 */
export function getSelectionOrWordAtCursor(
  text: string,
  selStart: number,
  selEnd: number
): { word: string; start: number; end: number } {
  if (selEnd > selStart) {
    return {
      word: text.slice(selStart, selEnd),
      start: selStart,
      end: selEnd,
    };
  }
  const wordChar = /[\p{L}\p{N}_-]/u;
  let start = selStart;
  let end = selStart;
  while (start > 0 && wordChar.test(text[start - 1])) start--;
  while (end < text.length && wordChar.test(text[end])) end++;
  return {
    word: text.slice(start, end),
    start,
    end,
  };
}

function countWords(snippet: string): number {
  const cleaned = snippet
    .replace(new RegExp(COMBINED_INLINE_EVENT_REGEX.source, "gi"), " ")
    .trim();
  if (!cleaned) return 0;
  const cjk = (cleaned.match(/[\u4e00-\u9fff]/g) || []).length;
  const nonCjkWords = cleaned
    .replace(/[\u4e00-\u9fff]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
  return nonCjkWords + Math.round(cjk / 2);
}

/**
 * 16) Detects overly long sentences without a comma (default >= 45 words).
 */
export function findLongSentences(text: string, minWords = 45): LongSentenceSpan[] {
  const spans: LongSentenceSpan[] = [];
  const sentenceRegex = /[^.!?\n。！？]+(?:[.!?。！？]+)?/g;
  let m: RegExpExecArray | null;
  let idx = 0;

  while ((m = sentenceRegex.exec(text)) !== null) {
    const raw = m[0];
    const trimmed = raw.trim();
    if (!trimmed) continue;

    const speakerMatch = trimmed.match(
      /^\[?[A-Za-zÀ-ỹ\u4e00-\u9fff0-9_.\s]{1,26}?\]?(?:\s*[(\[（][^)\]）]{1,60}[)\]）])?\s*[:：]\s*(.+)$/
    );
    const spokenPart = speakerMatch ? speakerMatch[1] : trimmed;
    const wc = countWords(spokenPart);
    const hasComma = /[,;，；—]/.test(spokenPart);

    if (wc >= minWords && (!hasComma || wc >= Math.round(minWords * 1.4))) {
      const leadSpace = raw.length - raw.trimStart().length;
      const trailSpace = raw.length - raw.trimEnd().length;
      spans.push({
        index: idx++,
        start: m.index + leadSpace,
        end: m.index + raw.length - trailSpace,
        wordCount: wc,
        hasComma,
        preview: spokenPart.slice(0, 80) + (spokenPart.length > 80 ? "..." : ""),
      });
    }
  }

  return spans;
}
