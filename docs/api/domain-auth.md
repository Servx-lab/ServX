# API Domain: Auth (`/api/auth`)

**Router:** `apps/api/src/domains/auth/router.ts`  
**Controller:** `domains/auth/controller.ts`

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/auth/sync` | `requireSession` | Registers the calling device, then syncs the identity to `user_profiles` and stores GitHub tokens encrypted in `github_vault`. |
| POST | `/api/auth/github/disconnect` | `requireAuth` | Revokes GitHub access and purges tokens from the `github_vault`. |

`/sync` answers `202` with `device_setup_required` (no approved device yet) or `device_pending_approval`, and `403` with `device_denied`. Nothing is synced until the device is approved — see [domain-devices.md](./domain-devices.md).

GitHub sign-in runs through Supabase Auth, not this API.

## Services

**`domains/auth/service.ts`** — Houses telemetry and alert pipelines, specifically for logging new user registrations to external sheets and triggering administrative notifications.
