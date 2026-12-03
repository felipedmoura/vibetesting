import { z } from 'zod';
import { idSchema } from './common.ts';

export const ArchivableKind = {
  Project: 'project',
  Environment: 'environment',
  Workflow: 'workflow',
} as const;

export type ArchivableKind = (typeof ArchivableKind)[keyof typeof ArchivableKind];

export const setArchivedDataSchema = z.strictObject({
  kind: z.enum([ArchivableKind.Project, ArchivableKind.Environment, ArchivableKind.Workflow]),
  id: idSchema,
  archived: z.boolean(),
});

export type SetArchivedData = z.infer<typeof setArchivedDataSchema>;

export interface ArchiveResource {
  kind: ArchivableKind;
  id: string;
  archivedAt: string | null;
}
