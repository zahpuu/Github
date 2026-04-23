# LMSDN Fitness Tracker — PRD

## Product
Mobile-first React Native (Expo Router) fitness & gym calorie tracking app with Stripe-gated premium tier.

## Stack
- **Frontend:** Expo Router, React Native, AsyncStorage, axios, @expo/vector-icons
- **Backend:** FastAPI + Motor (MongoDB), JWT Bearer auth (bcrypt)
- **Integrations:** Stripe (£10 GBP lifetime one-time) via emergentintegrations; Gemini 2.5-flash via Emergent LLM key

## Users
- `admin@lmsdn.app` / `Admin@12345` — seeded, `is_premium=true`
- `user@lmsdn.app` / `User@12345` — free tier; upgrades via Stripe

## Screens (expo-router)
`/(auth)/login`, `/(auth)/register`, `/(tabs)/index` (Home), `/(tabs)/workouts`, `/(tabs)/food`, `/(tabs)/progress`, `/(tabs)/profile`, `/premium`, `/payment-success`, `/workout-new`, `/food-new`, `/plans`

## Free vs Premium
| Feature | Free | Elite |
|---|---|---|
| Log workouts | ✅ | ✅ unlimited history |
| Manual food log + daily macros | ✅ | ✅ |
| Body weight tracker + chart | ✅ | ✅ |
| AI food nutrition search (Gemini) | ❌ | ✅ |
| Macro breakdown chart | ❌ | ✅ |
| Water intake tracker | ❌ | ✅ |
| Pre-built workout plans (5) | ❌ | ✅ |
| Workout history cap | 10 | ∞ |

## Theme
Dark (`#09090B`), neon lime `#CCFF00`, magenta `#FF0055`, Archivo Black / Manrope, tactical-minimal 1px borders, uppercase headings.

## Key API (/api)
Auth: `POST /auth/register|login`, `GET /auth/me` (Bearer JWT).
Domain: `POST/GET/DELETE /workouts`, `/food`, `POST/GET /weight`; premium-only `POST /food/ai-search`, `POST/GET /water`, `GET /plans`.
Payments: `POST /payments/checkout` {origin_url}, `GET /payments/status/{session_id}`, `POST /webhook/stripe`.

## Smart business enhancement
Aggressive premium prompts on every gated surface (AI banner on food, lock cards on progress macros/water, history-cap nudge on workouts, full-bleed paywall modal) — converts engagement moments into a single low-friction £10 lifetime purchase.
