import { z } from 'zod';
import { idSchema } from './common.ts';

export const workflowExportDataSchema = z.strictObject({
  id: idSchema,
  format: z.literal('playwright').default('playwright'),
});

export interface WorkflowExportResource {
  fileName: string;
  content: string;
  /** Environment variables the exported test reads; set them before running it. */
  environmentVariables: string[];
}
