import React, { useEffect, useRef, useState } from "react";
import {
  Search,
  Replace,
  Sparkles,
  AlignLeft,
  ChevronUp,
  ChevronDown,
  Plus,
  Trash2,
  RotateCcw,
  Check,
  X,
} from "lucide-react";
import {
  BatchReplaceRule,
  CaseConversionMode,
  DEFAULT_BATCH_REPLACE_RULES,
  FindReplaceOptions,
  loadBatchReplaceRules,
  saveBatchReplaceRules,
} from "../utils/scriptTextTools";

export type EditorToolkitTab = "find_replace" | "cleanup" | "format";

interface ScriptEditorToolkitProps {
  activeTab: EditorToolkitTab;
  onChangeTab: (tab: EditorToolkitTab) => void;
  onClose: () => void;
  findOptions: FindReplaceOptions;
  onChangeFindOptions: (next: FindReplaceOptions) => void;
  matchCount: number;
  activeMatchIndex: number;
  regexError: string | null;
  onPrevMatch: () => void;
  onNextMatch: () => void;
  onReplaceOne: () => void;
  onReplaceAll: () => void;
  onApplyBatchRules: (rules: BatchReplaceRule[]) => void;
  onJoinBrokenLines: () => void;
  onNormalizeWhitespace: () => void;
  onStripUrlsEmojisMarkdown: () => void;
  onStripBracketedNotes: (opts: { preserveControlTags: boolean; onlyCitations: boolean }) => void;
  onRemoveDuplicateLines: () => void;
  onAddPrefixSuffix: (prefix: string, suffix: string, skipTagOnly: boolean) => void;
  onNormalizePunctuation: () => void;
  onConvertCase: (mode: CaseConversionMode) => void;
  onSplitBySentence: () => void;
  onSplitOrJoinDelimiter: (delimiter: string, action: "split" | "join") => void;
  findInputFocusSignal: number;
}

