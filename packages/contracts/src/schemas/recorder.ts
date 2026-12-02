import { z } from 'zod';
import type { Step } from '@vibetesting/workflow-schema';
import type { RecorderStatus, RecorderWarning } from '../enums/recorder-status.ts';
import { idSchema } from './common.ts';

export const startRecordingDataSchema = z.strictObject({ environmentId: idSchema });

export const recorderStepShotDataSchema = z.strictObject({
  recordingId: idSchema,
  stepId: idSchema,
});

export type RecorderStepShotData = z.infer<typeof recorderStepShotDataSchema>;

export type StartRecordingData = z.infer<typeof startRecordingDataSchema>;

export interface RecorderStateResource {
  status: RecorderStatus;
  environmentId: string | null;
  stepCount: number;
}

/** Result of stopping: steps are a draft, nothing is saved until `workflows.create`. */
export interface RecorderDraftResource {
  /** Pass it to `workflows.create` to keep the step screenshots. */
  recordingId: string;
  environmentId: string;
  steps: Step[];
  warnings: RecorderWarning[];
  /** Ids of the steps that have a screenshot (`recorder.step_shot`). */
  stepShots: string[];
}

export interface RecorderStepAddedResource {
  index: number;
  step: Step;
}

/** A recorded step was refined (e.g. two clicks merged into a double click). */
export type RecorderStepReplacedResource = RecorderStepAddedResource;

export interface RecorderWarningResource {
  warning: RecorderWarning;
}
