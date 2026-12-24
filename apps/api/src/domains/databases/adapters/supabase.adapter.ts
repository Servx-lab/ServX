/**
 * Supabase, through its REST API with the secret (service_role) key.
 */

import { AppError, NotFoundError, ValidationError } from '@servx/errors';
import axios from 'axios';
import http from 'http';
import https from 'https';

import { assertDatabaseAddress, databaseSocketOptions } from '../../../utils/publicNetwork';
import type { AdapterColumn, AdapterDatabase, DbStats, IDbAdapter, RowPage, RowQuery, TableList } from './base.adapter';
import { assertColumns, QUERY_TIMEOUT_MS, toPage } from './shared';

interface OpenApi {
  definitions?: Record<string, { properties?: Record<string, { format?: string; type?: string; description?: string }> }>;
  paths?: Record<string, Record<string, unknown>>;
}

export class SupabaseAdapter implements IDbAdapter {
  private readonly project: URL;
  private readonly key: string;

  constructor(config: Record<string, unknown>) {
    this.key = String(config.serviceRoleKey ?? '').trim();
    let project: URL | null = null;
    try {
      project = new URL(String(config.projectUrl ?? '').trim());
    } catch {
      // Reported below
    }
    if (!project || !/^https?:$/.test(project.protocol)) throw new ValidationError('The project URL must look like https://your-project.supabase.co.');
    if (!/^[\w.-]+$/.test(this.key)) throw new ValidationError('Enter the secret (service_role) key of the project.');
    this.project = project;
  }

  private async get<T>(path: string, params?: Record<string, string>): Promise<T> {
    assertDatabaseAddress(this.project.hostname);
    const agent = databaseSocketOptions();
    const res = await axios.get(`${this.project.origin}/rest/v1/${path}`, {
      params,
      headers: {
        apikey: this.key,
        // The newer keys ("sb_secret_…") are not tokens
        ...(this.key.startsWith('eyJ') ? { Authorization: `Bearer ${this.key}` } : {}),
      },
      timeout: QUERY_TIMEOUT_MS,
      maxRedirects: 0,
      maxContentLength: 50 * 1024 * 1024,
      validateStatus: () => true,
      // A proxy would look the name up itself
      proxy: false,
      httpAgent: new http.Agent(agent),
      httpsAgent: new https.Agent(agent),
    });
    if (res.status >= 200 && res.status < 300 && typeof res.data === 'object') return res.data;

    const reason = res.data?.message;
    if ((res.status === 401 || res.status === 403) && res.data?.code !== '42501') {
      throw new AppError('Supabase refused this key. Use the secret (service_role) key of the project, not the public one.', 422, 'DATABASE_ERROR');
    }
    // Errors of PostgreSQL itself, which have a message of their own in ServX
    if (['57014', '25006', '42501'].includes(res.data?.code)) throw Object.assign(new Error(reason), { code: res.data.code });
    if (/^22/.test(res.data?.code ?? '')) {
      throw new ValidationError('This column does not hold text. Type the complete value to find it.');
    }
    throw new AppError(
      reason ? `Supabase answered: ${String(reason).slice(0, 300)}` : `Supabase answered with error ${res.status}. Check the project URL, and that the project is not paused.`,
      422,
      'DATABASE_ERROR'
    );
  }

  /** The API describes every table it can reach; the database's own catalogue is not reachable through it. */
  private describe(): Promise<OpenApi> {
    return this.get<OpenApi>('');
  }

  /** One project is one database. */
  async listDatabases(): Promise<AdapterDatabase[]> {
    return [{ name: this.project.hostname.split('.')[0] }];
  }

  async listTables(_dbName: string, search = ''): Promise<TableList> {
    const { definitions = {}, paths = {} } = await this.describe();
    const names = Object.keys(definitions).filter((name) => name.toLowerCase().includes(search.toLowerCase())).sort();
    // Only what can be written to is a table
    return { tables: names.map((name) => ({ name, type: paths[`/${name}`] && !paths[`/${name}`].post ? 'view' : 'table' })) };
  }

  async queryRows(_dbName: string, table: string, query: RowQuery): Promise<RowPage> {
    const definition = (await this.describe()).definitions?.[table];
    if (!definition) throw new NotFoundError(`"${table}" no longer exists in this project.`);
    const columns: AdapterColumn[] = Object.entries(definition.properties ?? {}).map(([name, p]) => ({
      name,
      type: p.format ?? p.type,
      key: Boolean(p.description?.includes('<pk/>')),
    }));
    assertColumns(columns, query);

    const { sort, filter } = query;
    const quote = (name: string) => `"${name.replace(/["\\]/g, '\\$&')}"`;
    const order = columns.filter((c) => c.key && c.name !== sort?.column).map((c) => quote(c.name));
    if (sort) order.unshift(`${quote(sort.column)}${sort.descending ? '.desc' : ''}`);
    const params: Record<string, string> = { select: '*', limit: String(query.limit + 1), offset: String(query.offset) };
    if (order.length) params.order = order.join(',');
    if (filter) {
      const type = columns.find((c) => c.name === filter.column)?.type ?? '';
      const isText = /^(text|character|citext|name)/.test(type);
      params.and = `(${quote(filter.column)}.${isText ? `ilike.${quote(`*${filter.text.replace(/[\\%_]/g, '\\$&')}*`)}` : `eq.${quote(filter.text)}`})`;
    }
    return toPage(await this.get<any[]>(encodeURIComponent(table), params), query, columns);
  }

  async ping(): Promise<{ encrypted: boolean }> {
    await this.describe();
    return { encrypted: this.project.protocol === 'https:' };
  }

  async getStats(): Promise<DbStats> {
    return { extra: { note: 'Supabase shows server metrics in its own dashboard.' } };
  }
}
