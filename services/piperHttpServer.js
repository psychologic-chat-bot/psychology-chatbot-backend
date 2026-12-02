import { access, readdir } from "fs/promises";
import path from "path";
import { fileURLToPath } from "url";
import { spawn } from "child_process";

const host = "127.0.0.1";
const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

export async function startPiperHttpServer() {
  const port = Number(process.env.PIPER_HTTP_PORT) || 5000;
  const piperInfoUrl = `http://${host}:${port}/info`;

  if (await isPiperReady(piperInfoUrl)) {
    console.log(`Using existing Piper HTTP server at ${piperInfoUrl}`);
    return null;
  }

  const python = await findPiperPython();
  const model = await findPiperModel();
  if (!model) {
    console.warn(
      "Piper auto-start skipped. Put one .onnx voice model in models/piper or configure PIPER_MODEL."
    );
    return null;
  }

  const child = spawn(
    python,
    [
      "-m",
      "piper.http_server",
      "--model",
      model,
      "--host",
      host,
      "--port",
      String(port),
    ],
    { stdio: ["ignore", "ignore", "pipe"] }
  );

  let stderr = "";
  let spawnError;
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    stderr = `${stderr}${chunk}`.slice(-8000);
  });
  child.on("error", (error) => {
    spawnError = error;
  });

  const closed = new Promise((resolve) => {
    child.once("close", (code, signal) => resolve({ code, signal }));
  });

  try {
    await waitForPiper(
      child,
      closed,
      () => spawnError,
      () => stderr,
      piperInfoUrl
    );
  } catch (error) {
    child.kill();
    await closed;
    throw error;
  }

  console.log(`Piper HTTP server ready at ${piperInfoUrl}`);

  return async function stopPiperHttpServer() {
    if (child.exitCode !== null || child.signalCode !== null) {
      return;
    }

    child.kill();
    await closed;
  };
}

async function findPiperPython() {
  if (process.env.PIPER_PYTHON) {
    return process.env.PIPER_PYTHON;
  }

  const virtualEnv = process.env.VIRTUAL_ENV;
  const pythonDirectory =
    process.platform === "win32" ? "Scripts" : "bin";
  const pythonExecutable =
    process.platform === "win32" ? "python.exe" : "python";
  const virtualEnvironments = [
    virtualEnv,
    path.join(projectRoot, ".venv"),
    path.join(projectRoot, "venv"),
  ].filter(Boolean);

  for (const environment of virtualEnvironments) {
    const candidate = path.join(
      environment,
      pythonDirectory,
      pythonExecutable
    );
    try {
      await access(candidate);
      return candidate;
    } catch (error) {
      if (error.code !== "ENOENT") {
        throw error;
      }
    }
  }

  return process.platform === "win32" ? "python" : "python3";
}

async function findPiperModel() {
  let model = process.env.PIPER_MODEL;

  if (!model) {
    const configuredDirectory =
      process.env.PIPER_MODEL_DIR || path.join(projectRoot, "models", "piper");
    const modelDirectory = path.isAbsolute(configuredDirectory)
      ? configuredDirectory
      : path.resolve(projectRoot, configuredDirectory);
    let entries;

    try {
      entries = await readdir(modelDirectory, { withFileTypes: true });
    } catch (error) {
      if (error.code === "ENOENT") {
        return null;
      }
      throw error;
    }

    const models = entries
      .filter((entry) => entry.isFile() && entry.name.endsWith(".onnx"))
      .map((entry) => path.join(modelDirectory, entry.name));

    if (models.length > 1) {
      throw new Error(
        `More than one Piper model found in '${modelDirectory}'. Configure PIPER_MODEL to select one.`
      );
    }

    model = models[0];
  }

  if (!model) {
    return null;
  }

  const modelPath = path.isAbsolute(model)
    ? model
    : path.resolve(projectRoot, model);
  for (const requiredFile of [modelPath, `${modelPath}.json`]) {
    try {
      await access(requiredFile);
    } catch (error) {
      if (error.code === "ENOENT") {
        throw new Error(`Piper model file not found: ${requiredFile}`);
      }
      throw error;
    }
  }

  return modelPath;
}

async function isPiperReady(piperInfoUrl) {
  try {
    const response = await fetch(piperInfoUrl, {
      signal: AbortSignal.timeout(1000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

async function waitForPiper(
  child,
  closed,
  getSpawnError,
  getStderr,
  piperInfoUrl
) {
  const deadline =
    Date.now() + (Number(process.env.PIPER_STARTUP_TIMEOUT_MS) || 60000);

  while (Date.now() < deadline) {
    if (getSpawnError()) {
      throw getSpawnError();
    }

    if (child.exitCode !== null || child.signalCode !== null) {
      const result = await closed;
      throw new Error(
        `Piper HTTP server exited (${result.code ?? result.signal}): ${
          getStderr().trim() || "no details"
        }`
      );
    }

    try {
      const response = await fetch(piperInfoUrl, {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) {
        return;
      }
    } catch {
      // The service may not be listening until its voice model finishes loading.
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error(
    `Piper HTTP server did not become ready within the startup timeout. ${
      getStderr().trim()
    }`
  );
}
