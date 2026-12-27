import { openDatabaseAsync } from 'expo-sqlite';
import { Platform } from 'react-native';
import type { SqlDriver } from '@/core/database';

export class StorageUnavailable extends Error {}

/**
 * Opens the database on this device.
 *
 * In a browser only one tab can hold the file. Another tab waits for its turn, and onWaiting lets
 * the app explain that.
 */
export async function openDriver(onWaiting: () => void): Promise<SqlDriver> {
  if (Platform.OS === 'web') {
    if (!navigator.storage?.getDirectory || !navigator.locks) throw new StorageUnavailable('This browser cannot keep offline data here. Open CATCHTRACE over https or on localhost, in a current version of Chrome, Edge, Firefox or Safari, and not in a private window.');
    await new Promise<void>((resolve) => {
      const hold = () => new Promise<void>(() => resolve());
      void navigator.locks.request('catchtrace-database', { ifAvailable: true }, (lock) => {
        if (lock) return hold();
        onWaiting();
        void navigator.locks.request('catchtrace-database', hold);
        return undefined;
      });
    });
    // Asks the browser not to clear unsent work when the disk runs low.
    void navigator.storage.persist?.();
  }
  const db = await openDatabaseAsync('catchtrace.db');
  if (Platform.OS !== 'web') await db.execAsync('PRAGMA journal_mode = WAL');
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params = []) => ({ changes: (await db.runAsync(sql, params)).changes }),
    all: <T>(sql: string, params: (string | number | null)[] = []) => db.getAllAsync<T>(sql, params),
  };
}
