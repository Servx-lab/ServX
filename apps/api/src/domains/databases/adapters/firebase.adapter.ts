/**
 * Firebase Firestore, using `firebase-admin`.
 */

import { randomUUID } from 'crypto';

import { ValidationError } from '@servx/errors';
import type { App } from 'firebase-admin/app';
import type { Firestore, Query } from 'firebase-admin/firestore';

import type { AdapterDatabase, DbStats, IDbAdapter, RowPage, RowQuery, TableList } from './base.adapter';
import { toPage } from './shared';

export class FirebaseAdapter implements IDbAdapter {
  private readonly account: { project_id: string; client_email: string; private_key: string };
  private app: App | null = null;

  constructor(config: Record<string, unknown>) {
    let account: any = null;
    try {
      account = JSON.parse(String(config.serviceAccountJson ?? ''));
    } catch {
      // Reported below
    }
    if (!account?.project_id || !account.client_email || !account.private_key) {
      throw new ValidationError('Firebase needs the complete service account JSON file.');
    }
    this.account = account;
  }

  private firestore(): Firestore {
    // Loaded on first use: the package is large
    const { initializeApp, cert } = require('firebase-admin/app') as typeof import('firebase-admin/app');
    const { getFirestore } = require('firebase-admin/firestore') as typeof import('firebase-admin/firestore');
    if (!this.app) {
      const { project_id: projectId, client_email: clientEmail, private_key: privateKey } = this.account;
      try {
        this.app = initializeApp({ credential: cert({ projectId, clientEmail, privateKey }), projectId }, randomUUID());
      } catch {
        throw new ValidationError('The private key in the service account JSON is not valid.');
      }
    }
    return getFirestore(this.app);
  }

  async listDatabases(): Promise<AdapterDatabase[]> {
    return [{ name: this.account.project_id }];
  }

  /** Top-level collections. */
  async listTables(_dbName: string, search = ''): Promise<TableList> {
    const collections = await this.firestore().listCollections();
    const names = collections.map((c) => c.id).filter((id) => id.toLowerCase().includes(search.toLowerCase())).sort();
    return { tables: names.map((name) => ({ name, type: 'collection' })) };
  }

  async queryRows(_dbName: string, table: string, { limit, offset, sort, filter }: RowQuery): Promise<RowPage> {
    if (table.includes('/')) throw new ValidationError('Only top-level collections can be opened.');
    const { FieldPath } = require('firebase-admin/firestore') as typeof import('firebase-admin/firestore');
    const field = (name: string) => (name === '_id' ? FieldPath.documentId() : new FieldPath(name));

    let query: Query = this.firestore().collection(table);
    if (filter) {
      if (filter.column === '_id') {
        if (filter.text.includes('/')) throw new ValidationError('A document id has no "/".');
        query = query.where(field('_id'), '==', filter.text);
      } else {
        // Firestore cannot search inside a text, and "5" is not 5 there
        const values: unknown[] = [filter.text];
        if (filter.text.trim() !== '' && Number.isFinite(Number(filter.text))) values.push(Number(filter.text));
        if (filter.text === 'true' || filter.text === 'false') values.push(filter.text === 'true');
        query = query.where(field(filter.column), 'in', values);
      }
    }
    if (sort) query = query.orderBy(field(sort.column), sort.descending ? 'desc' : 'asc');
    const { docs } = await query.offset(offset).limit(limit + 1).get();
    return toPage(docs.map((doc) => ({ _id: doc.id, ...doc.data() })), { limit, offset });
  }

  async ping(): Promise<{ encrypted: boolean }> {
    await this.firestore().listCollections();
    return { encrypted: true };
  }

  async getStats(): Promise<DbStats> {
    return { extra: { note: 'Firebase shows metrics in its own console.' } };
  }

  /** An app stays in memory until it is deleted. */
  async close(): Promise<void> {
    const { app } = this;
    this.app = null;
    if (app) await (require('firebase-admin/app') as typeof import('firebase-admin/app')).deleteApp(app);
  }
}
