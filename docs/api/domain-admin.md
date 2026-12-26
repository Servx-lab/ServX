# API domain: Admin (`/api/admin`)

**Router:** `apps/api/src/domains/admin/router.ts`  
**Controller / service:** `domains/admin/controller.ts`, `service.ts`  
**Models:** `Admin`, `AccessControl` (see `domains/admin/model.ts` and `models/AccessControl.js`)

| Method | Path | Role | Description |
|--------|------|------|-------------|
| GET | `/api/admin/me` | any team member | The caller's role |
| GET | `/api/admin/list` | any team member | List the team |
| GET | `/api/admin/permissions/:userId` | any team member | Load `AccessControl` permissions |
| POST | `/api/admin/invite` | owner | Invite a user by email as `owner`, `editor` or `viewer` |
| DELETE | `/api/admin/revoke/:id` | owner | Remove a team member, what was shared with them, and what they shared of their own accounts. The last owner cannot remove themself |
| POST | `/api/admin/permissions/update` | owner | Update permissions (incl. granular allow lists) |
| GET | `/api/admin/resources` | owner | Repos (GitHub), DB connections, hosting connections of the calling owner, for the permission panel |

Every route also needs `requireAuth`. An address in `ADMIN_EMAIL` without a team record counts as an owner.
