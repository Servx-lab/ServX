/**
 * supabase.adapter.ts
 * Adapter for Supabase using @supabase/supabase-js (service_role key).
 * Uses the PostgREST layer to list tables and query rows.
 */

import { createClient, SupabaseClient } from '@supabase/supabase-js';
import type { IDbAdapter, AdapterDatabase, AdapterTable, DbStats } from './base.adapter';

interface SupabaseConfig {
  projectUrl: string;
  serviceRoleKey: string;
}

export class SupabaseAdapter implements IDbAdapter {
  private readonly client: SupabaseClient;
  private readonly projectUrl: string;
  private readonly serviceRoleKey: string;

  constructor(config: Record<string, unknown>) {
    const c = config as Partial<SupabaseConfig>;
    if (!c.projectUrl || !c.serviceRoleKey) {
      throw new Error('Supabase adapter requires projectUrl and serviceRoleKey');
    }
    this.projectUrl = c.projectUrl.trim().replace(/\/+$/, '');
    this.serviceRoleKey = c.serviceRoleKey.trim();
    this.client = createClient(this.projectUrl, this.serviceRoleKey, {
      auth: { persistSession: false },
    });
  }

  /** PostgREST publishes every exposed table in its OpenAPI document; information_schema is not reachable over REST. */
  private async fetchTableNames(): Promise<string[]> {
    const res = await fetch(`${this.projectUrl}/rest/v1/`, {
      headers: { apikey: this.serviceRoleKey, Authorization: `Bearer ${this.serviceRoleKey}` },
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) {
      throw new Error(`Supabase rejected the request (HTTP ${res.status}). Check the project URL and service role key.`);
    }
    const spec = (await res.json()) as { definitions?: Record<string, unknown> };
    return Object.keys(spec.definitions ?? {}).sort();
  }

  /**
   * Supabase is a single logical project, so we return one pseudo-database
   * named after the project URL's subdomain.
   */
  async listDatabases(): Promise<AdapterDatabase[]> {
    const subdomain = this.projectUrl.replace('https://', '').split('.')[0];
    return [{ name: subdomain }];
  }

  async listTables(_dbName: string): Promise<AdapterTable[]> {
    return (await this.fetchTableNames()).map((name) => ({ name, type: 'table' }));
  }

  async queryRows(dbName: string, table: string, limit = 50): Promise<unknown[]> {
    const { data, error } = await this.client.from(table).select('*').limit(limit);
    if (error) throw new Error(`Supabase query error: ${error.message}`);
    return data ?? [];
  }

  async ping(): Promise<true> {
    await this.fetchTableNames();
    return true;
  }

  async getStats(): Promise<DbStats> {
    // Supabase doesn't expose server stats directly; return project-level info
    return {
      extra: {
        projectUrl: this.projectUrl,
        note: 'Detailed stats available in the Supabase Dashboard',
      },
    };
  }
}
