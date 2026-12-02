import type { Database } from '../database.ts';

/** Key/value application settings. Keys are defined by the settings service. */
export class SettingsRepository {
  constructor(private readonly database: Database) {}

  get(key: string): string | undefined {
    return this.database.get<{ value: string }>('SELECT value FROM settings WHERE key = :key', {
      key,
    })?.value;
  }

  set(key: string, value: string): void {
    this.database.run(
      `INSERT INTO settings (key, value) VALUES (:key, :value)
       ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
      { key, value },
    );
  }
}
