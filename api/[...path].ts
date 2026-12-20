import type { Request, Response } from "express";
import app from "../dist-server/index.js";
import { ensureAppReady } from "../dist-server/bootstrap.js";

export const config = { api: { bodyParser: false } };

export default async function handler(req: Request, res: Response) {
  try {
    await ensureAppReady();
    app(req, res);
  } catch (error) {
    console.error("VELORA API initialization failed:", error);
    res.status(503).json({ error: "The publishing service is temporarily unavailable." });
  }
}
