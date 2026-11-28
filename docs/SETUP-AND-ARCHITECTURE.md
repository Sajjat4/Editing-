# FrameForge — Setup & Architecture Guide

## 1. Local setup

**Requirements:** Node.js 20.19+ (or 22.12+), npm, and a modern browser with Canvas 2D, Web Audio, MediaRecorder and `canvas.captureStream()` support.

```bash
npm install
npm run dev
```

For a production bundle:

```bash
npm run typecheck
npm run build
npm run preview
```

The project is a Vite + React + TypeScript app. The main editor works without provider credentials; the AI Director uses the local storyboard builder when no model is configured.

## 2. Import through Google AI Studio Build mode

1. Create a GitHub repository (empty repository is easiest).
2. Extract the ZIP and upload the **contents** of `capcut-ai-studio/` to the repository root. Do not upload `node_modules/`, `dist/`, or API keys.
3. In Google AI Studio, open Build mode, choose **Add files (+) → Import from GitHub**, and select the repository.
4. Let the environment install npm dependencies. Open Preview and check the browser console for any package or browser permission errors.
5. Use the Code panel to edit the project. Preserve the Vite entry point (`index.html` → `src/main.tsx`) and run `npm run build` after changes.

Suggested first prompt inside the builder:

> Inspect this imported FrameForge repository before changing anything. Keep the current Vite + React + TypeScript architecture and all working editor features. Do not replace the app with a mock/demo or rewrite files wholesale. Install dependencies, run the build, fix concrete errors incrementally, and report exactly which integrations require external services or server-side configuration.

## 3. Application map

```text
src/
  App.tsx                    editor state, AI Director, API hub, project actions
  types.ts                   project/clip/track/transition contracts
  data/sampleProject.ts      editable starter project
  components/
    CanvasPreview.tsx        live Canvas 2D renderer, pointer/touch transforms
    Timeline.tsx             track rows, playhead, trim handles, transition nodes
  engines/
    apiManager.ts            provider profiles, /models, model ping, completion
    autoSwitchEngine.ts      DeepSeek Flash preference and route failover
    motionRegistry.ts        local motion presets and Opus loader seam
    renderEngine.ts          frame drawing, keyframes, clip speed mapping
    transitionRenderer.ts    Canvas 2D transition fallback renderer
    speedRampEngine.ts       velocity preset interpolation
    vfxPipeline.ts           canvas-native VFX and color treatments
    audioSfxEngine.ts        WebAudio SFX and export audio track
    videoExporter.ts         MediaRecorder capture and FFmpeg MP4 fallback
    *Adapter.ts              optional upstream library adapters / handoffs
```

`App.tsx` is the composition layer. Keep reusable rendering and provider logic inside `src/engines/`. A project file stores clip/timeline metadata; source media blobs are intentionally not embedded in JSON and must be re-imported after a reload.

## 4. AI provider hub and routing

Built-in profiles are configured in `src/engines/apiManager.ts`:

| Provider | Default base URL | Mode |
|---|---|---|
| OpenRouter | `https://openrouter.ai/api/v1` | OpenAI-compatible |
| Groq | `https://api.groq.com/openai/v1` | OpenAI-compatible |
| Gemini | `https://generativelanguage.googleapis.com/v1beta/openai` | OpenAI-compatible; native Gemini mode can be selected |
| Apiqik | `https://api.apiqik.com/v1` | OpenAI-compatible |
| TokenHarbor | `https://tokenharbor.ai/v1` | OpenAI-compatible |
| Custom | user supplied | OpenAI-compatible |

The browser calls `GET {baseUrl}/models`, then sends a five-token ping when a model is selected. Gemini native mode uses the Gemini `models/{model}:generateContent` endpoint. The route engine prefers a discovered model ID matching DeepSeek V4.1 Flash; if unavailable, it tries the closest discovered DeepSeek Flash model, then active/healthy/priority profiles. A failed request can move to another saved route for rate limits, quota/auth/config errors, timeouts, network/CORS errors and provider 5xx responses.

**Provider reality check:** the app cannot make a model exist in a provider's catalogue. A model is considered only when the provider returns it or the user enters its exact ID. Provider-side CORS rules may block browser calls even with a valid key. In production, proxy model requests through an authenticated backend and keep provider keys in server secrets. Browser `localStorage` is convenience storage, not a secure credential vault.

## 5. Motion and media repository integration map

The repository keeps optional adapters separate from the lightweight browser preview. That avoids forcing every rendering engine into the first mobile bundle.

