import dotenv from "dotenv";
dotenv.config();

import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI, ThinkingLevel, Type } from "@google/genai";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Dedicated v1beta client required for speechMetadata and speechConfig in @google/genai 3.x
const ttsAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: "v1beta",
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

const VALID_VOICES = ["Puck", "Charon", "Fenrir", "Kore", "Zephyr"] as const;

function buildLanguageInstruction(lang: string): string {
  switch (lang) {
    case "vi":
      return "Native, crystal-clear standard Vietnamese pronunciation with accurate 6 tones, natural phrasing, and warm studio clarity.";
    case "zh":
      return "Native, crystal-clear standard Mandarin Chinese (Putonghua) pronunciation with accurate 4 tones and expressive studio articulation.";
    case "en":
    default:
      return "Native, crystal-clear expressive English pronunciation with natural studio articulation and prosody.";
  }
}

function buildSpeedInstruction(speed: number): string {
  if (speed <= 0.75) {
    return "Very slow, deliberate, paused speaking pace.";
  }
  if (speed < 0.95) {
    return "Slightly slow, calm, unhurried speaking pace.";
  }
  if (speed >= 1.4) {
    return "Rapid, energetic, fast-paced speaking delivery.";
  }
  if (speed > 1.08) {
    return "Brisk, lively, slightly faster than average speaking pace.";
  }
  return "Natural, balanced conversational speaking pace.";
}

