import { GoogleGenAI } from "@google/genai";
import { parseScriptLocally } from "../src/utils/scriptFallbackParser";

const VALID_VOICES = ["Puck", "Charon", "Fenrir", "Kore", "Zephyr"] as const;

function withTimeout<T>(promise: Promise<T>, ms: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(timeoutMessage));
    }, ms);
    promise
      .then((val) => {
        clearTimeout(timer);
        resolve(val);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export default async function handler(req: any, res: any) {
  if (req.method && req.method !== "POST") {
    return res.status(405).json({ error: "Method Not Allowed" });
  }

  try {
    const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
    const { text } = body;

    if (!text || typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Vui lòng nhập văn bản cần phân tích và chuyển giọng nói." });
    }

    if (!process.env.GEMINI_API_KEY) {
      // Fallback to deterministic local script analysis if GEMINI_API_KEY is not yet configured on external host
      const fallbackResult = parseScriptLocally(text);
      return res.status(200).json(fallbackResult);
    }

    const ai = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });

    const prompt = `Bạn là đạo diễn âm thanh và chuyên gia phân tích kịch bản lồng tiếng đa ngôn ngữ (Tiếng Việt, Tiếng Anh, Tiếng Trung).
Hãy phân tích văn bản người dùng cung cấp và bóc tách thành danh sách các vai diễn (nhân vật / người dẫn chuyện) cùng từng câu thoại theo đúng thứ tự xuất hiện.

QUY TẮC:
1. Nhận diện vai diễn (characters):
   - Lời dẫn hoặc đoạn mô tả không thuộc lời thoại nhân vật -> gán cho vai "Người dẫn chuyện" (roleType: "narrator").
   - Lời thoại nhân vật -> suy luận giới tính ("male" hoặc "female") dựa trên tên, đại từ xưng hô và ngữ cảnh (roleType: "character").
   - Phân bổ giọng đọc (voiceName) khác nhau cho các vai:
     + Giọng NAM ("male"): chọn từ ["Charon", "Puck", "Fenrir"] ("Charon" trầm ấm đĩnh đạc, "Puck" trẻ trung linh hoạt, "Fenrir" dày mạnh mẽ).
     + Giọng NỮ ("female"): chọn từ ["Kore", "Zephyr"] ("Kore" trong trẻo truyền cảm, "Zephyr" dịu dàng ấm áp).
   - defaultSpeed: từ 0.85 đến 1.15 (mặc định 1.0).
   - defaultPitch: từ -3 đến 3 (mặc định 0).
   - defaultEmotion: chọn 1 trong ["Tự nhiên & Truyền cảm", "Hào hứng & Vui tươi", "Trầm lắng & Xúc động", "Nghiêm nghị & Quyết đoán", "Ngạc nhiên & Tò mò", "Căng thẳng & Kịch tính", "Dịu dàng & Thì thầm"].
2. Xử lý câu thoại (segments):
   - Trường "text" CHỈ CHỨA đúng phần lời sẽ được đọc thành tiếng. KHÔNG đưa tên người nói ở đầu câu (như "Minh:", "Lan:") hoặc ghi chú trong ngoặc (như "(trầm ấm)") vào "text".
   - Chuyển sắc thái trong ngoặc vào "emotion" (tiếng Việt) và "stylePrompt" (tiếng Anh, ví dụ: "Warm, emotional, clear studio articulation").
   - Trường "language": mã ngôn ngữ của câu ("vi", "en", hoặc "zh").

Trả về DUY NHẤT 1 đối tượng JSON đúng cấu trúc sau:
{
  "suggestedTitle": "ten-file-khong-dau",
  "summary": "Tóm tắt 1 câu bằng tiếng Việt",
  "detectedLanguages": ["vi"],
  "characters": [
    {
      "id": "char_1",
      "name": "Tên vai",
      "gender": "male",
      "roleType": "narrator",
      "voiceName": "Charon",
      "personaDescription": "Mô tả chất giọng",
      "defaultSpeed": 1.0,
      "defaultPitch": 0,
      "defaultEmotion": "Tự nhiên & Truyền cảm"
    }
  ],
  "segments": [
    {
      "id": "seg_1",
      "characterId": "char_1",
      "speakerName": "Tên vai",
      "text": "Nội dung câu đọc",
      "language": "vi",
      "emotion": "Tự nhiên & Truyền cảm",
      "stylePrompt": "Warm, clear narrative delivery"
    }
  ]
}

VĂN BẢN CẦN PHÂN TÍCH:
${text.trim()}`;

    let response: any = null;
    const analysisModels = ["gemini-3.5-flash-lite", "gemini-3.5-flash-lite", "gemini-4-hydrogen"];

    for (let attempt = 0; attempt < analysisModels.length; attempt++) {
      try {
        response = await withTimeout(
          ai.models.generateContent({
            model: analysisModels[attempt],
            contents: prompt,
            config: {
              responseMimeType: "application/json",
            },
          }),
          14000,
          "Timeout on script analysis"
        );
        if (response?.text) {
          break;
        }
      } catch (_err) {
        if (attempt < analysisModels.length - 1) {
          await sleep(900 * (attempt + 1));
        }
      }
    }

    if (!response?.text) {
      // Resilient fallback to deterministic parser if LLM is temporarily overloaded (503/429)
      const fallbackResult = parseScriptLocally(text);
      return res.status(200).json(fallbackResult);
    }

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
          id: char.id || `char_${idx + 1}`,
          name: char.name || `Vai ${idx + 1}`,
          gender: isFemale ? "female" : "male",
          roleType: char.roleType === "narrator" ? "narrator" : "character",
          voiceName: voice,
          personaDescription: char.personaDescription || "Giọng đọc phòng thu rõ ràng, truyền cảm",
          defaultSpeed: Number(speed.toFixed(2)),
          defaultPitch: pitch,
          defaultEmotion: char.defaultEmotion || "Tự nhiên & Truyền cảm",
        };
      });
    }

    return res.status(200).json(parsed);
  } catch (_error: any) {
    // Even if an unexpected JSON parse error occurs, fallback cleanly to local role parser
    try {
      const body = typeof req.body === "string" ? JSON.parse(req.body || "{}") : req.body || {};
      if (body?.text) {
        return res.status(200).json(parseScriptLocally(body.text));
      }
    } catch {
      // ignore
    }
    return res.status(500).json({
      error: "Không thể phân tích văn bản lúc này. Vui lòng thử lại sau giây lát.",
    });
  }
}
