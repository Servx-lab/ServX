# Hosting integrations

**Route:** `/hosting/:providerId`  
**Feature:** `apps/web/src/features/hosting/`

Per-provider hosting UI (Vercel, Render, Railway, Fly.io, DigitalOcean, AWS, etc.) driven by **`providerId`**. Uses **`HostingSidebar`**, **`HostingIntegrationCard`**, env/status flows.

## APIs

- `GET/POST /api/connections/*` — list/save connections, hosting status, env vars for services — see [api/domain-connections.md](../../api/domain-connections.md)

## Client

- `components/RollbackDialog.tsx`, `versions.ts` — put an earlier version online ([rollback.md](../../features/rollback.md)); also used by Auto-Medic and Uptime
- `components/SettingsCompare.tsx`, `compareWords.ts` — compare the variables of two places ([settings-compare.md](../../features/settings-compare.md)); a tab of `HostingEnvDialog.tsx`
- `api.ts`, `hooks.ts`, `types.ts` — feature API layer
