import dotenv from "dotenv";
dotenv.config();

import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import synthesizeSegmentHandler from "./api/synthesize-segment.ts";
import voiceStudioHandler from "./api/voice-studio.ts";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.use(express.json({ limit: "12mb" }));

  // Mount API routes (shared with Vercel /api/*.ts Serverless Functions)
  app.post("/api/synthesize-segment", (req, res) => synthesizeSegmentHandler(req, res));
  app.post("/api/voice-studio", (req, res) => voiceStudioHandler(req, res));

  // Strict JSON fallback for any unmatched /api/* route or wrong HTTP method
  // Prevents SPA fallback from ever returning HTML for API requests
  app.all("/api/*", (_req, res) => {
    res.status(404).json({
      error: "API endpoint không tồn tại hoặc phương thức HTTP không được hỗ trợ.",
    });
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
    console.log(`VoxStage AI Siren Studio server running on http://localhost:${PORT}`);
  });
}

startServer();
