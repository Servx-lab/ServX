/** What a cell shows. A missing field, NULL and an empty text are three different things in a database. */
export function cell(row: Record<string, unknown>, column: string): { text: string; faint?: boolean } {
  const value = row[column];
  if (value === undefined) return { text: '' };
  if (value === null) return { text: 'NULL', faint: true };
  if (value === '') return { text: 'empty', faint: true };
  return { text: typeof value === 'object' ? JSON.stringify(value) : String(value) };
}

export function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days > 0) return `${days}d ${hours}h`;
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1) return '0 Bytes';
  const units = ['Bytes', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${parseFloat((bytes / 1024 ** i).toFixed(2))} ${units[i]}`;
}

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const formatCount = (n: number) => compact.format(n);
