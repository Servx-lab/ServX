# Hosting integrations

**Route:** `/hosting/:providerId`  
**Feature:** `apps/web/src/features/hosting/`

Per-provider hosting UI (Vercel, Render, Railway, Fly.io, DigitalOcean, AWS, etc.) driven by **`providerId`**. Uses **`HostingSidebar`**, **`HostingIntegrationCard`**, env/status flows.

## APIs

- `GET/POST /api/connections/*` — list/save connections, hosting status, env vars for services — see [api/domain-connections.md](../../api/domain-connections.md)

## Client

- `components/RollbackDialog.tsx`, `versions.ts` — put an earlier version online ([rollback.md](../../features/rollback.md)); also used by Auto-Medic and Uptime
- `api.ts`, `hooks.ts`, `types.ts` — feature API layer