function buildPitchInstruction(pitchSemitones: number): string {
  if (pitchSemitones <= -3) {
    return "Deep, low-pitched, resonant chest voice register.";
  }
  if (pitchSemitones < -0.5) {
    return "Slightly lower-pitched, warm vocal register.";
  }
  if (pitchSemitones >= 3) {
    return "Bright, noticeably higher-pitched, light vocal register.";
  }
  if (pitchSemitones > 0.5) {
    return "Slightly higher-pitched, clear and bright vocal register.";
  }
  return "Natural balanced vocal pitch.";
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "15mb" }));

  // 1. Analyze raw text into characters (Male/Female/Narrator), emotions, languages (VI/EN/ZH), pitch, speed, and dialogue segments
  app.post("/api/analyze-script", async (req, res) => {
    try {
      const { text } = req.body;
      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Vui lòng nhập văn bản cần phân tích và chuyển giọng nói." });
      }

      const systemInstruction = `Bạn là đạo diễn âm thanh và chuyên gia phân tích kịch bản lồng tiếng đa ngôn ngữ (Tiếng Việt, Tiếng Anh, Tiếng Trung).
Nhiệm vụ của bạn là phân tích văn bản người dùng cung cấp và bóc tách thành danh sách các vai diễn (nhân vật / người dẫn chuyện) cùng từng câu thoại theo đúng thứ tự xuất hiện.

QUY TẮC QUAN TRỌNG:
1. Tự động nhận diện tất cả các vai (nhân vật) trong văn bản:
   - Nếu văn bản có lời dẫn hoặc đoạn mô tả không thuộc lời thoại trực tiếp của nhân vật, hãy gán cho vai "Người dẫn chuyện" (roleType: "narrator").
   - Nếu văn bản chỉ có một giọng đọc xuyên suốt (ví dụ bài thuyết minh, tin tức, tản văn), tạo 1 vai phù hợp nhất.
   - Nếu văn bản có hội thoại nhiều người (dù có ghi tên dạng "Minh: ..." hay dùng dấu gạch đầu dòng, ngoặc kép "— ..."), hãy tự suy luận giới tính ("male" hoặc "female") dựa trên tên gọi, đại từ xưng hô (anh, em, ông, bà, cô, chú, tôi, he, she, 先生, 女士, 他, 她...) và ngữ cảnh.
2. Phân bổ giọng đọc (voiceName) khác nhau cho các nhân vật để không bị trùng lặp:
   - Giọng NAM ("male"): Chọn từ ["Charon", "Puck", "Fenrir"]
     + "Charon": Giọng nam trầm ấm, đĩnh đạc, sâu sắc (hợp vai người dẫn chuyện nam, người trưởng thành, điềm tĩnh).
     + "Puck": Giọng nam trẻ trung, sáng, linh hoạt, giàu năng lượng (hợp vai nam chính trẻ, đối thoại sôi nổi).
     + "Fenrir": Giọng nam dày, uy lực, mạnh mẽ, kịch tính (hợp vai nam cá tính mạnh, nghiêm nghị).
   - Giọng NỮ ("female"): Chọn từ ["Kore", "Zephyr"]
     + "Kore": Giọng nữ trong trẻo, rõ ràng, sắc nét, truyền cảm (hợp vai nữ chính, dẫn chuyện nữ, thuyết minh).
     + "Zephyr": Giọng nữ mềm mại, dịu dàng, ấm áp, tự nhiên (hợp vai nữ nhẹ nhàng, tâm sự, đối thoại đời thường).
3. Gợi ý thông số giọng cho từng vai:
   - defaultSpeed: Tốc độ nói từ 0.85 đến 1.15 (mặc định 1.0).
   - defaultPitch: Cao độ từ -3 đến +3 bán âm (semitones), mặc định 0. Ví dụ nhân vật trầm/lớn tuổi có thể -1 hoặc -2; nhân vật trẻ trung/sôi nổi có thể +1.
   - defaultEmotion: Một trong các nhãn cảm xúc chuẩn: "Tự nhiên & Truyền cảm", "Hào hứng & Vui tươi", "Trầm lắng & Xúc động", "Nghiêm nghị & Quyết đoán", "Ngạc nhiên & Tò mò", "Căng thẳng & Kịch tính", "Dịu dàng & Thì thầm".
4. Xử lý nội dung câu thoại (segments[].text):
   - Trường "text" CHỈ CHỨA đúng phần lời sẽ được đọc thành tiếng.
   - TUYỆT ĐỐI KHÔNG đưa tên người nói ở đầu câu (như "Minh:", "Lan:", "Alex:", "林峰：") hoặc ghi chú kịch bản trong ngoặc (như "(cười lớn)", "[thở dài]", "(giọng run rẩy)") vào trường "text".
   - Hãy chuyển toàn bộ sắc thái trong ngoặc đó vào trường "emotion" và trường "stylePrompt" (hướng dẫn diễn xuất bằng tiếng Anh chi tiết cho bộ tổng hợp giọng nói).
5. Nhận diện ngôn ngữ chuẩn xác cho từng câu ("vi" cho Tiếng Việt, "en" cho Tiếng Anh, "zh" cho Tiếng Trung). Nếu trong một đoạn có pha trộn ngôn ngữ, hãy chọn ngôn ngữ chính của câu đó hoặc tách câu tại điểm chuyển ngôn ngữ.`;

      const response = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: `Hãy phân tích văn bản sau đây thành kịch bản lồng tiếng đa vai:\n\n${text.trim()}`,
        config: {
          systemInstruction,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              suggestedTitle: {
                type: Type.STRING,
                description: "Tên file gợi ý viết liền bằng dấu gạch ngang không dấu, ví dụ: kich-ban-hoi-thoai-minh-lan",
              },
              summary: {
                type: Type.STRING,
                description: "Tóm tắt ngắn gọn 1 câu về bối cảnh và tông giọng của văn bản bằng tiếng Việt.",
              },
              detectedLanguages: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: "Danh sách mã ngôn ngữ xuất hiện trong văn bản: 'vi', 'en', 'zh'.",
              },
              characters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING, description: "Mã định danh vai, ví dụ: char_1, char_2" },
                    name: { type: Type.STRING, description: "Tên nhân vật hoặc Người dẫn chuyện" },
                    gender: {
                      type: Type.STRING,
                      description: "Giới tính của vai: 'male' hoặc 'female'",
                    },
                    roleType: {
                      type: Type.STRING,
                      description: "'narrator' (dẫn chuyện) hoặc 'character' (nhân vật đối thoại)",
                    },
                    voiceName: {
                      type: Type.STRING,
                      description: "Một trong 5 giọng: 'Charon', 'Puck', 'Fenrir' (Nam) hoặc 'Kore', 'Zephyr' (Nữ)",
                    },
                    personaDescription: {
                      type: Type.STRING,
                      description: "Mô tả ngắn bằng tiếng Việt về chất giọng và tính cách nhân vật",
                    },
                    defaultSpeed: {
                      type: Type.NUMBER,
                      description: "Tốc độ nói mặc định gợi ý cho nhân vật này (từ 0.85 đến 1.15, mặc định 1.0)",
                    },
                    defaultPitch: {
                      type: Type.NUMBER,
                      description: "Cao độ gợi ý cho nhân vật (-3 đến +3 semitones, mặc định 0)",
                    },
                    defaultEmotion: {
                      type: Type.STRING,
                      description: "Cảm xúc chủ đạo của nhân vật",
                    },
                  },
                  required: [
                    "id",
                    "name",
                    "gender",
                    "roleType",
                    "voiceName",
                    "personaDescription",
                    "defaultSpeed",
                    "defaultPitch",
                    "defaultEmotion",
                  ],
                },
              },
              segments: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    id: { type: Type.STRING, description: "Mã câu thoại: seg_1, seg_2..." },
                    characterId: { type: Type.STRING, description: "Khớp với id trong danh sách characters" },
                    speakerName: { type: Type.STRING, description: "Tên nhân vật nói câu này" },
                    text: {
                      type: Type.STRING,
                      description: "Nội dung lời thoại thuần túy sẽ được đọc lên (đã bỏ tiền tố tên nhân vật và ghi chú trong ngoặc)",
                    },
                    language: {
                      type: Type.STRING,
                      description: "Ngôn ngữ của câu thoại: 'vi', 'en', hoặc 'zh'",
                    },
                    emotion: {
                      type: Type.STRING,
                      description: "Nhãn cảm xúc bằng tiếng Việt (ví dụ: Tự nhiên & Truyền cảm, Hào hứng & Vui tươi...)",
                    },
                    stylePrompt: {
                      type: Type.STRING,
                      description: "Hướng dẫn diễn xuất bằng tiếng Anh cho AI TTS (ví dụ: Warm, emotional, clear articulation with gentle expression)",
                    },
                  },
                  required: ["id", "characterId", "speakerName", "text", "language", "emotion", "stylePrompt"],
                },
              },
            },
            required: ["suggestedTitle", "summary", "detectedLanguages", "characters", "segments"],
          },
        },
      });

      const rawJson = (response.text ?? "{}").trim();
      const parsed = JSON.parse(rawJson);

      if (Array.isArray(parsed.characters)) {
        parsed.characters = parsed.characters.map((char: any, idx: number) => {
          const isFemale = char.gender === "female";
          let voice = char.voiceName;
          if (!VALID_VOICES.includes(voice)) {
            voice = isFemale ? (idx % 2 === 0 ? "Kore" : "Zephyr") : (idx % 2 === 0 ? "Charon" : "Puck");
          }
          const speed = typeof char.defaultSpeed === "number" ? Math.min(1.5, Math.max(0.75, char.defaultSpeed)) : 1.0;
          const pitch = typeof char.defaultPitch === "number" ? Math.min(6, Math.max(-6, Math.round(char.defaultPitch))) : 0;
          return {
            ...char,
            voiceName: voice,
            defaultSpeed: Number(speed.toFixed(2)),
            defaultPitch: pitch,
            defaultEmotion: char.defaultEmotion || "Tự nhiên & Truyền cảm",
          };
        });
      }

      return res.json(parsed);
    } catch (error: any) {
      console.error("Error analyzing script:", error);
      const status = error?.status || 500;
      const message =
        error?.message || "Không thể phân tích văn bản lúc này. Vui lòng kiểm tra lại kết nối hoặc cấu hình API Key.";
      return res.status(status).json({ error: message });
    }
  });

  // 2. Synthesize single segment audio with expressive voice, emotion, language phonetics, pitch register, and speed style
  app.post("/api/synthesize-segment", async (req, res) => {
    try {
      const { text, voiceName, stylePrompt, emotion, language = "vi", speed = 1.0, pitch = 0 } = req.body;

      if (!text || typeof text !== "string" || !text.trim()) {
        return res.status(400).json({ error: "Nội dung câu thoại không được để trống." });
      }

      const selectedVoice = VALID_VOICES.includes(voiceName) ? voiceName : "Kore";
      const numericSpeed = typeof speed === "number" ? Math.min(2.0, Math.max(0.5, speed)) : 1.0;
      const numericPitch = typeof pitch === "number" ? Math.min(6, Math.max(-6, pitch)) : 0;

      const langDirective = buildLanguageInstruction(language);
      const speedDirective = buildSpeedInstruction(numericSpeed);
      const pitchDirective = buildPitchInstruction(numericPitch);
      const emotionDirective = stylePrompt || emotion || "Expressive, clear, natural human emotion.";

      const combinedStyle = `${langDirective} ${emotionDirective} ${pitchDirective} ${speedDirective}`;

      let response;
      try {
        response = await ttsAi.models.generateContent({
          model: "gemini-3.8-flash-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: text.trim(),
                  speechMetadata: {
                    style: combinedStyle,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
          },
        });
      } catch (primaryErr: any) {
        console.warn("gemini-3.8-flash-tts fallback to gemini-3.8-flash-lite-tts:", primaryErr?.message);
        response = await ttsAi.models.generateContent({
          model: "gemini-3.8-flash-lite-tts",
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: text.trim(),
                  speechMetadata: {
                    style: combinedStyle,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
          },
        });
      }

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        return res.status(502).json({ error: "Mô hình chưa trả về dữ liệu âm thanh cho câu thoại này." });
      }

      return res.json({
        audioBase64: base64Audio,
        mimeType: "audio/wav",
        appliedStyle: combinedStyle,
      });
    } catch (error: any) {
      console.error("Error synthesizing speech:", error);
      const status = error?.status || 500;
      const message =
        error?.message || "Lỗi khi tạo giọng nói. Vui lòng thử lại hoặc kiểm tra API Key trong phần Settings > Secrets.";
      return res.status(status).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`VoxStage Studio server running on http://localhost:${PORT}`);
  });
}

startServer();
