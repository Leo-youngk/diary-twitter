import { DurableObject } from 'cloudflare:workers';
import { createMergeableStore } from 'tinybase';
import { createDurableObjectSqlStoragePersister } from 'tinybase/persisters/persister-durable-object-sql-storage';
import { encodeJson } from '../src/lib/sync';
import type { Env } from './env';
import type { LegacySnapshot } from './migrate';

/**
 * Retired pre-D1 Durable Object binding (`SPACES`), kept read-only so
 * Cloudflare preserves archived storage and one-time D1 migration can still
 * export from it if ever needed. All live traffic runs on `D1Diary` + D1.
 */
export class DiarySpace extends DurableObject<Env> {
  async exportForMigration(): Promise<string> {
    const store = createMergeableStore();
    const persister = createDurableObjectSqlStoragePersister(store, this.ctx.storage.sql, {
      mode: 'fragmented',
      storagePrefix: 'tb_',
    });
    await persister.load();
    const read = (table: string) => {
      try {
        return this.ctx.storage.sql.exec(`SELECT * FROM ${table}`).toArray() as LegacySnapshot['meta'];
      } catch {
        return [];
      }
    };
    const snapshot: LegacySnapshot = {
      content: store.getMergeableContent(),
      meta: read('app_meta'),
      x: read('app_x'),
      obsidian: read('app_obsidian'),
      login: read('app_login'),
    };
    return encodeJson(snapshot);
  }
}
