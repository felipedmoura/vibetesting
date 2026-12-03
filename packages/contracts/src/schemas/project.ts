import { z } from 'zod';
import { descriptionSchema, nameSchema, idSchema } from './common.ts';
import { environmentFieldsSchema } from './environment.ts';

export const createProjectDataSchema = z.strictObject({
  name: nameSchema,
  description: descriptionSchema.nullable().default(null),
  /** Optional first environment, created atomically with the project. */
  initialEnvironment: environmentFieldsSchema.optional(),
});

/** Partial update: absent = unchanged, `description: null` clears it. */
export const updateProjectDataSchema = z.strictObject({
  id: idSchema,
  name: nameSchema.optional(),
  description: descriptionSchema.nullable().optional(),
});

export type CreateProjectData = z.infer<typeof createProjectDataSchema>;
export type UpdateProjectData = z.infer<typeof updateProjectDataSchema>;

export interface ProjectResource {
  id: string;
  name: string;
  description: string | null;
  environmentCount: number;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
