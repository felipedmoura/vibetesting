import { z } from 'zod';
import { variableNameSchema } from '@vibetesting/workflow-schema';
import { idSchema, ValidationKey } from './common.ts';

export const MAX_DATASET_COLUMNS = 20;
export const MAX_DATASET_ROWS = 200;
export const MAX_DATASET_CELL = 1000;

const columnsSchema = z.array(variableNameSchema).max(MAX_DATASET_COLUMNS, ValidationKey.TooMany);
const rowsSchema = z
  .array(z.array(z.string().max(MAX_DATASET_CELL, ValidationKey.TooLong)))
  .max(MAX_DATASET_ROWS, ValidationKey.TooMany);

/** Columns are unique and every row has one cell per column. */
function checkShape(
  dataset: { columns: string[]; rows: string[][] },
  context: z.RefinementCtx,
): void {
  if (new Set(dataset.columns).size !== dataset.columns.length) {
    context.addIssue({ code: 'custom', path: ['columns'], message: ValidationKey.Invalid });
  }
  dataset.rows.forEach((row, index) => {
    if (row.length !== dataset.columns.length) {
      context.addIssue({ code: 'custom', path: ['rows', index], message: ValidationKey.Invalid });
    }
  });
}

export const workflowDatasetDataSchema = z.strictObject({ id: idSchema });

export const setWorkflowDatasetDataSchema = z
  .strictObject({ id: idSchema, columns: columnsSchema, rows: rowsSchema })
  .superRefine(checkShape);

export type SetWorkflowDatasetData = z.infer<typeof setWorkflowDatasetDataSchema>;

export interface DatasetResource {
  columns: string[];
  rows: string[][];
}
