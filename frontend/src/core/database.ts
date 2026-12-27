/**
 * The small SQL surface the app needs. expo-sqlite provides it on devices and in the browser,
 * node:sqlite provides it in tests, so the offline logic is tested with a real SQLite engine.
 */
export type SqlValue = string | number | null;

export interface SqlDriver {
  exec(sql: string): Promise<void>;
  run(sql: string, params?: SqlValue[]): Promise<{ changes: number }>;
  all<T>(sql: string, params?: SqlValue[]): Promise<T[]>;
}

export class LocalDatabase {
  private queue: Promise<unknown> = Promise.resolve();
  private listeners = new Set<() => void>();
  private open = false;

  constructor(readonly driver: SqlDriver) {}

  all<T>(sql: string, params: SqlValue[] = []): Promise<T[]> {
    return this.driver.all<T>(sql, params);
  }

  async first<T>(sql: string, params: SqlValue[] = []): Promise<T | null> {
    return (await this.driver.all<T>(sql, params))[0] ?? null;
  }

  /**
   * Runs a group of writes that succeed or fail together. Groups wait for each other, because all
   * parts of the app share one connection and SQLite allows one transaction at a time.
   */
  write<T>(work: () => Promise<T>): Promise<T> {
    const result = this.queue.then(async () => {
      await this.driver.exec('BEGIN IMMEDIATE');
      this.open = true;
      try {
        const value = await work();
        await this.driver.exec('COMMIT');
        return value;
      } catch (error) {
        await this.driver.exec('ROLLBACK');
        throw error;
      } finally {
        this.open = false;
      }
    });
    this.queue = result.catch(() => undefined);
    // Also after a rollback, because a screen may have read the unfinished changes meanwhile.
    return result.finally(() => this.listeners.forEach((listener) => listener()));
  }

  /** A single statement inside write(). */
  run(sql: string, params: SqlValue[] = []): Promise<{ changes: number }> {
    if (!this.open) throw new Error('Local changes must run inside write().');
    return this.driver.run(sql, params);
  }

  /** Calls back after every group of writes. Returns the unsubscribe function. */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async getMeta(key: string): Promise<string | null> {
    return (await this.first<{ value: string }>('SELECT value FROM meta WHERE key = ?', [key]))?.value ?? null;
  }

  async setMeta(key: string, value: string | null): Promise<void> {
    if (value === null) await this.run('DELETE FROM meta WHERE key = ?', [key]);
    else await this.run('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value', [key, value]);
  }
}
