import React from "react";
import { Volume2, Loader2, RotateCcw, Sliders } from "lucide-react";
import {
  EMOTION_PRESETS,
  ScriptCharacter,
  VOICE_CATALOG,
  VoiceId,
} from "../types/studio";

interface RoleVoiceMatrixProps {
  characters: ScriptCharacter[];
  segmentCountsByChar: Record<string, number>;
  previewingCharId: string | null;
  onUpdateCharacter: (charId: string, patch: Partial<ScriptCharacter>, propagateToSegments: boolean) => void;
  onPreviewCharacterVoice: (char: ScriptCharacter) => void;
}

export const RoleVoiceMatrix: React.FC<RoleVoiceMatrixProps> = ({
  characters,
  segmentCountsByChar,
  previewingCharId,
  onUpdateCharacter,
  onPreviewCharacterVoice,
}) => {
  if (characters.length === 0) {
    return null;
  }

  return (
    <section id="section-roles" className="bg-white border border-slate-200 rounded-xl p-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-200">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 tracking-tight">
            02. Phân vai nhân vật & Cấu hình giọng đọc Nam / Nữ
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            AI đã tự động nhận diện giới tính và tính cách từng vai. Bạn có thể đổi giọng Nam/Nữ, chỉnh tốc độ, cao độ và cảm xúc chủ đạo cho từng nhân vật.
          </p>
        </div>
        <div className="text-xs text-slate-500 font-mono tabular-nums whitespace-nowrap shrink-0">
          <span>{characters.length} vai diễn đã nhận diện</span>
          <span aria-hidden="true" className="mx-2">·</span>
          <span>5 giọng phòng thu đa ngôn ngữ</span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5 mt-6">
        {characters.map((char) => {
          const isPreviewing = previewingCharId === char.id;
          const lineCount = segmentCountsByChar[char.id] || 0;

          return (
            <div
              key={char.id}
              className="border border-slate-200 rounded-lg p-5 bg-slate-50/50 flex flex-col justify-between gap-4 transition-colors hover:border-slate-300"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-slate-900">
                      {char.name}
                    </h3>
                    <div className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                      <span>{char.roleType === "narrator" ? "Người dẫn chuyện" : "Nhân vật thoại"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{char.gender === "female" ? "Giọng Nữ" : "Giọng Nam"}</span>
                      <span aria-hidden="true">·</span>
                      <span>{lineCount} câu</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onPreviewCharacterVoice(char)}
                    disabled={isPreviewing}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 cursor-pointer"
                    title="Nghe thử giọng của nhân vật này"
                  >
                    {isPreviewing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-600" />
                        <span>Đang tạo mẫu...</span>
                      </>
                    ) : (
                      <>
                        <Volume2 className="w-3.5 h-3.5 text-indigo-600" />
                        <span>Nghe thử giọng</span>
                      </>
                    )}
                  </button>
                </div>

                <p className="text-xs text-slate-600 mt-2 line-clamp-2">
                  {char.personaDescription}
                </p>

                {/* Gender Switch + Voice Selection */}
                <div className="mt-4 space-y-3">
                  <div>
                    <div className="flex items-center justify-between text-xs font-medium text-slate-700 mb-1.5">
                      <span>Giới tính & Giọng lồng tiếng</span>
                      <div className="inline-flex items-center gap-1 bg-slate-200/70 p-0.5 rounded-md">
                        <button
                          type="button"
                          onClick={() => {
                            const nextVoice: VoiceId = char.voiceName === "Kore" || char.voiceName === "Zephyr" ? "Charon" : char.voiceName;
                            onUpdateCharacter(char.id, { gender: "male", voiceName: nextVoice }, true);
                          }}
                          className={`px-2 py-0.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            char.gender === "male"
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          Nam
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            const nextVoice: VoiceId =
                              char.voiceName === "Charon" || char.voiceName === "Puck" || char.voiceName === "Fenrir"
                                ? "Kore"
                                : char.voiceName;
                            onUpdateCharacter(char.id, { gender: "female", voiceName: nextVoice }, true);
                          }}
                          className={`px-2 py-0.5 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                            char.gender === "female"
                              ? "bg-white text-slate-900 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          Nữ
                        </button>
                      </div>
                    </div>

                    <select
                      value={char.voiceName}
                      onChange={(e) => {
                        const selectedId = e.target.value as VoiceId;
                        const found = VOICE_CATALOG.find((v) => v.id === selectedId);
                        onUpdateCharacter(
                          char.id,
                          {
                            voiceName: selectedId,
                            gender: found ? found.gender : char.gender,
                          },
                          true
                        );
                      }}
                      className="w-full px-3 py-2 text-xs font-medium text-slate-900 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    >
                      <optgroup label="Giọng Nam (Male Voices)">
                        {VOICE_CATALOG.filter((v) => v.gender === "male").map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label} — {v.tone}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Giọng Nữ (Female Voices)">
                        {VOICE_CATALOG.filter((v) => v.gender === "female").map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label} — {v.tone}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>

                  {/* Character Default Emotion */}
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Cảm xúc chủ đạo của vai
                    </label>
                    <select
                      value={char.defaultEmotion}
                      onChange={(e) => {
                        onUpdateCharacter(char.id, { defaultEmotion: e.target.value }, true);
                      }}
                      className="w-full px-3 py-2 text-xs text-slate-800 bg-white border border-slate-200 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-600"
                    >
                      {EMOTION_PRESETS.map((preset) => (
                        <option key={preset.label} value={preset.label}>
                          {preset.label}
                        </option>
                      ))}
                      {!EMOTION_PRESETS.some((p) => p.label === char.defaultEmotion) && (
                        <option value={char.defaultEmotion}>{char.defaultEmotion}</option>
                      )}
                    </select>
                  </div>

                  {/* Speed and Pitch Sliders */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-700 mb-1">
                        <span className="font-medium">Tốc độ nói</span>
                        <span className="font-mono tabular-nums text-indigo-700 font-semibold">
                          {char.defaultSpeed.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={2.0}
                        step={0.05}
                        value={char.defaultSpeed}
                        onChange={(e) =>
                          onUpdateCharacter(char.id, { defaultSpeed: parseFloat(e.target.value) }, true)
                        }
                        className="w-full accent-indigo-600 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                        <span>0.5x</span>
                        <span>1.0x</span>
                        <span>2.0x</span>
                      </div>
                    </div>

                    <div>
                      <div className="flex items-center justify-between text-xs text-slate-700 mb-1">
                        <span className="font-medium">Cao độ (Pitch)</span>
                        <span className="font-mono tabular-nums text-indigo-700 font-semibold">
                          {char.defaultPitch > 0 ? `+${char.defaultPitch}` : char.defaultPitch} st
                        </span>
                      </div>
                      <input
                        type="range"
                        min={-6}
                        max={6}
                        step={1}
                        value={char.defaultPitch}
                        onChange={(e) =>
                          onUpdateCharacter(char.id, { defaultPitch: parseInt(e.target.value, 10) }, true)
                        }
                        className="w-full accent-indigo-600 cursor-pointer"
                      />
                      <div className="flex justify-between text-[11px] text-slate-400 font-mono tabular-nums">
                        <span>-6 Trầm</span>
                        <span>0</span>
                        <span>+6 Cao</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200/80 flex items-center justify-between text-xs text-slate-500">
                <span className="inline-flex items-center gap-1">
                  <Sliders className="w-3 h-3" />
                  <span>Áp dụng cho {lineCount} câu thoại</span>
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateCharacter(
                      char.id,
                      { defaultSpeed: 1.0, defaultPitch: 0, defaultEmotion: "Tự nhiên & Truyền cảm" },
                      true
                    )
                  }
                  className="inline-flex items-center gap-1 text-slate-500 hover:text-slate-900 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Đặt lại chuẩn</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
