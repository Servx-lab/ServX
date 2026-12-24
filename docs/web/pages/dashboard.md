# Dashboard (home)

**Route:** `/dashboard`  
**File:** `apps/web/src/pages/Index.tsx`

The first page after signing in. From top to bottom:

- One sentence on how things are, beside `SystemRack`: the landing page's 3D rack holding the user's first five systems, failing ones first.
- `ExposurePanel` (`features/exposure/ExposurePanel.tsx`): open findings by severity and by area.
- Recent incidents from the connected hosting accounts.
- All systems, hosting and databases together.

## APIs

Depends on features embedded in the page; often uses **`apiClient`** and React Query for dashboard-specific endpoints if any.
