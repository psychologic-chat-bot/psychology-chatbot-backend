import dotenv from "dotenv";
import path from "path";
import { fileURLToPath } from "url";
import { createApp } from "./app.js";
import { loadDocuments } from "./documents.js";
import { createChatService } from "./services/chatService.js";
import { startPiperHttpServer } from "./services/piperHttpServer.js";
import { createSessionProgress } from "./services/sessionProgress.js";

dotenv.config();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const documents = await loadDocuments();
const sessionProgress = await createSessionProgress(
  path.join(__dirname, ".data", "session-progress.json")
);
const chatService = createChatService({
  documents,
  getCurrentSession: sessionProgress.getCurrentSession,
});
const app = createApp({ documents, sessionProgress, chatService });
let stopPiperHttpServer;

try {
  stopPiperHttpServer = await startPiperHttpServer();
} catch (error) {
  console.error("Could not start Piper HTTP server:", error);
}

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || "0.0.0.0";

const server = app.listen(port, host, () => {
  console.log(`Server listening on ${host}:${port}`);
});

async function shutdown() {
  await new Promise((resolve) => server.close(resolve));
  await stopPiperHttpServer?.();
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