export const ScriptEditorToolkit: React.FC<ScriptEditorToolkitProps> = ({
  activeTab,
  onChangeTab,
  onClose,
  findOptions,
  onChangeFindOptions,
  matchCount,
  activeMatchIndex,
  regexError,
  onPrevMatch,
  onNextMatch,
  onReplaceOne,
  onReplaceAll,
  onApplyBatchRules,
  onJoinBrokenLines,
  onNormalizeWhitespace,
  onStripUrlsEmojisMarkdown,
  onStripBracketedNotes,
  onRemoveDuplicateLines,
  onAddPrefixSuffix,
  onNormalizePunctuation,
  onConvertCase,
  onSplitBySentence,
  onSplitOrJoinDelimiter,
  findInputFocusSignal,
}) => {
  const findInputRef = useRef<HTMLInputElement | null>(null);
  const [rules, setRules] = useState<BatchReplaceRule[]>(() => loadBatchReplaceRules());
  const [showBatchRules, setShowBatchRules] = useState<boolean>(false);
  const [preserveControlTags, setPreserveControlTags] = useState<boolean>(true);
  const [linePrefix, setLinePrefix] = useState<string>("");
  const [lineSuffix, setLineSuffix] = useState<string>("[Nghỉ 2s]");
  const [skipTagLinesForPrefixSuffix, setSkipTagLinesForPrefixSuffix] = useState<boolean>(true);
  const [delimiter, setDelimiter] = useState<string>(",");

  useEffect(() => {
    saveBatchReplaceRules(rules);
  }, [rules]);

  useEffect(() => {
    if (activeTab === "find_replace" && findInputFocusSignal > 0) {
      requestAnimationFrame(() => {
        findInputRef.current?.focus();
        findInputRef.current?.select();
      });
    }
  }, [activeTab, findInputFocusSignal]);

  const enabledRulesCount = rules.filter((r) => r.enabled && r.find).length;

  const handleAddRule = () => {
    setRules((prev) => [
      {
        id: `rule-${Date.now()}`,
        find: "",
        replace: "",
        enabled: true,
        wholeWord: false,
        matchCase: false,
        useRegex: false,
      },
      ...prev,
    ]);
  };

  const handleUpdateRule = (id: string, patch: Partial<BatchReplaceRule>) => {
    setRules((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  };

  const handleDeleteRule = (id: string) => {
    setRules((prev) => prev.filter((r) => r.id !== id));
  };

  const handleResetDefaultRules = () => {
    setRules(DEFAULT_BATCH_REPLACE_RULES);
  };

  return (
    <div className="rounded-xl bg-[#05121D] border border-cyan-500/35 p-3.5 space-y-3">
      {/* Header Tabs + Close */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-cyan-500/20">
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Công cụ biên tập văn bản">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "find_replace"}
            onClick={() => onChangeTab("find_replace")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === "find_replace"
                ? "bg-cyan-500/20 text-cyan-100 border border-cyan-400/45"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <Search className="w-3.5 h-3.5" />
            Tìm &amp; Thay (Ctrl+H)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "cleanup"}
            onClick={() => onChangeTab("cleanup")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === "cleanup"
                ? "bg-emerald-500/20 text-emerald-100 border border-emerald-400/45"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            Dọn Dẹp Copy-Paste
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "format"}
            onClick={() => onChangeTab("format")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              activeTab === "format"
                ? "bg-amber-500/20 text-amber-100 border border-amber-400/45"
                : "text-slate-400 hover:text-slate-200 border border-transparent"
            }`}
          >
            <AlignLeft className="w-3.5 h-3.5" />
            Định Dạng Giọng Đọc
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          title="Đóng bảng công cụ biên tập"
          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-400 hover:text-slate-100 hover:bg-slate-800/70 cursor-pointer whitespace-nowrap shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          Thu gọn
        </button>
      </div>

      {/* TAB 1: FIND & REPLACE + REGEX + BATCH RULES (#1, #2, #3) */}
      {activeTab === "find_replace" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-2 items-center">
            <div className="md:col-span-4 relative">
              <input
                ref={findInputRef}
                type="text"
                value={findOptions.query}
                onChange={(e) => onChangeFindOptions({ ...findOptions, query: e.target.value })}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (e.shiftKey) onPrevMatch();
                    else onNextMatch();
                  }
                }}
                placeholder={findOptions.useRegex ? "Tìm bằng Regex (VD: \\[\\d+\\])..." : "Tìm cụm từ..."}
                className="w-full px-3 py-1.5 rounded-lg bg-[#030B12] border border-cyan-500/35 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-cyan-300"
              />
            </div>

            <div className="md:col-span-4">
              <input
                type="text"
                value={findOptions.replacement}
                onChange={(e) =>
                  onChangeFindOptions({ ...findOptions, replacement: e.target.value })
                }
                placeholder="Thay thế bằng (để trống để xóa)..."
                className="w-full px-3 py-1.5 rounded-lg bg-[#030B12] border border-cyan-500/35 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              />
            </div>

            {/* Mode Toggles + Navigation + Replace Buttons */}
            <div className="md:col-span-4 flex flex-wrap items-center justify-between gap-1.5">
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() =>
                    onChangeFindOptions({ ...findOptions, matchCase: !findOptions.matchCase })
                  }
                  title="Phân biệt chữ HOA / thường (Match Case)"
                  className={`px-2 py-1.5 rounded-md text-[11px] font-mono font-bold cursor-pointer border ${
                    findOptions.matchCase
                      ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                      : "bg-[#040D15] border-slate-700 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Aa
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeFindOptions({ ...findOptions, wholeWord: !findOptions.wholeWord })
                  }
                  title="Chỉ khớp trọn vẹn một từ (Whole Word)"
                  className={`px-2 py-1.5 rounded-md text-[11px] font-mono font-bold cursor-pointer border ${
                    findOptions.wholeWord
                      ? "bg-cyan-500/25 border-cyan-400 text-cyan-100"
                      : "bg-[#040D15] border-slate-700 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  W
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onChangeFindOptions({ ...findOptions, useRegex: !findOptions.useRegex })
                  }
                  title="Tìm & thay bằng biểu thức chính quy (Regex)"
                  className={`px-2 py-1.5 rounded-md text-[11px] font-mono font-bold cursor-pointer border ${
                    findOptions.useRegex
                      ? "bg-amber-500/25 border-amber-400 text-amber-100"
                      : "bg-[#040D15] border-slate-700 text-slate-400 hover:text-slate-200"
                  }`}
                >
                  .*
                </button>
              </div>

              <div className="inline-flex items-center gap-1">
                <span className="text-[11px] font-mono text-slate-300 tabular-nums min-w-[54px] text-center">
                  {findOptions.query
                    ? matchCount > 0
                      ? `${activeMatchIndex + 1}/${matchCount}`
                      : "0/0"
                    : ""}
                </span>
                <button
                  type="button"
                  disabled={matchCount === 0}
                  onClick={onPrevMatch}
                  title="Kết quả trước"
                  className="p-1.5 rounded-md bg-[#071622] border border-slate-700 text-slate-200 hover:border-cyan-400 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={matchCount === 0}
                  onClick={onNextMatch}
                  title="Kết quả tiếp theo"
                  className="p-1.5 rounded-md bg-[#071622] border border-slate-700 text-slate-200 hover:border-cyan-400 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={matchCount === 0}
                  onClick={onReplaceOne}
                  className="px-2.5 py-1.5 rounded-md bg-[#082433] hover:bg-[#0D354B] border border-cyan-400/45 text-[11px] font-semibold text-cyan-100 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Thay 1
                </button>
                <button
                  type="button"
                  disabled={matchCount === 0}
                  onClick={onReplaceAll}
                  className="px-2.5 py-1.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-[11px] font-semibold text-emerald-100 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                >
                  Thay tất cả
                </button>
              </div>
            </div>
          </div>

          {regexError && (
            <div className="text-[11px] text-rose-300 bg-rose-950/50 border border-rose-500/35 rounded-lg px-2.5 py-1.5">
              {regexError}
            </div>
          )}

          {/* Quick Regex Templates */}
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
              <span>Mẫu Regex nhanh:</span>
              {[
                { label: "Mốc [00:12]", pattern: "\\[\\d{1,2}:\\d{2}(?::\\d{2})?\\]" },
                { label: "Chú thích [1]", pattern: "\\[\\s*\\d+(?:\\s*[-–,]\\s*\\d+)*\\s*\\]" },
                { label: "Ngoặc [...]", pattern: "\\[[^\\]\\n]+\\]" },
                { label: "Chuỗi số", pattern: "\\b\\d+(?:[.,]\\d+)?\\b" },
              ].map((tpl) => (
                <button
                  key={tpl.label}
                  type="button"
                  onClick={() =>
                    onChangeFindOptions({
                      ...findOptions,
                      query: tpl.pattern,
                      useRegex: true,
                    })
                  }
                  className="px-2 py-0.5 rounded bg-[#071622] hover:bg-[#0D2538] border border-slate-700 text-cyan-200 font-mono text-[10px] cursor-pointer"
                >
                  {tpl.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowBatchRules((v) => !v)}
                className="text-amber-300 hover:text-amber-200 font-semibold cursor-pointer whitespace-nowrap"
              >
                {showBatchRules ? "Ẩn bộ quy tắc hàng loạt" : `Bộ quy tắc hàng loạt (${enabledRulesCount} bật)`}
              </button>
              <button
                type="button"
                disabled={enabledRulesCount === 0}
                onClick={() => onApplyBatchRules(rules)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/50 text-[11px] font-semibold text-amber-100 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Replace className="w-3 h-3" />
                Áp dụng {enabledRulesCount} quy tắc
              </button>
            </div>
          </div>

          {/* Batch Replace Rules Editor (#1) */}
          {showBatchRules && (
            <div className="rounded-lg bg-[#040C14] border border-amber-400/30 p-3 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-200">
                  Danh sách cặp Tìm → Thay hàng loạt (tự động lưu trình duyệt)
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleAddRule}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#082230] hover:bg-[#0D3347] border border-cyan-400/40 text-[11px] font-semibold text-cyan-200 cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    Thêm cặp
                  </button>
                  <button
                    type="button"
                    onClick={handleResetDefaultRules}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#081622] hover:bg-[#0E2436] border border-slate-700 text-[11px] text-slate-300 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Mẫu mặc định
                  </button>
                </div>
              </div>

              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {rules.map((rule) => (
                  <div
                    key={rule.id}
                    className="flex flex-wrap sm:flex-nowrap items-center gap-1.5 text-xs"
                  >
                    <input
                      type="checkbox"
                      checked={rule.enabled}
                      onChange={(e) => handleUpdateRule(rule.id, { enabled: e.target.checked })}
                      aria-label="Bật quy tắc"
                      className="accent-amber-400 cursor-pointer"
                    />
                    <input
                      type="text"
                      value={rule.find}
                      onChange={(e) => handleUpdateRule(rule.id, { find: e.target.value })}
                      placeholder="Tìm (VD: TP.HCM)"
                      className="flex-1 min-w-[110px] px-2 py-1 rounded bg-[#071622] border border-slate-700 text-slate-100 text-xs focus:outline-none focus:border-cyan-400"
                    />
                    <span className="text-slate-500">→</span>
                    <input
                      type="text"
                      value={rule.replace}
                      onChange={(e) => handleUpdateRule(rule.id, { replace: e.target.value })}
                      placeholder="Thay bằng (VD: Thành phố Hồ Chí Minh)"
                      className="flex-1 min-w-[140px] px-2 py-1 rounded bg-[#071622] border border-slate-700 text-emerald-100 text-xs focus:outline-none focus:border-emerald-400"
                    />
                    <button
                      type="button"
                      onClick={() => handleUpdateRule(rule.id, { wholeWord: !rule.wholeWord })}
                      title="Khớp trọn từ"
                      className={`px-1.5 py-1 rounded text-[10px] font-mono border cursor-pointer ${
                        rule.wholeWord
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                          : "bg-[#071622] border-slate-700 text-slate-500"
                      }`}
                    >
                      W
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUpdateRule(rule.id, { matchCase: !rule.matchCase })}
                      title="Phân biệt HOA/thường"
                      className={`px-1.5 py-1 rounded text-[10px] font-mono border cursor-pointer ${
                        rule.matchCase
                          ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                          : "bg-[#071622] border-slate-700 text-slate-500"
                      }`}
                    >
                      Aa
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteRule(rule.id)}
                      title="Xóa quy tắc"
                      className="p-1 rounded text-slate-400 hover:text-rose-300 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: COPY-PASTE TEXT CLEANUP (#4, #5, #6, #7, #8) */}
      {activeTab === "cleanup" && (
        <div className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            <button
              type="button"
              onClick={onJoinBrokenLines}
              className="text-left p-2.5 rounded-lg bg-[#071926] hover:bg-[#0D283C] border border-cyan-500/25 cursor-pointer transition-colors"
            >
              <div className="text-xs font-semibold text-cyan-100">Gộp dòng ngắt ngang (PDF)</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Nối câu bị xuống dòng lưng chừng, vẫn giữ đoạn và tên vai.
              </div>
            </button>

            <button
              type="button"
              onClick={onNormalizeWhitespace}
              className="text-left p-2.5 rounded-lg bg-[#071926] hover:bg-[#0D283C] border border-cyan-500/25 cursor-pointer transition-colors"
            >
              <div className="text-xs font-semibold text-cyan-100">
                Xóa khoảng trắng &amp; dòng trống thừa
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Gom nhiều dấu cách thừa thành 1, dọn đầu/cuối dòng.
              </div>
            </button>

            <button
              type="button"
              onClick={onStripUrlsEmojisMarkdown}
              className="text-left p-2.5 rounded-lg bg-[#071926] hover:bg-[#0D283C] border border-cyan-500/25 cursor-pointer transition-colors"
            >
              <div className="text-xs font-semibold text-emerald-200">
                Lọc link URL, Emoji &amp; Markdown
              </div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Xóa https://..., emoji, ** ## --- mà giữ nguyên thẻ [Nghỉ]/[SFX].
              </div>
            </button>

            <div className="p-2.5 rounded-lg bg-[#071926] border border-cyan-500/25 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() =>
                    onStripBracketedNotes({ preserveControlTags, onlyCitations: false })
                  }
                  className="text-xs font-semibold text-amber-200 hover:underline text-left cursor-pointer"
                >
                  Xóa chú thích (...), [...], [1]
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onStripBracketedNotes({ preserveControlTags: true, onlyCitations: true })
                  }
                  className="px-2 py-0.5 rounded bg-[#05101A] border border-slate-700 text-[10px] text-slate-300 hover:text-slate-100 cursor-pointer whitespace-nowrap"
                >
                  Chỉ xóa [1], [2]
                </button>
              </div>
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={preserveControlTags}
                  onChange={(e) => setPreserveControlTags(e.target.checked)}
                  className="accent-emerald-400 cursor-pointer"
                />
                <span>Giữ lại thẻ [Tựa đề], [Nghỉ], [SFX]</span>
              </label>
            </div>

            <button
              type="button"
              onClick={onRemoveDuplicateLines}
              className="text-left p-2.5 rounded-lg bg-[#071926] hover:bg-[#0D283C] border border-cyan-500/25 cursor-pointer transition-colors"
            >
              <div className="text-xs font-semibold text-cyan-100">Xóa dòng trùng lặp</div>
              <div className="text-[11px] text-slate-400 mt-0.5">
                Lọc bỏ các câu hoặc dòng lặp lại ngoài ý muốn khi copy-paste.
              </div>
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: VOICE-READY FORMATTING & STRUCTURE (#9, #10, #11, #12, #13) */}
      {activeTab === "format" && (
        <div className="space-y-3 text-xs">
          {/* #9 Prefix / Suffix */}
          <div className="p-2.5 rounded-lg bg-[#071926]/80 border border-cyan-500/20 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-cyan-100">
                Thêm tiền tố / hậu tố cho mọi dòng (VD: [pause:2s] hoặc tên nhân vật)
              </span>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLineSuffix("[Nghỉ 2s]")}
                  className="px-2 py-0.5 rounded bg-[#05101A] border border-slate-700 text-[10px] text-cyan-200 hover:border-cyan-400 cursor-pointer"
                >
                  Hậu tố: [Nghỉ 2s]
                </button>
                <button
                  type="button"
                  onClick={() => setLineSuffix("[pause:2s]")}
                  className="px-2 py-0.5 rounded bg-[#05101A] border border-slate-700 text-[10px] text-cyan-200 hover:border-cyan-400 cursor-pointer"
                >
                  Hậu tố: [pause:2s]
                </button>
                <button
                  type="button"
                  onClick={() => setLinePrefix("Nam: ")}
                  className="px-2 py-0.5 rounded bg-[#05101A] border border-slate-700 text-[10px] text-emerald-200 hover:border-emerald-400 cursor-pointer"
                >
                  Tiền tố: Nam:
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={linePrefix}
                onChange={(e) => setLinePrefix(e.target.value)}
                placeholder="Tiền tố đầu dòng..."
                className="flex-1 min-w-[130px] px-2.5 py-1.5 rounded-lg bg-[#030B12] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
              />
              <input
                type="text"
                value={lineSuffix}
                onChange={(e) => setLineSuffix(e.target.value)}
                placeholder="Hậu tố cuối dòng (VD:  [Nghỉ 2s])..."
                className="flex-1 min-w-[150px] px-2.5 py-1.5 rounded-lg bg-[#030B12] border border-slate-700 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
              />
              <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-400 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={skipTagLinesForPrefixSuffix}
                  onChange={(e) => setSkipTagLinesForPrefixSuffix(e.target.checked)}
                  className="accent-emerald-400 cursor-pointer"
                />
                <span>Bỏ qua dòng thẻ</span>
              </label>
              <button
                type="button"
                disabled={!linePrefix && !lineSuffix}
                onClick={() =>
                  onAddPrefixSuffix(linePrefix, lineSuffix ? ` ${lineSuffix.trimStart()}` : "", skipTagLinesForPrefixSuffix)
                }
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/50 text-xs font-semibold text-emerald-100 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                Gắn vào mọi dòng
              </button>
            </div>
          </div>

          {/* #10, #11, #12, #13 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-2.5">
            {/* #10 & #12 Quick Voice Actions */}
            <div className="lg:col-span-5 flex flex-wrap items-center gap-2 p-2.5 rounded-lg bg-[#071926]/80 border border-cyan-500/20">
              <button
                type="button"
                onClick={onNormalizePunctuation}
                className="px-3 py-1.5 rounded-lg bg-[#082636] hover:bg-[#0E3950] border border-cyan-400/40 text-xs font-semibold text-cyan-100 cursor-pointer"
              >
                Chuẩn hóa dấu câu &amp; thêm chấm cuối dòng
              </button>
              <button
                type="button"
                onClick={onSplitBySentence}
                className="px-3 py-1.5 rounded-lg bg-[#082636] hover:bg-[#0E3950] border border-emerald-400/40 text-xs font-semibold text-emerald-100 cursor-pointer"
              >
                Tách từng câu 1 dòng (. ! ?)
              </button>
            </div>

            {/* #11 Case Converter */}
            <div className="lg:col-span-4 flex flex-wrap items-center gap-1.5 p-2.5 rounded-lg bg-[#071926]/80 border border-cyan-500/20">
              <span className="text-[11px] text-slate-400 mr-1">Kiểu chữ:</span>
              <button
                type="button"
                onClick={() => onConvertCase("lower")}
                className="px-2 py-1 rounded bg-[#040D15] hover:bg-cyan-500/15 border border-slate-700 text-[11px] text-slate-200 cursor-pointer"
              >
                chữ thường
              </button>
              <button
                type="button"
                onClick={() => onConvertCase("sentence")}
                className="px-2 py-1 rounded bg-[#040D15] hover:bg-cyan-500/15 border border-slate-700 text-[11px] text-slate-200 cursor-pointer"
              >
                Đầu câu hoa
              </button>
              <button
                type="button"
                onClick={() => onConvertCase("title")}
                className="px-2 py-1 rounded bg-[#040D15] hover:bg-cyan-500/15 border border-slate-700 text-[11px] text-slate-200 cursor-pointer"
              >
                Hoa Từng Từ
              </button>
              <button
                type="button"
                onClick={() => onConvertCase("upper")}
                className="px-2 py-1 rounded bg-[#040D15] hover:bg-cyan-500/15 border border-slate-700 text-[11px] text-slate-200 cursor-pointer"
              >
                IN HOA
              </button>
            </div>

            {/* #13 Split / Join by Delimiter */}
            <div className="lg:col-span-3 flex flex-wrap items-center gap-1.5 p-2.5 rounded-lg bg-[#071926]/80 border border-cyan-500/20">
              <span className="text-[11px] text-slate-400">Phân cách:</span>
              <input
                type="text"
                value={delimiter}
                onChange={(e) => setDelimiter(e.target.value)}
                aria-label="Ký tự phân cách"
                className="w-10 px-1.5 py-1 rounded bg-[#030B12] border border-slate-700 text-center font-mono text-xs text-cyan-200"
              />
              <button
                type="button"
                onClick={() => onSplitOrJoinDelimiter(delimiter, "split")}
                className="px-2 py-1 rounded bg-[#082433] hover:bg-[#0D364B] border border-cyan-400/35 text-[11px] font-semibold text-cyan-100 cursor-pointer"
              >
                Tách dòng
              </button>
              <button
                type="button"
                onClick={() => onSplitOrJoinDelimiter(delimiter, "join")}
                className="px-2 py-1 rounded bg-[#082433] hover:bg-[#0D364B] border border-emerald-400/35 text-[11px] font-semibold text-emerald-100 cursor-pointer"
              >
                Gộp dòng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