| Upstream repository | Current integration point | What is active here / what remains |
|---|---|---|
| `opus-motion-library` | `motionRegistry.ts` | Local editable motion presets work now. The upstream web package loader is a seam; build/publish the upstream `dist/web.js` entry and make it resolvable before its runtime loads. |
| `fabric.js` | `fabricAdapter.ts` | Lazy adapter creates a Fabric canvas for object editing. It is not the main timeline renderer. |
| `remotion` | `remotionAdapter.ts` | Remotion composition spec + lazy Player import. Full frame-accurate Remotion rendering/export should be wired into a dedicated build/server render route. |
| `motion-canvas` | `motionCanvasAdapter.ts` | AI brief → serializable scene handoff. Motion Canvas's own authoring/build pipeline remains separate. |
| `lottie-web` | `lottieAdapter.ts` | Loads supplied Lottie JSON in an SVG overlay container. |
| `theatre` | `theatreAdapter.ts` | Creates a Theatre project/sheet/object for keyframe choreography. The built-in inspector currently writes the app's own keyframe records. |
| `anime` | `animeAdapter.ts` | Anime.js helper for staggered DOM/SVG text reveal. |
| `gl-transitions` | `transitionRenderer.ts` | Working Canvas 2D transition fallback presets are used in preview/export. Upstream GLSL shaders are not yet individually compiled into WebGL passes. |
| `ffmpeg.wasm` | `videoExporter.ts` | Lazy WASM transcode fallback from WebM to MP4. Browser memory and cross-origin loading affect availability. |
| `mediabunny` | `mediabunnyAdapter.ts` | Lazy package capability seam for a future WebCodecs demux/mux path. The present export uses MediaRecorder. |
| `seriously.js` | `seriouslyAdapter.ts` | Optional loader seam for graph-style VFX. The live VFX currently uses the app's Canvas 2D pipeline; Seriously graph nodes are not a bundled active UI. |

This is an extensible integration architecture, not a claim that all eleven upstream repositories have been vendored or that every upstream editor/runtime is already active in the UI. Each upstream repository keeps its own license and dependency constraints; review them before distributing a commercial build.

## 6. Editing, transitions, speed and preview

- The project is represented by `VideoProject` and `Clip` contracts in `src/types.ts`.
- Timeline tracks are `video`, `overlay`, `text`, `vfx` and `audio`.
- Clip trims/splits/duplicates and inspector edits mutate this project state; the same state is consumed by the canvas preview and export renderer.
- Transition nodes reference the two neighboring scene IDs. Current fallback transitions use Canvas 2D masks/alpha/transform effects and can be changed in the transition panel.
- Speed presets are interpolated by `speedRampEngine.ts`. For video clips, the resulting speed maps timeline-local time to a source frame. Pitch-preserved audio time-stretch and true reverse decoding are not implemented in the browser preview yet; reverse is stored as a clip flag and video source seeking uses reverse mapping.
- Keyframes use clip-local seconds and currently interpolate position, scale, rotation, opacity and effect intensity.
- A generated or updated storyboard is selected, its playhead is reset to zero and playback starts automatically.

## 7. Audio, render and export

- SFX buttons synthesize original tones/noise-style effects with Web Audio; no third-party copyrighted audio is bundled.
- Uploaded audio files can play while the preview timeline runs and can be decoded/mixed into the export audio track when the browser allows it.
- Export captures the canvas stream with `MediaRecorder`; WebM is the most broadly supported output.
- MP4 first checks native MediaRecorder MP4 support. If unavailable, FFmpeg.wasm attempts WebM → H.264 MP4 conversion. The WASM core is fetched at runtime and can be blocked by network/CSP/CORS or memory limits.
- Mobile browsers may throttle background tabs, limit 1080p/60fps encoder resources, or reclaim memory. Start with 720p/30fps for longer projects.

## 8. Reference video and automated AI features

Reference URLs and user notes are saved to the project and sent as text context to the selected AI model. This browser app does not download YouTube videos, bypass DRM/login restrictions, or claim to have watched remote URLs. To edit reference footage, upload a local file you have rights to use. Automated speech transcription, beat detection, word-level captions and visual similarity analysis need a separate authorized media-analysis service; the current caption/text layers are editable timeline layers rather than a bundled transcription engine.

## 9. Before public deployment

- Move all provider calls behind an authenticated server API. Do not use public client-side keys for production.
- Add authentication, rate limits, request-size limits, upload validation and project/media storage quotas.
- Decide whether to host the FFmpeg WASM core locally; verify CSP and cross-origin isolation needs for the selected FFmpeg build.
- Confirm browser compatibility on target Android/iOS devices and test long exports on physical hardware.
- Review each dependency's current license, especially Remotion's licensing model and FFmpeg's selected build configuration.
- Add automated tests for project migration, provider response parsing, timeline operations, transition frames and exported media playback.
