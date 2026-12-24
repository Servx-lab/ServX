# Dashboard layout and sidebar

## `DashboardLayout`

**File:** `apps/web/src/components/DashboardLayout.tsx`

The **shell** for signed-in pages: the dock on the left (a bar at the bottom on phones) and the page beside it. Uses React Router **`Outlet`**, so moving between pages does not reload the shell.

## `Dock` and `PhoneDock`

**File:** `apps/web/src/components/Sidebar.tsx`

- An always dark rail. It opens on hover or keyboard focus and can be pinned open.
- Navigation links (dashboard, databases, GitHub, hosting providers, operations, admin, etc.).
- User menu with profile photo via **`ProfilePhoto`** (see [shared-components.md](./shared-components.md)), profile and connections shortcuts, logout.
- Uses **`NavLink`** for active route styling.

## `SecurityInfo`

**File:** `apps/web/src/components/SecurityInfo.tsx`

Small **security / device ID** widget in the sidebar. See [components/security-info.md](./components/security-info.md).

## Related

- [routing.md](./routing.md) — which routes use this layout
- [auth/require-auth.md](./auth/require-auth.md) — gating dashboard access
