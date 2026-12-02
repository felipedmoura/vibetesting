import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { ErrorCode, type StepShotResource } from '@vibetesting/contracts';
import { EngineError } from '../errors.ts';

/** Largest screenshot kept and served (one protocol message must hold its base64). */
const MAX_SHOT_BYTES = 400 * 1024;
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;
const EXTENSION = '.jpg';

/** Where shots live: a recording in progress or finished, or a saved workflow. */
export type ShotScope = 'recordings' | 'step-shots';

/**
 * Per-step screenshots taken while recording, as files under the data directory:
 * `recordings/<recordingId>/<stepId>.jpg` until the recording is saved, then moved to
 * `step-shots/<workflowId>/<stepId>.jpg`. Ids come from callers, so they are
 * checked before they become part of a path.
 */
export class StepShotStore {
  constructor(private readonly dataDir: string) {}

  write(scope: ShotScope, ownerId: string, stepId: string, data: Buffer): boolean {
    if (data.length > MAX_SHOT_BYTES) return false;
    const folder = this.folder(scope, ownerId);
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, this.file(stepId)), data);
    return true;
  }

  read(scope: ShotScope, ownerId: string, stepId: string): StepShotResource {
    try {
      const file = join(this.folder(scope, ownerId), this.file(stepId));
      if (statSync(file).size > MAX_SHOT_BYTES) throw new Error('too large');
      return { mimeType: 'image/jpeg', dataBase64: readFileSync(file).toString('base64') };
    } catch {
      throw new EngineError(ErrorCode.StepShotNotFound, 'No screenshot for this step');
    }
  }

  /** Ids of the steps that have a screenshot. */
  list(scope: ShotScope, ownerId: string): string[] {
    try {
      return readdirSync(this.folder(scope, ownerId))
        .filter((name) => name.endsWith(EXTENSION))
        .map((name) => name.slice(0, -EXTENSION.length));
    } catch {
      return [];
    }
  }

  /** Moves a recording's shots to the workflow, keeping only those of steps it still has. */
  adopt(recordingId: string, workflowId: string, stepIds: ReadonlySet<string>): void {
    try {
      const from = this.folder('recordings', recordingId);
      if (!existsSync(from)) return;
      const to = this.folder('step-shots', workflowId);
      mkdirSync(to, { recursive: true });
      for (const stepId of this.list('recordings', recordingId)) {
        if (stepIds.has(stepId))
          renameSync(join(from, this.file(stepId)), join(to, this.file(stepId)));
      }
      rmSync(from, { recursive: true, force: true });
    } catch {
      // Screenshots are a convenience: failing to keep them must not fail the save.
    }
  }

  /** Forgets every recording (a new one is starting, or the engine just started). */
  clearRecordings(): void {
    rmSync(join(this.dataDir, 'recordings'), { recursive: true, force: true });
  }

  /** Deletes the folders of workflows that no longer exist. */
  removeOrphanWorkflows(existing: ReadonlySet<string>): void {
    const root = join(this.dataDir, 'step-shots');
    try {
      for (const entry of readdirSync(root, { withFileTypes: true })) {
        if (entry.isDirectory() && !existing.has(entry.name)) {
          rmSync(join(root, entry.name), { recursive: true, force: true });
        }
      }
    } catch {
      // Nothing was stored yet, or a file is in use: retried at the next deletion.
    }
  }

  private folder(scope: ShotScope, ownerId: string): string {
    if (!SAFE_ID.test(ownerId)) {
      throw new EngineError(ErrorCode.StepShotNotFound, 'Invalid screenshot owner');
    }
    return join(this.dataDir, scope, ownerId);
  }

  private file(stepId: string): string {
    if (!SAFE_ID.test(stepId)) {
      throw new EngineError(ErrorCode.StepShotNotFound, 'Invalid step id');
    }
    return `${stepId}${EXTENSION}`;
  }
}
