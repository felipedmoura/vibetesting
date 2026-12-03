import { z } from 'zod';
import { idSchema, nameSchema } from './common.ts';

/** Deepest nesting of folders (a folder at the root is level 1). */
export const MAX_FOLDER_DEPTH = 5;

export const listFoldersDataSchema = z.strictObject({ projectId: idSchema });

export const createFolderDataSchema = z.strictObject({
  projectId: idSchema,
  /** null = the root of the project. */
  parentId: idSchema.nullable().default(null),
  name: nameSchema,
});

/** Partial update: absent = unchanged; `parentId: null` moves it to the root. */
export const updateFolderDataSchema = z.strictObject({
  id: idSchema,
  name: nameSchema.optional(),
  parentId: idSchema.nullable().optional(),
});

export const deleteFolderDataSchema = z.strictObject({ id: idSchema });

export type CreateFolderData = z.infer<typeof createFolderDataSchema>;
export type UpdateFolderData = z.infer<typeof updateFolderDataSchema>;

export interface FolderResource {
  id: string;
  projectId: string;
  parentId: string | null;
  name: string;
  createdAt: string;
  updatedAt: string;
}
