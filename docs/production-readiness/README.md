# Making every feature real

The record of the work that takes ServX from a console that looks finished to one that works: what was researched, what was planned, what was built, and how it was tested. Work started on 24 December 2026.

| Document | Read it to learn |
|---|---|
| [research.md](./research.md) | Which open-source projects do the same as each feature, what they do better, and what ServX took from them |
| [plan.md](./plan.md) | The way of working, the order, the decisions with their reasons, and what comes next |
| [implementation.md](./implementation.md) | What was wrong in each feature, what was changed, where the code is, and how to run it |
| [test-report.md](./test-report.md) | What was tested, with which result, and what nobody has tested yet |

## Where it stands

| Feature | State | Pull requests | How it works |
|---|---|---|---|
| Exposure Analysis | live | [#86](https://github.com/Servx-lab/ServX/pull/86) | [exposure-analysis.md](../features/exposure-analysis.md) |
| Databases | live | [#87](https://github.com/Servx-lab/ServX/pull/87), [#88](https://github.com/Servx-lab/ServX/pull/88) | [databases.md](../features/databases.md) |
| Hosting & Servers | live | [#89](https://github.com/Servx-lab/ServX/pull/89) | [hosting.md](../features/hosting.md) |
| GitHub | live | [#90](https://github.com/Servx-lab/ServX/pull/90) | [github.md](../features/github.md) |
| Server that stays awake | live | [#91](https://github.com/Servx-lab/ServX/pull/91) | [implementation.md](./implementation.md#5-a-server-that-stays-awake) |
| Global Operations | live | [#92](https://github.com/Servx-lab/ServX/pull/92) | [global-operations.md](../features/global-operations.md) |
| Auto-Medic (automatic pipeline) | live | [#93](https://github.com/Servx-lab/ServX/pull/93), [#94](https://github.com/Servx-lab/ServX/pull/94) | [auto-medic-monitoring.md](../features/auto-medic-monitoring.md) |
| Separate service: Automedic-Pipeline | merged, not deployed | [Automedic-Pipeline#4](https://github.com/Servx-lab/Automedic-Pipeline/pull/4) | [auto-medic-service.md](../architecture/microservices/auto-medic-service.md) |
| Separate service: Exposure-Analysis | merged, not deployed | Exposure-Analysis, number 4 (private repository) | [exposure-service.md](../architecture/microservices/exposure-service.md) |
| Every user's data kept apart | live | [#98](https://github.com/Servx-lab/ServX/pull/98) | [data-ownership.md](../concepts/data-ownership.md) |
| Uptime (new) | live | [#101](https://github.com/Servx-lab/ServX/pull/101) | [uptime.md](../features/uptime.md) |
| Settings compare (new) | live | [#109](https://github.com/Servx-lab/ServX/pull/109) | [settings-compare.md](../features/settings-compare.md) |
| Database check-up (new) | live | [#105](https://github.com/Servx-lab/ServX/pull/105) to [#108](https://github.com/Servx-lab/ServX/pull/108) | [database-checkup.md](../features/database-checkup.md) |
| Backups (new) | live | [#104](https://github.com/Servx-lab/ServX/pull/104) | [backups.md](../features/backups.md) |
| Packages (new) | live | [#103](https://github.com/Servx-lab/ServX/pull/103) | [packages.md](../features/packages.md) |
| Rollback (new) | live | [#102](https://github.com/Servx-lab/ServX/pull/102) | [rollback.md](../features/rollback.md) |
| Alerts (new) | live | [#100](https://github.com/Servx-lab/ServX/pull/100) | [alerts.md](../features/alerts.md) |
| Attack Paths, Administration, Emails, sign-in and settings | next, one at a time | | [plan.md](./plan.md#what-comes-next) |
