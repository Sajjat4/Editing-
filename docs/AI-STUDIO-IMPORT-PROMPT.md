# Google AI Studio Build mode — first import prompt

Paste this after importing the GitHub repository:

```text
You are continuing the existing FrameForge AI Motion Studio repository.
First inspect package.json, README.md, docs/SETUP-AND-ARCHITECTURE.md, and the complete src tree.
Keep the existing Vite + React + TypeScript architecture. Do not rebuild the project from scratch, remove features, replace the working editor with a demo, or add fake/mock controls.
Install dependencies and run npm run typecheck and npm run build. Fix only reproducible errors using small, reviewable changes. Keep the app mobile-first and verify both narrow Android viewport and desktop layout.
Preserve the BYOK API profiles and failover logic. Do not put secret keys into source files, generated JSON, git history, or public environment variables. Explain when a backend proxy is required for CORS/security.
For all new features, wire each visible control to real project state or a real browser API; otherwise label it as an integration seam and explain the missing upstream service/runtime.
Do not claim remote video URLs were analyzed unless a compliant media-analysis backend actually fetched and processed them.
At the end, report build/test output and list the integrations that remain optional or backend-dependent.
```
