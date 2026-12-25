# API domain: CLI check (`/api/verify`)

`servx init` calls these in order. Each step moves `verification_status` one step on; a finished switch stays finished when the command runs again.

| Method | Path | Description |
|--------|------|-------------|
| POST | `/auth` | Does ServX know this PIN? (`AUTH_OK`) |
| POST | `/env` | Which framework the app uses (`ENV_OK`) |
| GET | `/stream` | The connection works (`VERIFIED`) |
| GET | `/status/:pin` | Where the set-up stands |

Details: [Global Operations](../features/global-operations.md).
