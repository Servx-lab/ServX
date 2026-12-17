# Domain: Webhooks & Event Feeds

**Route:** `/api/webhooks`  
**Location:** `apps/api/src/domains/webhooks/`

This domain serves as the inbound data ingestion layer for third-party platform events (GitHub, Render, Vercel). It acts as the backbone of the real-time activity feed.

## GitHub Integration

### `POST /github`
Validates the `X-Hub-Signature` via the `verifyGitHubSignature` middleware. 
- **`installation:deleted`:** Automatically revokes access and marks the `UserConnection` as pending.
- **`push`:** The core feed ingestion. Parses the commit using an `anomalyDetector` (for severity analysis), saves it to MongoDB `ActivityLog`, and immediately broadcasts it to connected UI clients via the `feedEmitter` SSE bus.

## Hosting Integrations

- **`POST /render/deploy`:** Records failed Render deployments.
- **`POST /vercel/deploy`:** Records failed Vercel deployments.

ServX registers these webhooks when a user connects a Vercel or Render API key, stores the signing secret the provider issues, and removes the webhook on disconnect. A failure event gets `401` if no stored secret signed it, or if a Render request is older than five minutes. Other events are ignored.

Connections saved before this registration worked have no valid secret. Until they are reconnected, the five-minute incident poller finds their failures.
