export async function synthesizeSpeech(text) {
  const piperPort = Number(process.env.PIPER_HTTP_PORT) || 5000;
  const piperUrl =
    process.env.PIPER_URL ||
    `http://127.0.0.1:${piperPort}/synthesize`;
  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    Number(process.env.PIPER_TIMEOUT_MS) || 30000
  );

  try {
    const response = await fetch(piperUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, length_scale: 0.95 }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(
        `Piper respondió con el estado ${response.status}: ${await response.text()}`
      );
    }

    const audio = Buffer.from(await response.arrayBuffer());
    if (
      audio.length < 12 ||
      audio.toString("ascii", 0, 4) !== "RIFF" ||
      audio.toString("ascii", 8, 12) !== "WAVE"
    ) {
      throw new Error("Piper no devolvió un archivo WAV válido.");
    }

    return audio;
  } catch (error) {
    if (error.name === "AbortError") {
      throw new Error("Piper excedió el tiempo máximo de síntesis.");
    }

    throw error;
  } finally {
    clearTimeout(timeout);
  }
}
