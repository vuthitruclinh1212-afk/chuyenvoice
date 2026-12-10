import dotenv from "dotenv";
dotenv.config();

import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import analyzeScriptHandler from "./api/analyze-script";
import synthesizeSegmentHandler from "./api/synthesize-segment";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: "15mb" }));

  // Mount API routes (shared with Vercel /api/*.ts Serverless Functions)
  app.post("/api/analyze-script", (req, res) => analyzeScriptHandler(req, res));
  app.post("/api/synthesize-segment", (req, res) => synthesizeSegmentHandler(req, res));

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
