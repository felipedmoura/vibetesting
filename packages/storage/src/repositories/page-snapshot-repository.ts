import type { Database } from '../database.ts';
import type { PageSnapshot } from '../entities.ts';

interface PageSnapshotRow extends Record<string, unknown> {
  environment_id: string;
  url: string;
  data: string;
  captured_at: string;
}

export class PageSnapshotRepository {
  constructor(private readonly database: Database) {}

  find(environmentId: string, url: string): PageSnapshot | undefined {
    const row = this.database.get<PageSnapshotRow>(
      'SELECT * FROM page_snapshots WHERE environment_id = :environmentId AND url = :url',
      { environmentId, url },
    );
    return row
      ? {
          environmentId: row.environment_id,
          url: row.url,
          data: row.data,
          capturedAt: row.captured_at,
        }
      : undefined;
  }

  /** Address, title and time of every page kept for the environment, newest first. */
  listSummaries(environmentId: string): { url: string; title: string; capturedAt: string }[] {
    return this.database
      .all<{ url: string; title: string | null; captured_at: string }>(
        `SELECT url, json_extract(data, '$.title') AS title, captured_at
         FROM page_snapshots WHERE environment_id = :environmentId
         ORDER BY captured_at DESC`,
        { environmentId },
      )
      .map((row) => ({ url: row.url, title: row.title ?? '', capturedAt: row.captured_at }));
  }

  /** Stores the snapshot, replacing the previous one for that page. */
  save(snapshot: PageSnapshot): void {
    this.database.run(
      `INSERT INTO page_snapshots (environment_id, url, data, captured_at)
       VALUES (:environmentId, :url, :data, :capturedAt)
       ON CONFLICT (environment_id, url)
       DO UPDATE SET data = excluded.data, captured_at = excluded.captured_at`,
      { ...snapshot },
    );
  }
}
