import React from "react";
import {
  Play,
  Pause,
  Download,
  BookmarkPlus,
  RotateCcw,
} from "lucide-react";
import { AudioExportFormat } from "../types/studio";
import { formatTimecode, sanitizeAudioFileName } from "../utils/audioEngine";

interface MasterExportDeckProps {
  hasMasterAudio: boolean;
  isPlayingMaster: boolean;
  currentTimeSec: number;
  durationSec: number;
  waveformPeaks: number[];
  customFileName: string;
  exportFormat: AudioExportFormat;
  mp3Kbps: number;
  globalSpeed: number;
  globalPitch: number;
  pauseBetweenMs: number;
  onTogglePlayMaster: () => void;
  onSeekMaster: (ratio: number) => void;
  onChangeCustomFileName: (name: string) => void;
  onChangeExportFormat: (format: AudioExportFormat, kbps: number) => void;
  onChangeGlobalSpeed: (speed: number) => void;
  onChangeGlobalPitch: (pitch: number) => void;
  onChangePauseBetweenMs: (ms: number) => void;
  onDownloadMaster: () => void;
  onSaveSnapshotToHistory: () => void;
}

export const MasterExportDeck: React.FC<MasterExportDeckProps> = ({
  hasMasterAudio,
  isPlayingMaster,
  currentTimeSec,
  durationSec,
  waveformPeaks,
  customFileName,
  exportFormat,
  mp3Kbps,
  globalSpeed,
  globalPitch,
  pauseBetweenMs,
  onTogglePlayMaster,
  onSeekMaster,
  onChangeCustomFileName,
  onChangeExportFormat,
  onChangeGlobalSpeed,
  onChangeGlobalPitch,
  onChangePauseBetweenMs,
  onDownloadMaster,
  onSaveSnapshotToHistory,
}) => {
  const progressRatio = durationSec > 0 ? Math.min(1, currentTimeSec / durationSec) : 0;
  const previewFileName = sanitizeAudioFileName(customFileName, exportFormat);

  return (
    <section id="section-export" className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
            04. Trình phát bản thu tổng, đặt tên file & Xuất MP3 / WAV chất lượng cao
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Nghe kiểm tra toàn bộ đoạn hội thoại đã ghép, điều chỉnh tốc độ/cao độ tổng thể theo thời gian thực và tải file về máy với tên tùy chọn.
          </p>
        </div>

        <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
          <span>24 kHz</span>
          <span aria-hidden="true" className="mx-1.5">·</span>
          <span>16-bit PCM</span>
          <span aria-hidden="true" className="mx-1.5">·</span>
          <span>MP3 320 kbps / WAV Lossless</span>
        </div>
      </div>

      {/* Master Waveform Player */}
      <div className="mt-6 bg-slate-900 text-white rounded-xl p-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={onTogglePlayMaster}
              disabled={!hasMasterAudio}
              className="w-12 h-12 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white flex items-center justify-center transition-colors disabled:opacity-40 cursor-pointer shrink-0"
              title={isPlayingMaster ? "Tạm dừng" : "Phát bản thu tổng"}
            >
              {isPlayingMaster ? (
                <Pause className="w-5 h-5 fill-current" />
              ) : (
                <Play className="w-5 h-5 fill-current ml-0.5" />
              )}
            </button>

            <div>
              <div className="text-sm font-semibold text-white">
                {hasMasterAudio ? previewFileName : "Chưa kết xuất bản thu tổng"}
              </div>
              <div className="flex items-center gap-2 text-xs text-slate-300 font-mono tabular-nums mt-0.5">
                <span>{formatTimecode(currentTimeSec)}</span>
                <span aria-hidden="true">/</span>
                <span>{formatTimecode(durationSec)}</span>
                <span aria-hidden="true">·</span>
                <span>Tốc độ tổng {globalSpeed.toFixed(2)}x</span>
                <span aria-hidden="true">·</span>
                <span>
                  Cao độ {globalPitch > 0 ? `+${globalPitch}` : globalPitch} st
                </span>
              </div>
            </div>
          </div>

          {hasMasterAudio && (
            <button
              type="button"
              onClick={onSaveSnapshotToHistory}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-100 bg-slate-800 border border-slate-700 rounded-lg hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <BookmarkPlus className="w-3.5 h-3.5 text-indigo-400" />
              <span>Lưu bản chỉnh sửa này vào lịch sử</span>
            </button>
          )}
        </div>

        {/* Interactive Waveform Scrubber */}
        <div
          onClick={(e) => {
            if (!hasMasterAudio) return;
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            onSeekMaster(ratio);
          }}
          className={`mt-5 h-16 bg-slate-800/90 rounded-lg px-3 py-2 flex items-center gap-1 ${
            hasMasterAudio ? "cursor-pointer" : "opacity-50"
          }`}
          title={hasMasterAudio ? "Nhấp để tua đến vị trí bất kỳ" : "Hãy bấm Lồng tiếng & Ghép toàn bộ để nghe"}
        >
          {(waveformPeaks.length > 0 ? waveformPeaks : Array.from({ length: 64 }, () => 0.15)).map(
            (peak, idx, arr) => {
              const barRatio = idx / arr.length;
              const isPassed = hasMasterAudio && barRatio <= progressRatio;
              return (
                <div
                  key={idx}
                  className={`flex-1 rounded-full transition-colors ${
                    isPassed ? "bg-indigo-400" : "bg-slate-600 hover:bg-slate-500"
                  }`}
                  style={{ height: `${Math.max(14, Math.round(peak * 100))}%` }}
                />
              );
            }
          )}
        </div>
      </div>

      {/* Global Speed, Pitch, Pause & File Naming / Format Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 mt-6">
        {/* Left 6 cols: Global DSP Speed, Pitch & Pause */}
        <div className="lg:col-span-6 border border-slate-200 rounded-lg p-4 bg-slate-50/50 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-slate-900">
              Tinh chỉnh âm thanh tổng thể (Tốc độ · Cao độ · Nhịp nghỉ)
            </h3>
            <button
              type="button"
              onClick={() => {
                onChangeGlobalSpeed(1.0);
                onChangeGlobalPitch(0);
                onChangePauseBetweenMs(350);
              }}
              className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Về mặc định</span>
            </button>
          </div>

          {/* Global Speed with presets */}
          <div>
            <div className="flex items-center justify-between text-xs text-slate-700 mb-1.5">
              <span className="font-medium">Tốc độ nói tổng thể</span>
              <div className="flex items-center gap-1">
                {[0.75, 0.9, 1.0, 1.15, 1.25, 1.5].map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => onChangeGlobalSpeed(preset)}
                    className={`px-2 py-0.5 text-[11px] font-mono tabular-nums rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      Math.abs(globalSpeed - preset) < 0.02
                        ? "bg-indigo-600 text-white font-semibold"
                        : "bg-white border border-slate-200 text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    {preset}x
                  </button>
                ))}
              </div>
            </div>
            <input
              type="range"
              min={0.5}
              max={2.0}
              step={0.05}
              value={globalSpeed}
              onChange={(e) => onChangeGlobalSpeed(parseFloat(e.target.value))}
              className="w-full accent-indigo-600 cursor-pointer"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {/* Global Pitch */}
            <div>
              <div className="flex items-center justify-between text-xs text-slate-700 mb-1">
                <span className="font-medium">Cao độ tổng (Pitch)</span>
                <span className="font-mono tabular-nums font-semibold text-indigo-700">
                  {globalPitch > 0 ? `+${globalPitch}` : globalPitch} bán âm
                </span>
              </div>
              <input
                type="range"
                min={-6}
                max={6}
                step={1}
                value={globalPitch}
                onChange={(e) => onChangeGlobalPitch(parseInt(e.target.value, 10))}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>

            {/* Pause between lines */}
            <div>
              <div className="flex items-center justify-between text-xs text-slate-700 mb-1">
                <span className="font-medium">Khoảng nghỉ giữa câu</span>
                <span className="font-mono tabular-nums font-semibold text-indigo-700">
                  {pauseBetweenMs} ms
                </span>
              </div>
              <input
                type="range"
                min={100}
                max={1200}
                step={50}
                value={pauseBetweenMs}
                onChange={(e) => onChangePauseBetweenMs(parseInt(e.target.value, 10))}
                className="w-full accent-indigo-600 cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* Right 6 cols: Custom Filename, Format Selector (MP3 / WAV), and Download CTA */}
        <div className="lg:col-span-6 border border-slate-200 rounded-lg p-4 bg-slate-50/50 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                Đặt tên file âm thanh tải về
              </label>
              <div className="flex items-center">
                <input
                  type="text"
                  value={customFileName}
                  onChange={(e) => onChangeCustomFileName(e.target.value)}
                  placeholder="nhap-ten-file-cua-ban"
                  className="flex-1 px-3.5 py-2 text-sm font-medium text-slate-900 bg-white border border-slate-200 rounded-l-lg focus:outline-none focus:ring-2 focus:ring-indigo-600"
                />
                <span className="px-3 py-2 text-sm font-mono font-semibold text-slate-600 bg-slate-100 border border-l-0 border-slate-200 rounded-r-lg select-none">
                  .{exportFormat}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-900 mb-1.5">
                Định dạng & Chất lượng xuất file
              </label>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => onChangeExportFormat("mp3", 320)}
                  className={`px-3 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                    exportFormat === "mp3" && mp3Kbps === 320
                      ? "bg-indigo-50/80 border-indigo-600 text-indigo-950"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-semibold whitespace-nowrap">MP3 · 320 kbps</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Chất lượng cao nhất</div>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeExportFormat("mp3", 192)}
                  className={`px-3 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                    exportFormat === "mp3" && mp3Kbps === 192
                      ? "bg-indigo-50/80 border-indigo-600 text-indigo-950"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-semibold whitespace-nowrap">MP3 · 192 kbps</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">Dung lượng tối ưu</div>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeExportFormat("wav", 384)}
                  className={`px-3 py-2 text-left rounded-lg border transition-colors cursor-pointer ${
                    exportFormat === "wav"
                      ? "bg-indigo-50/80 border-indigo-600 text-indigo-950"
                      : "bg-white border-slate-200 text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-semibold whitespace-nowrap">WAV · Lossless</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">24 kHz 16-bit PCM</div>
                </button>
              </div>
            </div>
          </div>

          <div className="pt-2 flex items-center justify-between gap-3">
            <div className="text-xs text-slate-500 truncate">
              File xuất: <span className="font-mono font-medium text-slate-800">{previewFileName}</span>
            </div>

            <button
              type="button"
              onClick={onDownloadMaster}
              disabled={!hasMasterAudio}
              className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-semibold text-white bg-slate-900 rounded-lg hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 disabled:opacity-40 cursor-pointer"
            >
              <Download className="w-4 h-4" />
              <span>Tải về máy (.{exportFormat.toUpperCase()})</span>
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};
