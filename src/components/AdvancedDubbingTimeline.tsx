import React from "react";
import {
  Play,
  Square,
  Loader2,
  Download,
  Plus,
  Trash2,
  RefreshCw,
  Volume2,
} from "lucide-react";
import {
  AudioExportFormat,
  EMOTION_PRESETS,
  LANGUAGE_META,
  LanguageCode,
  ScriptCharacter,
  ScriptSegment,
  VOICE_CATALOG,
} from "../types/studio";
import { formatTimecode } from "../utils/audioEngine";

interface AdvancedDubbingTimelineProps {
  segments: ScriptSegment[];
  characters: ScriptCharacter[];
  playingSegmentId: string | null;
  exportFormat: AudioExportFormat;
  onUpdateSegment: (segmentId: string, patch: Partial<ScriptSegment>) => void;
  onSynthesizeSingleSegment: (segmentId: string, autoPlay?: boolean) => void;
  onStopSegmentPlayback: () => void;
  onDownloadSingleSegment: (segment: ScriptSegment, index: number) => void;
  onAddSegment: () => void;
  onRemoveSegment: (segmentId: string) => void;
  onSynthesizeAllSegments: () => void;
  isSynthesizingAll: boolean;
}

export const AdvancedDubbingTimeline: React.FC<AdvancedDubbingTimelineProps> = ({
  segments,
  characters,
  playingSegmentId,
  exportFormat,
  onUpdateSegment,
  onSynthesizeSingleSegment,
  onStopSegmentPlayback,
  onDownloadSingleSegment,
  onAddSegment,
  onRemoveSegment,
  onSynthesizeAllSegments,
  isSynthesizingAll,
}) => {
  if (segments.length === 0) {
    return null;
  }

  const readyCount = segments.filter((s) => Boolean(s.audioBase64)).length;

  return (
    <section id="section-timeline" className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
            03. Bàn chỉnh sửa lời thoại nâng cao & Nghe thử từng câu
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Xem trước kịch bản đã phân vai, tinh chỉnh ngôn ngữ (Việt · Anh · Trung), cảm xúc, tốc độ và cao độ cho từng câu thoại trước khi xuất file tổng.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="text-xs text-slate-500 font-mono tabular-nums mr-2">
            <span>Đã tạo âm thanh: {readyCount}/{segments.length} câu</span>
          </div>

          <button
            type="button"
            onClick={onAddSegment}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 rounded-lg hover:bg-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Thêm câu thoại</span>
          </button>

          <button
            type="button"
            onClick={onSynthesizeAllSegments}
            disabled={isSynthesizingAll}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            {isSynthesizingAll ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Đang lồng tiếng toàn bộ...</span>
              </>
            ) : (
              <>
                <Volume2 className="w-3.5 h-3.5" />
                <span>Lồng tiếng & Ghép toàn bộ ({segments.length} câu)</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="divide-y divide-slate-200 mt-2">
        {segments.map((seg, idx) => {
          const character = characters.find((c) => c.id === seg.characterId) || characters[0];
          const voiceMeta = VOICE_CATALOG.find((v) => v.id === character?.voiceName);
          const isPlaying = playingSegmentId === seg.id;
          const isSynth = seg.status === "synthesizing";

          return (
            <div
              key={seg.id}
              className="py-5 first:pt-4 last:pb-1 flex flex-col xl:flex-row gap-5 items-start justify-between"
            >
              {/* Left Column: Index, Role Selector, Language Selector, Emotion Selector */}
              <div className="w-full xl:w-72 shrink-0 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500">
                    <span className="font-semibold text-slate-900">
                      Câu #{String(idx + 1).padStart(2, "0")}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{character?.gender === "female" ? "Nữ" : "Nam"}</span>
                    <span aria-hidden="true">·</span>
                    <span>{voiceMeta?.id || "Kore"}</span>
                  </div>

                  {segments.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemoveSegment(seg.id)}
                      className="text-slate-400 hover:text-red-600 transition-colors p-1 cursor-pointer"
                      title="Xóa câu thoại này"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Role / Character Selector */}
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Vai diễn
                    </label>
                    <select
                      value={seg.characterId}
                      onChange={(e) => {
                        const newChar = characters.find((c) => c.id === e.target.value);
                        if (newChar) {
                          onUpdateSegment(seg.id, {
                            characterId: newChar.id,
                            speakerName: newChar.name,
                            speed: newChar.defaultSpeed,
                            pitch: newChar.defaultPitch,
                          });
                        }
                      }}
                      className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    >
                      {characters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.voiceName})
                        </option>
                      ))}
                    </select>
                  </div>

                  {/* Language Selector (VI / EN / ZH) */}
                  <div>
                    <label className="block text-[11px] font-medium text-slate-500 mb-1">
                      Ngôn ngữ phát âm
                    </label>
                    <select
                      value={seg.language}
                      onChange={(e) =>
                        onUpdateSegment(seg.id, { language: e.target.value as LanguageCode })
                      }
                      className="w-full px-2.5 py-1.5 text-xs font-medium text-slate-900 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    >
                      {(Object.keys(LANGUAGE_META) as LanguageCode[]).map((code) => (
                        <option key={code} value={code}>
                          {LANGUAGE_META[code].codeLabel} — {LANGUAGE_META[code].nativeName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Emotion Selector */}
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Sắc thái cảm xúc câu thoại
                  </label>
                  <select
                    value={seg.emotion}
                    onChange={(e) => {
                      const chosen = EMOTION_PRESETS.find((p) => p.label === e.target.value);
                      onUpdateSegment(seg.id, {
                        emotion: e.target.value,
                        stylePrompt: chosen ? chosen.stylePrompt : seg.stylePrompt,
                      });
                    }}
                    className="w-full px-2.5 py-1.5 text-xs text-slate-800 bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
                  >
                    {EMOTION_PRESETS.map((preset) => (
                      <option key={preset.label} value={preset.label}>
                        {preset.label}
                      </option>
                    ))}
                    {!EMOTION_PRESETS.some((p) => p.label === seg.emotion) && (
                      <option value={seg.emotion}>{seg.emotion}</option>
                    )}
                  </select>
                </div>
              </div>

              {/* Center Column: Editable Dialogue Text */}
              <div className="flex-1 w-full">
                <label className="block text-[11px] font-medium text-slate-500 mb-1">
                  Nội dung lời thoại (chỉnh sửa trực tiếp nếu muốn thay đổi lời đọc)
                </label>
                <textarea
                  rows={3}
                  value={seg.text}
                  onChange={(e) => onUpdateSegment(seg.id, { text: e.target.value })}
                  className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-slate-50/70 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600 leading-relaxed resize-y"
                  placeholder="Nhập lời thoại cho nhân vật này..."
                />
                {seg.errorMessage && (
                  <p className="text-xs text-red-600 mt-1.5">
                    Lỗi tạo âm thanh: {seg.errorMessage}
                  </p>
                )}
              </div>

              {/* Right Column: Speed & Pitch Sliders + Preview & Download Controls */}
              <div className="w-full xl:w-80 shrink-0 flex flex-col justify-between gap-3 bg-slate-50/80 border border-slate-200/80 rounded-lg p-3.5">
                <div className="grid grid-cols-2 gap-3">
                  {/* Line Speed */}
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-700 mb-1">
                      <span className="font-medium">Tốc độ</span>
                      <span className="font-mono tabular-nums font-semibold text-indigo-700">
                        {seg.speed.toFixed(2)}x
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={2.0}
                      step={0.05}
                      value={seg.speed}
                      onChange={(e) =>
                        onUpdateSegment(seg.id, { speed: parseFloat(e.target.value) })
                      }
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>

                  {/* Line Pitch */}
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-700 mb-1">
                      <span className="font-medium">Cao độ</span>
                      <span className="font-mono tabular-nums font-semibold text-indigo-700">
                        {seg.pitch > 0 ? `+${seg.pitch}` : seg.pitch} st
                      </span>
                    </div>
                    <input
                      type="range"
                      min={-6}
                      max={6}
                      step={1}
                      value={seg.pitch || 0}
                      onChange={(e) =>
                        onUpdateSegment(seg.id, { pitch: parseInt(e.target.value, 10) })
                      }
                      className="w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80">
                  <div className="flex items-center gap-1.5">
                    {isPlaying ? (
                      <button
                        type="button"
                        onClick={onStopSegmentPlayback}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-slate-900 rounded-md hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Square className="w-3 h-3 fill-current" />
                        <span>Dừng</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => onSynthesizeSingleSegment(seg.id, true)}
                        disabled={isSynth}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                      >
                        {isSynth ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Đang tạo...</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3.5 h-3.5 fill-current" />
                            <span>{seg.audioBase64 ? "Nghe thử" : "Tạo & Nghe"}</span>
                          </>
                        )}
                      </button>
                    )}

                    {seg.audioBase64 && !isSynth && (
                      <button
                        type="button"
                        onClick={() => onSynthesizeSingleSegment(seg.id, true)}
                        className="p-1.5 text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors cursor-pointer"
                        title="Tạo lại giọng nói mới cho câu này"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {seg.durationSec !== undefined && (
                      <span className="text-xs font-mono tabular-nums text-slate-500">
                        {formatTimecode(seg.durationSec / seg.speed)}
                      </span>
                    )}

                    {seg.audioBase64 && (
                      <button
                        type="button"
                        onClick={() => onDownloadSingleSegment(seg, idx)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        title={`Tải câu thoại này dưới dạng .${exportFormat.toUpperCase()}`}
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>.{exportFormat.toUpperCase()}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
