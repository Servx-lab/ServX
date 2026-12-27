# ServX documentation

This folder contains structured documentation for the ServX monorepo: the **web** dashboard (`apps/web`), the **API** (`apps/api`), **shared packages** (`packages/*`), and the optional **worker** (`apps/worker`).

## Quick map

| Area | Path | Description |
|------|------|-------------|
| Architecture | [architecture/overview.md](./architecture/overview.md), [repository-structure.md](./architecture/repository-structure.md), [security-architecture.md](./architecture/security-architecture.md) | System shape, repo layout, and security blueprint |
| Web app | [web/README.md](./web/README.md) | React SPA, routes, features |
| REST API | [api/README.md](./api/README.md) | Express routes by domain |
| Packages | [packages/types.md](./packages/types.md) | Shared types, errors, crypto |
| Worker | [worker/overview.md](./worker/overview.md) | Background jobs |
| Making every feature real | [production-readiness/README.md](./production-readiness/README.md) | Research, plan, implementation and test report of the current work |
| Concepts | [concepts/team-access-and-granular-permissions.md](./concepts/team-access-and-granular-permissions.md) | Team & access model |
| Alerts in Slack, Discord and Telegram | [features/alerts.md](./features/alerts.md) | What is told, when, and what happens when it does not arrive |
| Rollback | [features/rollback.md](./features/rollback.md) | How to put an earlier version online, what each provider allows, and the limits |
| Settings compare | [features/settings-compare.md](./features/settings-compare.md) | Which environment variables are missing or different between two places, without showing a value |
| Uptime | [features/uptime.md](./features/uptime.md) | When an address counts as down, how fast that is told, and the limits |
| Packages | [features/packages.md](./features/packages.md) | Which files are read, what goes to OSV, what is told, and the limits |
| Database check-up | [features/database-checkup.md](./features/database-checkup.md) | Slow queries, needless and missing indexes, open tables: what is looked for, how to read it, and the limits |
| Backups | [features/backups.md](./features/backups.md) | Databases copied on schedule into the user's own storage, what "tested" means, and the limits |
| What could come next | [roadmap.md](./roadmap.md) | Research and plan for 13 new features |
| Whose data is whose | [concepts/data-ownership.md](./concepts/data-ownership.md) | Every place that stores something, and what ties it to one user |

## Web documentation index

- [Routing](./web/routing.md) — all routes and layouts
- [Layout shell](./web/layout-shell.md) — `DashboardLayout`, sidebar
- [Shared UI](./web/shared-components.md) — `apiClient`, `ProfilePhoto`, etc.
- [SecurityInfo](./web/components/security-info.md) — sidebar device/security widget
- [Supabase client](./web/lib/supabase-client.md) — web SDK init
- **Auth:** [overview](./web/auth/README.md), [AuthContext](./web/auth/auth-context.md), [RequireAuth](./web/auth/require-auth.md), [Landing](./web/auth/landing.md), [Auth page](./web/auth/auth-page.md), [Bridge](./web/auth/bridge.md), [Onboarding](./web/auth/onboarding.md)
- **Landing page:** [index](./web/landing/README.md), [changes](./web/landing/changes.md), [research](./web/landing/research.md), [sources](./web/landing/sources-and-inspiration.md), [design decisions](./web/landing/design-decisions.md), [page](./web/landing/page.md), [console demos](./web/landing/console-demos.md), [3D engine](./web/landing/3d-engine.md), [3D models](./web/landing/3d-models.md), [tech stack](./web/landing/tech-stack.md), [performance](./web/landing/performance.md), [accessibility and testing](./web/landing/accessibility-and-testing.md)
- **Pages:** [Dashboard](./web/pages/dashboard.md), [Databases](./web/pages/databases.md), [GitHub](./web/pages/github.md), [Hosting](./web/pages/hosting.md), [Auto Medic](./web/pages/auto-medic.md), [Operations](./web/pages/operations.md), [Administration](./web/pages/administration-team-access.md), [Attack paths](./web/pages/attack-paths.md), [Exposure analysis](./web/pages/exposure-analysis.md), [Coming soon](./web/pages/coming-soon.md), [Emails](./web/pages/emails.md), [Profile settings](./web/pages/profile-settings.md), [Privacy](./web/pages/legal-privacy.md), [Terms](./web/pages/legal-terms.md), [Not found](./web/pages/not-found.md)
- **Exposure logic docs:** [index](./web/features/security-command/README.md), [data flow](./web/features/security-command/repository-selector-and-data-flow.md), [top cards](./web/features/security-command/top-row-info-cards.md), [network graph](./web/features/security-command/repo-access-network-graph.md), [summary panel](./web/features/security-command/repo-security-profile-panel.md), [insights](./web/features/security-command/bottom-insights-section.md)
- **Admin & Access logic:** [Access Management](./features/access-management/logic.md), [User Search Optimization](./features/access-management/user-search-optimization.md), [Granular Resource Control](./features/access-management/granular-resource-control.md), [Supabase Permission Architecture](./features/access-management/supabase-permission-architecture.md), [UI Implementation Guide](./features/access-management/ui-implementation-guide.md), [Zero-Trust Device Approval](./features/zero-trust-device-approval.md)

## API documentation index

- [Middleware and errors](./api/middleware-and-errors.md)
- [Auth & sync](./api/domain-auth.md)
- [GitHub](./api/domain-github.md)
- [Databases / DB explorer](./api/domain-databases.md)
- [Connections & hosting integrations](./api/domain-connections.md)
- [Hosting](./api/domain-hosting.md)
- [Gmail](./api/domain-gmail.md)
- [Operations & tasks](./api/domain-operations.md)
- [Admin](./api/domain-admin.md)
- [Users search](./api/domain-users.md)
- [Profile](./api/domain-profile.md)

## Existing docs

- [servx-migration-copilot-playbook.md](./servx-migration-copilot-playbook.md) — migration playbook (legacy location; kept as-is)
