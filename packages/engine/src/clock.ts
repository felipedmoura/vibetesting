import { randomUUID } from 'node:crypto';

/** Time and id source, injectable for deterministic tests. */
export interface Clock {
  /** Current instant as ISO 8601 UTC. */
  now(): string;
}

export const systemClock: Clock = { now: () => new Date().toISOString() };

export function newId(): string {
  return randomUUID();
}
