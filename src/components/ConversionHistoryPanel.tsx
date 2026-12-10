import React, { useState } from "react";
import {
  Play,
  Square,
  Download,
  Edit3,
  Check,
  Trash2,
  Search,
  FolderArchive,
} from "lucide-react";
import {
  AudioExportFormat,
  HistoryAudioRecord,
  LANGUAGE_META,
  LanguageCode,
} from "../types/studio";
import { formatTimecode } from "../utils/audioEngine";

interface ConversionHistoryPanelProps {
  records: HistoryAudioRecord[];
  playingHistoryId: string | null;
  onPlayHistoryRecord: (record: HistoryAudioRecord) => void;
  onStopHistoryPlayback: () => void;
  onRenameRecord: (id: string, newName: string) => void;
  onDeleteRecord: (id: string) => void;
  onDownloadRecord: (record: HistoryAudioRecord, format: AudioExportFormat, kbps: number) => void;
}

export const ConversionHistoryPanel: React.FC<ConversionHistoryPanelProps> = ({
  records,
  playingHistoryId,
  onPlayHistoryRecord,
  onStopHistoryPlayback,
  onRenameRecord,
  onDeleteRecord,
  onDownloadRecord,
}) => {
  const [searchQuery, setSearchQuery] = useState("");
  const [langFilter, setLangFilter] = useState<"all" | LanguageCode>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [selectedFormats, setSelectedFormats] = useState<
    Record<string, { format: AudioExportFormat; kbps: number }>
  >({});

  const filteredRecords = records.filter((rec) => {
    const matchesSearch =
      !searchQuery.trim() ||
      rec.fileName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rec.scriptPreview.toLowerCase().includes(searchQuery.toLowerCase()) ||
      rec.charactersSummary.some((c) => c.toLowerCase().includes(searchQuery.toLowerCase()));
    const matchesLang = langFilter === "all" || rec.languages.includes(langFilter);
    return matchesSearch && matchesLang;
  });

  const getRecordFormat = (id: string) => {
    return selectedFormats[id] || { format: "mp3" as AudioExportFormat, kbps: 320 };
  };

  const setRecordFormat = (id: string, format: AudioExportFormat, kbps: number) => {
    setSelectedFormats((prev) => ({
      ...prev,
      [id]: { format, kbps },
    }));
  };

  return (
    <section id="section-history" className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
            05. Quản lý lịch sử chuyển đổi giọng nói
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Danh sách các file lồng tiếng đã tạo được lưu tự động trên trình duyệt. Bạn có thể đổi tên file, nghe lại và chọn tải về định dạng MP3 hoặc WAV chất lượng cao.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Language Filter Tabs */}
          <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            {(["all", "vi", "en", "zh"] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => setLangFilter(code)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  langFilter === code
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {code === "all" ? "Tất cả" : LANGUAGE_META[code].codeLabel}
              </button>
            ))}
          </div>

          {/* Search Input */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm theo tên file hoặc lời thoại..."
              className="pl-8 pr-3 py-1.5 text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded-lg focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-600 w-56"
            />
          </div>
        </div>
      </div>

      {filteredRecords.length === 0 ? (
        <div className="py-12 text-center">
          <FolderArchive className="w-8 h-8 text-slate-400 mx-auto mb-2.5 stroke-[1.5]" />
          <p className="text-sm font-medium text-slate-800">
            {records.length === 0
              ? "Chưa có file âm thanh nào trong lịch sử chuyển đổi"
              : "Không tìm thấy file khớp với bộ lọc hiện tại"}
          </p>
          <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
            {records.length === 0
              ? "Sau khi bạn bấm Lồng tiếng & Ghép toàn bộ, bản thu hoàn chỉnh sẽ tự động được lưu tại đây để nghe lại và tải về dưới dạng MP3 hoặc WAV."
              : "Hãy thử xóa từ khóa tìm kiếm hoặc chọn bộ lọc ngôn ngữ Tất cả."}
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-200 mt-2">
          {filteredRecords.map((rec) => {
            const isPlaying = playingHistoryId === rec.id;
            const isEditing = editingId === rec.id;
            const fmtConfig = getRecordFormat(rec.id);
            const dateFormatted = new Date(rec.createdAt).toLocaleString("vi-VN", {
              hour: "2-digit",
              minute: "2-digit",
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            });

            return (
              <div
                key={rec.id}
                className="py-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors px-2 -mx-2 rounded-lg"
              >
                {/* Left: Play button + Editable Filename + Unboxed Metadata */}
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  <button
                    type="button"
                    onClick={() =>
                      isPlaying ? onStopHistoryPlayback() : onPlayHistoryRecord(rec)
                    }
                    className={`mt-0.5 w-10 h-10 rounded-lg flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      isPlaying
                        ? "bg-slate-900 text-white"
                        : "bg-indigo-50 text-indigo-600 hover:bg-indigo-100"
                    }`}
                    title={isPlaying ? "Dừng phát" : "Nghe lại bản thu này"}
                  >
                    {isPlaying ? (
                      <Square className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </button>

                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-2 max-w-md">
                        <input
                          type="text"
                          value={editingName}
                          onChange={(e) => setEditingName(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              onRenameRecord(rec.id, editingName);
                              setEditingId(null);
                            } else if (e.key === "Escape") {
                              setEditingId(null);
                            }
                          }}
                          autoFocus
                          className="flex-1 px-2.5 py-1 text-sm font-semibold text-slate-900 bg-white border border-indigo-500 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
                        />
                        <button
                          type="button"
                          onClick={() => {
                            onRenameRecord(rec.id, editingName);
                            setEditingId(null);
                          }}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-white bg-indigo-600 rounded-md hover:bg-indigo-700 cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Lưu tên</span>
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <h3 className="text-sm font-semibold text-slate-900 truncate">
                          {rec.fileName}
                        </h3>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(rec.id);
                            setEditingName(rec.fileName);
                          }}
                          className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-indigo-600 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                          title="Đổi tên file"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Đổi tên</span>
                        </button>
                      </div>
                    )}

                    {/* Clean Unboxed Metadata */}
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 font-mono tabular-nums mt-1">
                      <span>Thời lượng: {formatTimecode(rec.durationSec)}</span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.characterCount} vai ({rec.charactersSummary.join(", ")})</span>
                      <span aria-hidden="true">·</span>
                      <span>{rec.segmentCount} câu thoại</span>
                      <span aria-hidden="true">·</span>
                      <span>
                        Ngôn ngữ: {rec.languages.map((l) => LANGUAGE_META[l]?.codeLabel || l.toUpperCase()).join("/")}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>Tốc độ {rec.globalSpeed.toFixed(2)}x</span>
                      <span aria-hidden="true">·</span>
                      <span>{dateFormatted}</span>
                    </div>

                    <p className="text-xs text-slate-600 mt-1.5 line-clamp-1">
                      {rec.scriptPreview}
                    </p>
                  </div>
                </div>

                {/* Right: Mini Waveform + Format Selector (MP3 320 / MP3 192 / WAV Lossless) + Download + Delete */}
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {/* Mini Waveform bars */}
                  <div className="hidden sm:flex items-center gap-0.5 h-7 px-2 bg-slate-100 rounded-md">
                    {(rec.waveformPeaks || []).slice(0, 24).map((peak, i) => (
                      <div
                        key={i}
                        className={`w-1 rounded-full ${
                          isPlaying ? "bg-indigo-600" : "bg-slate-400"
                        }`}
                        style={{ height: `${Math.max(18, Math.round(peak * 100))}%` }}
                      />
                    ))}
                  </div>

                  {/* Format & Quality Selector */}
                  <select
                    value={`${fmtConfig.format}_${fmtConfig.kbps}`}
                    onChange={(e) => {
                      const [fmt, kbpsStr] = e.target.value.split("_");
                      setRecordFormat(
                        rec.id,
                        fmt as AudioExportFormat,
                        parseInt(kbpsStr, 10)
                      );
                    }}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-50 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    aria-label="Chọn định dạng tải về"
                  >
                    <option value="mp3_320">MP3 · 320 kbps (Cao cấp)</option>
                    <option value="mp3_192">MP3 · 192 kbps (Tiêu chuẩn)</option>
                    <option value="wav_384">WAV · 24 kHz 16-bit (Lossless)</option>
                  </select>

                  <button
                    type="button"
                    onClick={() =>
                      onDownloadRecord(rec, fmtConfig.format, fmtConfig.kbps)
                    }
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      Tải .{fmtConfig.format.toUpperCase()}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => onDeleteRecord(rec.id)}
                    className="p-1.5 text-slate-400 hover:text-red-600 transition-colors rounded-md hover:bg-red-50 cursor-pointer"
                    title="Xóa bản ghi này khỏi lịch sử"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
