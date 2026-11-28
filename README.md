# FrameForge — AI Motion & Video Studio

Mobile-first React + TypeScript studio scaffold for AI-directed motion graphics, reference-driven project planning, multi-track editing and browser-side export.

## Run locally

- Node.js 20.19+ (or 22.12+)
- `npm install`
- `npm run dev`
- `npm run build`

Full setup, engine boundaries and provider architecture: [`docs/SETUP-AND-ARCHITECTURE.md`](docs/SETUP-AND-ARCHITECTURE.md). A ready-to-paste first-import prompt is in [`docs/AI-STUDIO-IMPORT-PROMPT.md`](docs/AI-STUDIO-IMPORT-PROMPT.md).

## Google AI Studio Build mode

1. Push this repository to GitHub.
2. In Google AI Studio, open **Build mode**.
3. Select **Add files (+) → Import from GitHub** and choose this repository.
4. Let the builder install dependencies, then open the Code/Preview panes.

The app is a Vite React project; it does not require a server to preview the editor UI. Browser-side model calls need a provider that allows browser CORS, or a server-side proxy. For production, put all provider credentials in server-side secrets and proxy model requests through a server route. Never ship a privileged API key in a public repository.

## What is implemented

- Responsive dark studio with a mobile bottom tool dock and desktop three-pane workspace.
- Canvas-based live preview with animated text/image/video layers, playhead, playback, aspect ratio, fullscreen and generated SFX.
- Multi-track timeline state with select, add, split, duplicate, delete, trim, speed, reverse/freeze flags, transition nodes, and keyframe records.
- Local project state and JSON project export/import. Media file bytes/object URLs are session-only; re-import source media after reloading a project.
- BYOK profiles for OpenRouter, Groq, Gemini OpenAI-compatible endpoint, Apiqik, TokenHarbor and custom OpenAI-compatible endpoints.
- Model discovery, immediate model ping on selection, health/latency status, DeepSeek Flash preference matching and automatic provider/model retry on quota/rate-limit/timeout/network/server errors.
- MediaRecorder WebM export from the canvas. MP4 export first uses native MediaRecorder MP4 support and can fall back to FFmpeg.wasm when the browser permits loading the WASM core.
- SFX synthesis with Web Audio; no copyrighted music or sound assets are bundled.

## Important runtime boundaries

- **API keys:** this requested BYOK implementation persists keys in browser `localStorage`. This is convenient but not secure against XSS, malicious extensions, or anyone with access to the browser profile. For a deployed/public app, replace this with a server-side secret store and authenticated proxy. Project JSON never includes provider keys.
- **CORS / provider compatibility:** `/models` and `/chat/completions` calls are attempted directly from the browser. A provider may reject browser-origin requests even when its key is valid. Use a same-origin backend proxy when CORS blocks it. Some OpenAI-compatible providers use different request fields, model naming, quota messages or streaming behavior; the adapter reports those errors and failover tries the next saved route.
- **DeepSeek V4.1 Flash:** the router prefers model IDs containing `deepseek-v4.1-flash`; if none is available, it tries the closest DeepSeek Flash model discovered in the connected profiles, then the selected/priority routes. Model availability is provider-dependent and is never fabricated.
- **Mobile export:** long/high-resolution exports may hit mobile memory, thermal, browser-tab, or encoder limits. 720p/30fps is the safer starting point. MediaRecorder generally yields WebM; MP4 depends on native codec support or a successful FFmpeg.wasm transcode.
- **Reference URLs:** this app stores reference URLs and user notes. It does not scrape YouTube or bypass platform restrictions. Upload a clip you have rights to use, or connect a compliant server-side metadata/transcription/vision service to analyze remote references.
- **Editing depth:** effects in this browser scaffold are canvas-native and work immediately. The architecture exposes adapters for advanced engines; a browser canvas preview is not a full native NLE and cannot promise every CapCut desktop effect, codec, or speed-ramp audio behavior.

## 11 open-source integrations

1. **opus-motion-library** — primary motion catalogue. The project exposes `motionRegistry` and a Motion Library panel. Upstream installation/integration guide: <https://github.com/GovinduSasanka/opus-motion-library>. Its published source advertises React/web and Remotion integration; add its built web entry after building the upstream package (`npm run build:lib`) or copy selected motion modules as documented upstream. This keeps upstream's MIT-licensed library independently updateable instead of vendoring hundreds of files blindly.
2. **Fabric.js** — `fabricAdapter.ts` exposes a lazy Fabric canvas workspace factory. It is an extension point and is not mounted into the default editor UI yet.
3. **Remotion** — `remotionAdapter.ts` documents the frame-composition seam; use Remotion Player/Renderer for deterministic compositions and server rendering. Current live preview uses a canvas renderer.
4. **Motion Canvas** — `motionCanvasAdapter.ts` documents project/scene hand-off. Motion Canvas projects are authored and rendered with its own editor/build pipeline; they are not silently treated as a React component.
5. **Lottie Web** — `lottieAdapter.ts` exposes a lazy Lottie JSON mount function for a future overlay browser.
6. **Theatre.js** — `theatreAdapter.ts` exposes a Theatre project/sheet/object factory; the current inspector writes native FrameForge keyframes.
7. **Anime.js** — `animeAdapter.ts` provides a lazy staggered DOM/SVG animation helper.
8. **GL Transitions** — `transitionRenderer.ts` implements working Canvas 2D transition fallbacks (wipe, dissolve, zoom, spin, glitch). The upstream GLSL collection is the shader source for a WebGL upgrade: <https://github.com/gl-transitions/gl-transitions>.
9. **FFmpeg.wasm** — `videoExporter.ts` lazy-loads FFmpeg to transcode a browser recording to MP4 where WASM/CORS/memory permit.
10. **Mediabunny** — `mediabunnyAdapter.ts` provides a lazy-loaded media demux/mux capability seam; the current exporter still uses MediaRecorder.
11. **Seriously.js** — `seriouslyAdapter.ts` is an optional loader seam; Seriously.js itself is not bundled in this ZIP. The live preview uses the Canvas 2D VFX pipeline.

The advanced adapters are separate from the live editor pipeline. Fabric, Lottie, Theatre, Anime, Remotion Player and Mediabunny have package-level adapter code, but their complete editing panels/render workflows are not yet mounted into the default UI. Motion Canvas and the upstream Opus/Seriously.js runtimes need their own build/package handoff. GL Transitions currently uses Canvas 2D fallback effects rather than importing every upstream GLSL shader. See the architecture guide for exact implementation boundaries.

## API routing design

`apiManager.ts` handles profiles, `/models`, pings and chat completions. `autoSwitchEngine.ts` tries a discovered DeepSeek V4.1 Flash route first, then the closest DeepSeek Flash route, then the active profile and remaining healthy/priority routes. A route failure caused by 429/quota, timeout, network/CORS or 5xx moves to the next candidate and produces a toast. Authentication/configuration errors are surfaced clearly and can be bypassed in favor of another saved route. The exact deepseek model ID must be returned by a provider's own `/models` endpoint or entered manually.

## Export and media support

Canvas preview is rendered from the project state at the current playhead. Recording captures the same canvas stream at the selected resolution/fps; WebAudio-generated SFX can be mixed into the recording stream. `MediaRecorder` codec support varies by browser. When MP4 is requested and unsupported natively, FFmpeg.wasm attempts a WebM-to-MP4 conversion. This is a best-effort browser-side path and can be memory-intensive on phones.

## License

This app scaffold is MIT-licensed. Third-party packages retain their respective licenses; review each license and commercial-use requirements before shipping. In particular, review the Remotion license for the deployment/company size and usage you intend.
