# Psychology Chatbot

Chatbot de paciente virtual que usa Ollama para generar respuestas localmente.
Las conversaciones y los documentos de pacientes se procesan desde el servidor
del proyecto; no se necesita una clave de Gemini.

## Requisitos

- [Ollama](https://ollama.com/download) instalado y en ejecución.
- [Bun](https://bun.sh/) instalado.

## Configuración

Descarga el modelo recomendado:

```bash
ollama pull qwen2.5:3b
```

Instala las dependencias e inicia el servidor:

```bash
bun install
bun run dev
```

Abre [http://localhost:3000](http://localhost:3000). Ollama debe estar
disponible en `http://localhost:11434`; en Windows normalmente queda en
ejecución después de iniciar la aplicación de Ollama. Si hace falta, inicia el
servicio manualmente con `ollama serve`.

## Estructura del backend

- `index.js`: carga la configuración y arranca el servidor.
- `app.js`: configura Express y conecta las rutas.
- `routes/`: endpoints de perfiles, pacientes/sesiones y chat.
- `services/`: lógica de conversación con Ollama y persistencia del progreso.
- `documents.js` y `profiles.js`: carga de documentos y configuración de perfiles.

## Configuración opcional

Puedes definir estas variables de entorno para usar otra instancia o modelo:

- `OLLAMA_URL`: URL base de Ollama. Por defecto, `http://localhost:11434`.
- `OLLAMA_MODEL`: nombre del modelo instalado en Ollama. Por defecto,
  `qwen2.5:3b`.
- `PIPER_PYTHON`: intérprete Python que tiene instalado Piper. Se detecta desde
  el entorno virtual activo, `venv`/`.venv` del proyecto o `PATH`; configúralo
  manualmente si Piper está instalado en otra ubicación.
- `PIPER_MODEL`: ruta al modelo Piper (`.onnx`). Si no se configura, se detecta
  cuando hay exactamente un modelo en `models/piper/`.
- `PIPER_MODEL_DIR`: carpeta alternativa para buscar un único modelo `.onnx`.
- `PIPER_HTTP_PORT`: puerto local de Piper. Por defecto, `5000`.
- `PIPER_URL`: URL de síntesis de Piper. Por defecto,
  `http://127.0.0.1:5000/synthesize`.
- `PIPER_TIMEOUT_MS`: tiempo máximo de síntesis en milisegundos. Por defecto,
  `30000`.
- `PIPER_STARTUP_TIMEOUT_MS`: tiempo máximo para esperar a que Piper esté listo.
  Por defecto, `60000`.
- `HOST`: interfaz de red en la que escucha el backend. Por defecto,
  `0.0.0.0` para permitir conexiones desde Unity en otro dispositivo.
- `PORT`: puerto HTTP del backend. Por defecto, `3000`.

Por defecto, coloca el modelo `.onnx` y su archivo `.onnx.json` en
`models/piper/`. Esa carpeta está excluida de Git para no subir modelos de voz.
Si Piper está instalado en un entorno virtual, actívalo en la misma terminal
antes de iniciar Bun. Para instalaciones en otras ubicaciones, puedes indicar
las rutas manualmente en PowerShell:

```powershell
$env:PIPER_PYTHON = "C:\ruta\a\venv\Scripts\python.exe"
$env:PIPER_MODEL = "C:\ruta\a\voz.onnx"
bun run dev
```

Conserva el archivo `.onnx.json` junto al modelo `.onnx`. Bun inicia el servidor
HTTP de Piper una vez al arrancar y lo reutiliza si ya está escuchando en el
puerto configurado.

## Integración con Unity

El backend expone una API HTTP/JSON. Unity debe enviar el texto del psicólogo a
`POST /chat` y mostrar el campo `reply`, que contiene la respuesta del paciente:

```json
{
  "userId": "usuario-1",
  "patientId": "shared_conversation_Valentina",
  "message": "¿Qué te trae hoy a consulta?",
  "includeAudio": true
}
```

Respuesta:

```json
{
  "reply": "Últimamente me he sentido preocupada...",
  "profile": {
    "key": "shared_conversation_Valentina",
    "name": "Valentina Gómez"
  },
  "audio": {
    "mimeType": "audio/wav",
    "data": "<audio WAV codificado en base64>"
  },
  "session": 1
}
```

`patientId` se obtiene de `GET /patients`. Mantén un `userId` estable para
conservar el historial y el progreso de sesión; `message` es el texto del
psicólogo.

Unity también solicita que la respuesta del paciente se convierta a WAV. El
backend necesita Piper y un modelo de voz local en español configurados mediante
`PIPER_PYTHON` y `PIPER_MODEL`; la respuesta JSON contiene `audio.mimeType`
y `audio.data` (base64). Si Piper no está instalado o falla, Unity recibe y
muestra el texto igualmente, y notifica el error de audio en `On Error`. La
interfaz web solo solicita texto.

También puedes pedir el audio como un WAV binario independiente: envía el campo
`reply` de `/chat` a `POST /tts` como JSON (`{"text":"..."}`). El endpoint
responde con `Content-Type: audio/wav`, que Unity puede cargar como
`AudioType.WAV`. Usa la URL del backend (por ejemplo,
`http://<IP-LAN-del-equipo-backend>:3000/tts`), no una URL localhost del
dispositivo Unity. Este endpoint usa el servidor HTTP de Piper y está disponible
mientras Bun está ejecutándose; Bun inicia Piper una vez al arrancar y mantiene
el modelo cargado para las síntesis.

El cliente `Conexión_Bun` de `Assets/Code` ya consulta `GET /patients` al
iniciarse y envía los mensajes a `POST /chat`. Añade ese componente a un objeto
activo de la escena, configura `Base Url` y `Patient Id` en el Inspector, y
conecta sus eventos `On Reply` y `On Error` a los elementos visuales de Unity.
Llama `SendMessageToPatient(string)` con el texto del psicólogo; si usas
`Conexión_Ullama`, asígnale la misma instancia de `Conexión_Bun`. El cliente
genera y guarda un `userId` por instalación para que el backend conserve el
historial y el progreso de sesión. El frontend Unity no debe llamar a Ollama
directamente: el backend administra el modelo, el contexto y la conversación.

Configura `Base Url` según dónde corre Unity:

| Dónde corre Unity | URL base si el backend está en el equipo indicado |
| --- | --- |
| Editor o build de escritorio, en el mismo equipo que el backend | `http://localhost:3000` |
| Emulador Android estándar, backend en el equipo anfitrión | `http://10.0.2.2:3000` |
| Dispositivo físico u otro equipo de la red local | `http://<IP-LAN-del-equipo-backend>:3000` |
| Unity WebGL servido desde este backend | La misma dirección desde la que se abrió la página |

`localhost` siempre significa «este mismo dispositivo» desde la perspectiva de
Unity; en un teléfono no apunta al PC. La IP de la tabla debe ser la del equipo
que ejecuta el backend, y este debe estar accesible por la red y permitido en
el firewall. El backend escucha en todas las interfaces por defecto; se puede
restringir con `HOST` si solo se necesita acceso local. La interfaz web usa
rutas relativas y, por tanto, se conecta automáticamente al servidor que la
sirvió. El backend actualmente permite solicitudes CORS desde cualquier origen;
antes de desplegarlo, limita esa configuración a los orígenes WebGL confiables.

## Dictado por voz

En el chat, pulsa el botón del micrófono y habla en español. El mensaje se envía
automáticamente después de tres segundos de silencio; también puedes pulsar el
micrófono para detener el dictado sin enviarlo automáticamente. El dictado usa
la API de reconocimiento de voz del navegador y está disponible en navegadores
compatibles, como Chrome y Edge. Según el navegador, el reconocimiento puede
requerir conexión a Internet y el audio puede ser procesado por un servicio del
navegador; no se garantiza que el dictado sea local.
