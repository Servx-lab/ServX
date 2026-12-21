# Profile settings

**Route:** `/settings/profile`  
**File:** `apps/web/src/pages/ProfileSettings.tsx`

User profile: username, name, surname, email change.

## APIs

- `GET /api/profile` — load profile
- `PUT /api/profile` — update fields
- Email change: Supabase `auth.updateUser({ email })`, which sends its own confirmation links

See [api/domain-profile.md](../../api/domain-profile.md).
