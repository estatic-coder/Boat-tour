# Slice 3 Walkthrough — Weather AI & One-Tap Swap (Workflow 3)

- **Objective**: Open-Meteo (forecast + marine) with deterministic fixtures fallback, deterministic per-tour-type risk engine (`BOAT`, `HIKE`, `CITY_WALK`), 5-tool Gemini/OpenRouter + labelled `SIMULATION` agent, `ai_decisions` audit persistence, admin override, notifications, and explicit-choice 1-tap reschedule/refund.
- **Files Changed**: `services/weather-ai/src/risk-engine.ts`, `weather-provider.ts`, `ai-agent.ts`, `weather-ai.service.ts`, `weather-ai.controller.ts`, `apps/web-shell/src/AdminOpsViews.tsx`, `apps/mfe-tour-search/src/TourSearchApp.tsx`, `services/weather-ai/test/weather.test.ts`.
- **Commands Run**: `pnpm test` (`vitest run`).
- **Actual Results**: `services/weather-ai/test/weather.test.ts` passed **3/3** tests (hard BOAT squall auto-cancel in `SIMULATION`, moderate Munnar HIKE recommend-only + `policyAutoCancel=false` guard, admin override `APPROVE_CANCEL` / `KEEP_ACTIVE`).
- **Known Issues**: Live OpenRouter/Gemini API calls are verified only structurally in `ai-agent.ts`; live key execution awaits Docker host `.env` run.
