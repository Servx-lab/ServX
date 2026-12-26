# Domain: Devices (Zero-Trust)

**Route:** `/api/devices`  
**Location:** `apps/api/src/domains/devices/`, `apps/api/src/core/services/deviceTrust.ts`

Every request that uses `requireAuth` must come from a device its user has approved. The browser sends a random id in the `x-device-uuid` header; event streams send it as `?device=`. Without an approved device the API answers `403 device_not_approved`. Approvals are stored in `public.user_devices`, which only the API can read or write.

## Pausing approval

Set `DEVICE_APPROVAL=off` on the API to pause the approval step. Any signed-in device then gets in without approval, except one the user has denied. Sign-in is protected by the Google, GitHub or email account alone while it is paused. Devices are still recorded with their real status, so removing the variable brings the approval step back and nothing is approved silently in the meantime.

## Endpoints

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET`  | `/listen-requests` | `requireAuth` | SSE stream of login requests from the user's new devices. |
| `GET`  | `/listen-approval/:fingerprint` | `requireSession` | SSE stream for a waiting device: its own approval, or a new main device. |
| `GET`  | `/` | `requireAuth` | Lists the user's devices. `approval_paused` on each tells the page that the approval step is off. |
| `DELETE` | `/:id` | `requireAuth`, main device | Removes a device. The main device must be replaced first. |
| `POST` | `/approve` | `requireAuth`, main device | Approves or denies a device. |
| `POST` | `/set-main` | `requireSession` | Chooses the main device (rules below). |

`requireSession` accepts a signed-in user on any device. Use it only for the routes a new device needs to get approved.

## Who may choose the main device

- The first device may set itself up.
- The main device may hand over to another approved device.
- Any other device, approved or not, may choose only itself, and needs a session opened from an emailed sign-in link in the last 15 minutes. This recovers an account whose main device is lost. It depends on the account email staying under the user's control, so keep "Secure email change" on in Supabase Auth.

If a user has approved devices but no main device, any approved device can manage the others.

A removed or denied device loses access at once on the API instance that handled the change, and within 30 seconds on other instances.
