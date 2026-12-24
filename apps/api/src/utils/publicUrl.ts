/**
 * This API's own public address, for links other services send people or webhooks back to.
 * Render sets RENDER_EXTERNAL_URL itself; API_BASE_URL overrides it, e.g. for a custom domain.
 */
export function publicApiUrl(): string | null {
  const url = process.env.API_BASE_URL || process.env.RENDER_EXTERNAL_URL;
  return url ? url.trim().replace(/\/+$/, '') : null;
}
