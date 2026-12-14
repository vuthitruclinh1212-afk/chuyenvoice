import React, { useState } from "react";
import { Plus, Settings2, Check } from "lucide-react";
import { DetectedCharacter, VOICE_CATALOG, VoiceId } from "../types/studio";
import { BronzeFiligreeCorners, MiniSirenWave } from "./SirenChrome";

interface CastSidebarProps {
  characters: DetectedCharacter[];
  detectTitle: boolean;
  onChangeDetectTitle: (v: boolean) => void;
  titleGender: "male" | "female";
  onChangeTitleGender: (g: "male" | "female") => void;
  titlePauseSec: number;
  onChangeTitlePauseSec: (sec: number) => void;
  defaultNarratorGender: "male" | "female";
  onChangeDefaultNarratorGender: (g: "male" | "female") => void;
  onAssignCharacterVoice: (charKey: string, voice: VoiceId) => void;
  onToggleCharacterGender: (charKey: string, gender: "male" | "female") => void;
  onAddRoleTemplate: (name: string, gender: "male" | "female") => void;
}

export const CastSidebar: React.FC<CastSidebarProps> = ({
  characters,
  detectTitle,
  onChangeDetectTitle,
  titleGender,
  onChangeTitleGender,
  titlePauseSec,
  onChangeTitlePauseSec,
  defaultNarratorGender,
  onChangeDefaultNarratorGender,
  onAssignCharacterVoice,
  onToggleCharacterGender,
  onAddRoleTemplate,
}) => {
  const [addingRole, setAddingRole] = useState(false);
  const [newRoleName, setNewRoleName] = useState("");
  const [newRoleGender, setNewRoleGender] = useState<"male" | "female">("female");

  const handleConfirmAddRole = () => {
    const clean = newRoleName.trim();
    if (!clean) return;
    onAddRoleTemplate(clean, newRoleGender);
    setNewRoleName("");
    setAddingRole(false);
  };

  return (
    <aside className="relative siren-bronze-panel rounded-2xl p-4 flex flex-col justify-between gap-4">
      <BronzeFiligreeCorners />

      <div className="space-y-3.5 relative z-10">
        {/* Panel Title */}
        <div className="pb-2.5 border-b border-[#C89246]/30">
          <h2 className="font-crest text-[13px] font-semibold tracking-[0.1em] text-[#F1E3C6] uppercase">
            Dàn Diễn Viên &amp; Giọng Ca Siren
          </h2>
        </div>

        {/* Subheader + Add role */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] font-semibold tracking-wider text-slate-300/90 uppercase">
            Dàn diễn viên ({characters.length} vai)
          </span>
          <button
            type="button"
            onClick={() => setAddingRole((v) => !v)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#0D2231] hover:bg-[#133247] border border-cyan-400/30 text-cyan-200 text-[11px] font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <Plus className="w-3 h-3" />
            Thêm vai
          </button>
        </div>

        {/* Inline Add Role Mini Drawer */}
        {addingRole && (
          <div className="p-2.5 rounded-xl bg-[#071622] border border-emerald-400/35 space-y-2">
            <input
              type="text"
              value={newRoleName}
              onChange={(e) => setNewRoleName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") handleConfirmAddRole();
                if (e.key === "Escape") setAddingRole(false);
              }}
              placeholder="Tên nhân vật (VD: Hoàng, Mai...)"
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#040D14] border border-slate-700 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
              autoFocus
            />
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-lg bg-[#040D14] p-0.5 border border-slate-700/80">
                <button
                  type="button"
                  onClick={() => setNewRoleGender("male")}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    newRoleGender === "male"
                      ? "bg-emerald-500/25 text-emerald-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Nam
                </button>
                <button
                  type="button"
                  onClick={() => setNewRoleGender("female")}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold cursor-pointer ${
                    newRoleGender === "female"
                      ? "bg-purple-500/25 text-purple-300"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Nữ
                </button>
              </div>
              <button
                type="button"
                onClick={handleConfirmAddRole}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-200 text-[11px] font-semibold cursor-pointer"
              >
                <Check className="w-3 h-3" />
                Chèn vào kịch bản
              </button>
            </div>
          </div>
        )}

        {/* Color-Coded Character Cards */}
        <div className="space-y-2.5 max-h-[370px] overflow-y-auto pr-0.5">
          {characters.length === 0 ? (
            <div className="p-4 rounded-xl bg-[#071521]/80 border border-slate-700/60 text-center text-xs text-slate-400">
              Nhập kịch bản ở khung bên phải để tự động phân vai (0 Token).
            </div>
          ) : (
            characters.map((char, idx) => {
              const isNarrator = char.roleType === "narrator";
              const isFemale = char.gender === "female";
              const tone = isNarrator ? "teal" : isFemale ? "amethyst" : "emerald";

              const cardStyle =
                tone === "teal"
                  ? "bg-gradient-to-br from-[#0A2538]/80 to-[#071928]/90 border-sky-400/40 hover:border-sky-300/60"
                  : tone === "amethyst"
                  ? "bg-gradient-to-br from-[#2B1543]/75 to-[#160D28]/90 border-purple-400/45 hover:border-purple-300/65"
                  : "bg-gradient-to-br from-[#08302C]/75 to-[#061C1D]/90 border-emerald-400/45 hover:border-emerald-300/65";

              const tagColor =
                tone === "teal"
                  ? "text-cyan-300"
                  : tone === "amethyst"
                  ? "text-purple-300"
                  : "text-emerald-300";

              const voiceObj = VOICE_CATALOG.find((v) => v.id === char.voiceName);

              return (
                <div
                  key={char.key}
                  className={`rounded-xl border p-3 transition-colors ${cardStyle}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className={`text-xs font-bold ${tagColor}`}>
                          [{isNarrator ? "Dẫn chuyện" : char.name}]
                        </span>
                        <span className="text-xs font-semibold text-slate-100 truncate">
                          {isNarrator
                            ? "Người dẫn chuyện"
                            : isFemale
                            ? "Nhân vật Nữ"
                            : "Nhân vật Nam"}
                        </span>
                      </div>

                      {/* Voice selector */}
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <select
                          aria-label={`Chọn giọng cho ${char.name}`}
                          value={char.voiceName}
                          onChange={(e) => onAssignCharacterVoice(char.key, e.target.value as VoiceId)}
                          className="w-full max-w-[168px] text-[11px] font-medium bg-[#040D15]/90 border border-slate-600/60 rounded-md px-2 py-1 text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
                        >
                          {VOICE_CATALOG.map((v) => (
                            <option key={v.id} value={v.id} className="bg-[#081622] text-slate-100">
                              {v.name} ({v.sirenTitle})
                            </option>
                          ))}
                        </select>
                        {!isNarrator && (
                          <button
                            type="button"
                            onClick={() =>
                              onToggleCharacterGender(char.key, isFemale ? "male" : "female")
                            }
                            title="Đổi giới tính vai diễn"
                            className={`px-1.5 py-1 rounded-md text-[10px] font-bold border whitespace-nowrap shrink-0 cursor-pointer ${
                              isFemale
                                ? "bg-purple-500/20 border-purple-400/40 text-purple-200"
                                : "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                            }`}
                          >
                            {isFemale ? "Nữ" : "Nam"}
                          </button>
                        )}
                      </div>

                      <div className="mt-1.5 flex items-center gap-2 text-[11px] text-slate-300/85">
                        <span className="tabular-nums">{char.lineCount} câu thoại</span>
                        <span className="text-slate-600">·</span>
                        <span className="truncate text-slate-300">
                          Sắc thái: {char.emotionHint || voiceObj?.tone.split("·")[0]}
                        </span>
                      </div>
                    </div>

                    <div className="pt-1">
                      <MiniSirenWave tone={tone} seed={idx + 1} />
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Director Options Box (TÙY CHỌN ĐẠO DIỄN) */}
      <div className="relative z-10 rounded-xl bg-[#071622]/90 border border-cyan-500/25 p-3.5 space-y-3">
        <div className="flex items-center gap-1.5 text-[11px] font-bold tracking-[0.08em] text-[#E9D8B4] uppercase">
          <Settings2 className="w-3.5 h-3.5 text-cyan-300" />
          Tùy chọn đạo diễn
        </div>

        {/* Toggle: Title detection */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-200">
            Nhận biết Tựa đề:{" "}
            <strong className={detectTitle ? "text-cyan-300" : "text-slate-400"}>
              {detectTitle ? "Bật" : "Tắt"}
            </strong>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={detectTitle}
            onClick={() => onChangeDetectTitle(!detectTitle)}
            className={`relative w-10 h-5 rounded-full transition-colors cursor-pointer shrink-0 ${
              detectTitle
                ? "bg-gradient-to-r from-emerald-500 to-cyan-400 shadow-[0_0_10px_rgba(0,229,255,0.4)]"
                : "bg-slate-700"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white transition-transform ${
                detectTitle ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Toggle: Title gender */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-200">
            Giới tính Tựa đề:{" "}
            <strong className={titleGender === "female" ? "text-purple-300" : "text-emerald-300"}>
              {titleGender === "female" ? "Nữ" : "Nam"}
            </strong>
          </span>
          <div className="inline-flex rounded-lg bg-[#040D15] border border-slate-700/80 p-0.5">
            <button
              type="button"
              disabled={!detectTitle}
              onClick={() => onChangeTitleGender("male")}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                titleGender === "male"
                  ? "bg-emerald-500/25 text-emerald-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Nam
            </button>
            <button
              type="button"
              disabled={!detectTitle}
              onClick={() => onChangeTitleGender("female")}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-40 ${
                titleGender === "female"
                  ? "bg-purple-500/25 text-purple-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Nữ
            </button>
          </div>
        </div>

        {/* Pause after title */}
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="text-slate-200">
            Nghỉ sau Tựa đề:{" "}
            <strong className="text-amber-300 tabular-nums">
              {titlePauseSec === 0 ? "0s" : `${titlePauseSec}s`}
            </strong>
          </span>
          <select
            aria-label="Nghỉ sau tựa đề"
            disabled={!detectTitle}
            value={titlePauseSec}
            onChange={(e) => onChangeTitlePauseSec(Number(e.target.value))}
            className="text-[11px] font-semibold tabular-nums bg-[#040D15] border border-slate-700 rounded-md px-2 py-1 text-amber-200 focus:outline-none focus:border-amber-400 disabled:opacity-40 cursor-pointer"
          >
            <option value={0}>0s (Liên tục)</option>
            <option value={1.5}>1.5s</option>
            <option value={2.5}>2.5s</option>
            <option value={5}>5.0s</option>
          </select>
        </div>

        {/* Narrator default gender */}
        <div className="flex items-center justify-between gap-2 text-xs pt-2 border-t border-slate-800/80">
          <span className="text-slate-300">Giọng dẫn chuyện:</span>
          <div className="inline-flex rounded-lg bg-[#040D15] border border-slate-700/80 p-0.5">
            <button
              type="button"
              onClick={() => onChangeDefaultNarratorGender("male")}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                defaultNarratorGender === "male"
                  ? "bg-cyan-500/25 text-cyan-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Nam
            </button>
            <button
              type="button"
              onClick={() => onChangeDefaultNarratorGender("female")}
              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                defaultNarratorGender === "female"
                  ? "bg-purple-500/25 text-purple-200"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Nữ
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
