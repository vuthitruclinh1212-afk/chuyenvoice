import React, { useMemo, useState } from "react";
import { BarChart3, Download, RotateCcw } from "lucide-react";
import {
  UsageLedgerState,
  estimateCostVnd,
  getTodayDateKey,
  loadUsageLedger,
  resetUsageLedger,
  updateUsageBudgetSettings,
} from "../utils/usageTracker";
import { formatTimecode } from "../utils/audioEngine";
import { BronzeFiligreeCorners } from "./SirenChrome";

export const UsageBudgetTab: React.FC = () => {
  const [ledger, setLedger] = useState<UsageLedgerState>(() => loadUsageLedger());
  const todayKey = getTodayDateKey();
  const monthPrefix = todayKey.slice(0, 7);

  const stats = useMemo(() => {
    const allDays = Object.values(ledger.days).sort((a, b) =>
      b.dateKey.localeCompare(a.dateKey)
    );
    const today = ledger.days[todayKey] || {
      dateKey: todayKey,
      charsConverted: 0,
      audioDurationSec: 0,
      apiCalls: 0,
      cacheHits: 0,
    };

    const monthDays = allDays.filter((d) => d.dateKey.startsWith(monthPrefix));
    const monthChars = monthDays.reduce((s, d) => s + d.charsConverted, 0);
    const monthAudioSec = monthDays.reduce((s, d) => s + d.audioDurationSec, 0);
    const monthApiCalls = monthDays.reduce((s, d) => s + d.apiCalls, 0);
    const monthCacheHits = monthDays.reduce((s, d) => s + d.cacheHits, 0);
    const monthCostVnd = estimateCostVnd(monthChars, ledger.settings);
    const monthCostUsd = (monthChars / 1_000_000) * ledger.settings.usdPerMillionChars;
    const budgetPct = Math.min(
      100,
      Math.round((monthCostVnd / Math.max(1, ledger.settings.monthlyBudgetVnd)) * 100)
    );

    const maxChars = Math.max(1, ...monthDays.map((d) => d.charsConverted));

    return {
      allDays,
      today,
      monthChars,
      monthAudioSec,
      monthApiCalls,
      monthCacheHits,
      monthCostVnd,
      monthCostUsd,
      budgetPct,
      maxChars,
    };
  }, [ledger, todayKey, monthPrefix]);

  const handleSettingChange = (field: keyof UsageLedgerState["settings"], val: number) => {
    const next = updateUsageBudgetSettings({
      ...ledger.settings,
      [field]: val,
    });
    setLedger({ ...next });
  };

  const handleExportCsv = () => {
    const header = "Ngay,Ky tu da chuyen,Thoi luong (s),Luot goi API,Tai su dung dem,Uoc tinh chi phi (VND)\n";
    const rows = stats.allDays
      .map(
        (d) =>
          `${d.dateKey},${d.charsConverted},${d.audioDurationSec.toFixed(1)},${d.apiCalls},${d.cacheHits},${Math.round(
            estimateCostVnd(d.charsConverted, ledger.settings)
          )}`
      )
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + rows], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `voxstage-usage-${monthPrefix}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  };

  return (
    <section className="relative siren-bronze-panel rounded-2xl p-5 sm:p-6 space-y-5">
      <BronzeFiligreeCorners />

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-[#C89246]/30">
        <div>
          <h2 className="font-crest text-base sm:text-lg font-semibold tracking-[0.09em] text-[#F1E3C6] uppercase flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-cyan-300" />
            Thống Kê Sử Dụng &amp; Ngân Sách API
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Theo dõi số ký tự đã chuyển đổi, tổng thời lượng âm thanh theo ngày/tháng và ước tính chi phí API.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#081F30] hover:bg-[#103048] border border-cyan-400/40 text-xs font-semibold text-cyan-100 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Xuất CSV
          </button>
          <button
            type="button"
            onClick={() => setLedger(resetUsageLedger())}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1A1219] hover:bg-[#2A1824] border border-rose-400/35 text-xs font-semibold text-rose-200 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Đặt lại số liệu
          </button>
        </div>
      </div>

      {/* 4 KPI Summary Cards */}
      <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl bg-[#071622]/90 border border-cyan-500/25 p-4 space-y-1">
          <div className="text-[11px] font-semibold text-slate-400">Hôm nay ({todayKey})</div>
          <div className="text-xl font-mono font-bold text-cyan-200 tabular-nums">
            {stats.today.charsConverted.toLocaleString("vi-VN")} ký tự
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            {stats.today.apiCalls} lượt gọi API · {formatTimecode(stats.today.audioDurationSec)}
          </div>
        </div>

        <div className="rounded-xl bg-[#071622]/90 border border-cyan-500/25 p-4 space-y-1">
          <div className="text-[11px] font-semibold text-slate-400">Tháng {monthPrefix} · Ký tự</div>
          <div className="text-xl font-mono font-bold text-emerald-200 tabular-nums">
            {stats.monthChars.toLocaleString("vi-VN")}
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            {stats.monthApiCalls} lượt gọi · {stats.monthCacheHits} lần dùng đệm 0 Token
          </div>
        </div>

        <div className="rounded-xl bg-[#071622]/90 border border-cyan-500/25 p-4 space-y-1">
          <div className="text-[11px] font-semibold text-slate-400">Thời lượng âm thanh tháng</div>
          <div className="text-xl font-mono font-bold text-amber-200 tabular-nums">
            {(stats.monthAudioSec / 60).toFixed(1)} phút
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            Tổng {Math.round(stats.monthAudioSec)} giây âm thanh tạo mới
          </div>
        </div>

        <div className="rounded-xl bg-[#071622]/90 border border-cyan-500/25 p-4 space-y-1">
          <div className="text-[11px] font-semibold text-slate-400">Chi phí ước tính tháng</div>
          <div className="text-xl font-mono font-bold text-cyan-100 tabular-nums">
            {Math.round(stats.monthCostVnd).toLocaleString("vi-VN")} đ
          </div>
          <div className="text-[11px] text-slate-400 tabular-nums">
            ≈ ${stats.monthCostUsd.toFixed(4)} · Đã dùng {stats.budgetPct}% hạn mức
          </div>
        </div>
      </div>

      {/* Budget Configuration & Progress */}
      <div className="relative z-10 rounded-xl bg-[#071622]/85 border border-cyan-500/20 p-4 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">
              Đơn giá tham chiếu (USD / 1 triệu ký tự)
            </label>
            <input
              type="number"
              min={0}
              step={0.5}
              value={ledger.settings.usdPerMillionChars}
              onChange={(e) => handleSettingChange("usdPerMillionChars", parseFloat(e.target.value))}
              className="w-full px-3 py-1.5 rounded-lg bg-[#040D15] border border-slate-700 font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Tỷ giá (VND / USD)</label>
            <input
              type="number"
              min={1000}
              step={100}
              value={ledger.settings.vndPerUsd}
              onChange={(e) => handleSettingChange("vndPerUsd", parseFloat(e.target.value))}
              className="w-full px-3 py-1.5 rounded-lg bg-[#040D15] border border-slate-700 font-mono text-slate-100"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-400 mb-1">Hạn mức ngân sách tháng (VND)</label>
            <input
              type="number"
              min={10000}
              step={50000}
              value={ledger.settings.monthlyBudgetVnd}
              onChange={(e) => handleSettingChange("monthlyBudgetVnd", parseFloat(e.target.value))}
              className="w-full px-3 py-1.5 rounded-lg bg-[#040D15] border border-slate-700 font-mono text-slate-100"
            />
          </div>
        </div>

        <div className="space-y-1">
          <div className="flex justify-between text-[11px] text-slate-300 tabular-nums">
            <span>Mức tiêu thụ so với ngân sách tháng</span>
            <span className={stats.budgetPct >= 85 ? "text-amber-300 font-bold" : "text-emerald-300 font-bold"}>
              {stats.budgetPct}% ({Math.round(stats.monthCostVnd).toLocaleString("vi-VN")} /{" "}
              {ledger.settings.monthlyBudgetVnd.toLocaleString("vi-VN")} đ)
            </span>
          </div>
          <div className="h-2.5 rounded-full bg-[#040D15] overflow-hidden border border-slate-800">
            <div
              style={{ width: `${stats.budgetPct}%` }}
              className={`h-full transition-all ${
                stats.budgetPct >= 85
                  ? "bg-gradient-to-r from-amber-500 to-rose-500"
                  : "bg-gradient-to-r from-emerald-500 to-cyan-400"
              }`}
            />
          </div>
        </div>
      </div>

      {/* Daily Breakdown Table */}
      <div className="relative z-10 rounded-xl bg-[#071622]/85 border border-cyan-500/20 overflow-hidden">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#05101A] text-slate-400 border-b border-slate-800">
            <tr>
              <th className="px-4 py-2.5 font-semibold">Ngày</th>
              <th className="px-4 py-2.5 font-semibold text-right">Ký tự chuyển đổi</th>
              <th className="px-4 py-2.5 font-semibold text-right">Thời lượng audio</th>
              <th className="px-4 py-2.5 font-semibold text-right">Lượt API</th>
              <th className="px-4 py-2.5 font-semibold text-right">Ước tính (VND)</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70 tabular-nums">
            {stats.allDays.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-8 text-center text-slate-400">
                  Chưa có dữ liệu thống kê. Khi bạn tạo giọng nói ở tab Kịch Bản hoặc Phòng Giọng AI, hệ thống sẽ tự ghi nhận tại đây.
                </td>
              </tr>
            ) : (
              stats.allDays.slice(0, 31).map((d) => (
                <tr key={d.dateKey} className="hover:bg-cyan-500/5">
                  <td className="px-4 py-2.5 font-mono text-slate-200">{d.dateKey}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-cyan-200">
                    {d.charsConverted.toLocaleString("vi-VN")}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-slate-300">
                    {formatTimecode(d.audioDurationSec)}
                  </td>
                  <td className="px-4 py-2.5 text-right font-mono text-emerald-200">{d.apiCalls}</td>
                  <td className="px-4 py-2.5 text-right font-mono text-amber-200">
                    {Math.round(estimateCostVnd(d.charsConverted, ledger.settings)).toLocaleString("vi-VN")} đ
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
