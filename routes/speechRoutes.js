import { Router } from "express";
import { synthesizeSpeech } from "../services/textToSpeech.js";

export function createSpeechRouter(synthesize = synthesizeSpeech) {
  const router = Router();

  router.post("/tts", async (req, res) => {
    const { text } = req.body ?? {};

    if (typeof text !== "string" || !text.trim()) {
      return res.status(400).json({ error: "Non-empty text is required" });
    }

    try {
      const audio = await synthesize(text.trim());
      res.type("audio/wav").send(audio);
    } catch (error) {
      console.error(error);
      res.status(502).json({ error: error.message });
    }
  });

  return router;
}
