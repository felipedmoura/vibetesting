import type { z } from 'zod';
import type { ErrorCode } from './enums/error-code.ts';
import { RpcMethod } from './enums/rpc-method.ts';
import type { RpcNotification } from './enums/rpc-notification.ts';
import {
  byIdSchema,
  emptyParamsSchema,
  type BrowserInstallProgressResource,
  type BrowserNavigationBlockedResource,
  type AiCancelResource,
  type ArchiveResource,
  type DatasetResource,
  type WorkflowExportResource,
  type AiDraftResource,
  type AiProgressResource,
  type AiSettingsResource,
  type AiTestResource,
  type BrowserStateResource,
  type PageListItemResource,
  type EnvironmentResource,
  type PageInspectionResource,
  type PingResource,
  type ProjectResource,
  type RecorderDraftResource,
  type RunEvidenceResource,
  type RunRequestsResource,
  type RunResource,
  type RunStepFinishedResource,
  type RunSummaryResource,
  type RecorderStateResource,
  type RecorderStepAddedResource,
  type RecorderStepReplacedResource,
  type RecorderWarningResource,
  type SettingsResource,
  type WorkflowResource,
  type WorkflowSummaryResource,
} from './schemas/index.ts';
import { launchBrowserDataSchema } from './schemas/browser.ts';
import {
  createFolderDataSchema,
  deleteFolderDataSchema,
  listFoldersDataSchema,
  updateFolderDataSchema,
  type FolderResource,
} from './schemas/folder.ts';
import { setArchivedDataSchema } from './schemas/archive.ts';
import { workflowExportDataSchema } from './schemas/export.ts';
import { setWorkflowDatasetDataSchema, workflowDatasetDataSchema } from './schemas/dataset.ts';
import { aiDraftDataSchema, updateAiSettingsDataSchema } from './schemas/ai.ts';
import { inspectPageDataSchema, listPagesDataSchema } from './schemas/page.ts';
import {
  createEnvironmentDataSchema,
  listEnvironmentsDataSchema,
  setEnvironmentVariableDataSchema,
  updateEnvironmentDataSchema,
} from './schemas/environment.ts';
import { createProjectDataSchema, updateProjectDataSchema } from './schemas/project.ts';
import { recorderStepShotDataSchema, startRecordingDataSchema } from './schemas/recorder.ts';
import { listRunsDataSchema, runEvidenceDataSchema, startRunDataSchema } from './schemas/run.ts';
import { updateSettingsDataSchema } from './schemas/settings.ts';
import {
  createWorkflowDataSchema,
  listWorkflowsDataSchema,
  updateWorkflowDataSchema,
  workflowStepShotDataSchema,
  type StepShotResource,
} from './schemas/workflow.ts';

/**
 * Wire protocol: newline-delimited JSON-RPC 2.0 over the engine's stdio.
 * See docs/ipc-protocol.md.
 */
export const JSON_RPC_VERSION = '2.0';

/** Upper bound for one protocol line, enforced by both shell and engine. */
export const MAX_MESSAGE_BYTES = 1024 * 1024;

export const RpcErrorNumber = {
  ParseError: -32700,
  InvalidRequest: -32600,
  MethodNotFound: -32601,
  InvalidParams: -32602,
  Internal: -32603,
  Domain: -32000,
} as const;

export interface RpcRequestMessage {
  jsonrpc: typeof JSON_RPC_VERSION;
  id: number;
  method: string;
  params?: unknown;
}

export interface ValidationIssue {
  /** Dot path of the invalid field, empty for the whole payload. */
  path: string;
  /** Translation key (`validation.*`). */
  key: string;
}

export interface RpcErrorData {
  key: ErrorCode;
  issues?: ValidationIssue[];
}

export interface RpcErrorObject {
  code: number;
  /** Technical English description, never shown to users as-is. */
  message: string;
  data: RpcErrorData;
}

export interface RpcSuccessMessage {
  jsonrpc: typeof JSON_RPC_VERSION;
  id: number;
  result: unknown;
  /**
   * Keychain references no longer used by any record. The desktop shell
   * deletes these secrets and strips the field before reaching the UI.
   */
  releasedSecretRefs?: string[];
}

export interface RpcFailureMessage {
  jsonrpc: typeof JSON_RPC_VERSION;
  id: number | null;
  error: RpcErrorObject;
}

export interface RpcNotificationMessage {
  jsonrpc: typeof JSON_RPC_VERSION;
  method: RpcNotification;
  params: unknown;
}

export type RpcResponseMessage = RpcSuccessMessage | RpcFailureMessage;

/** Params schema of each method; the engine validates every request with it. */
export const rpcParamSchemas = {
  [RpcMethod.SystemPing]: emptyParamsSchema,
  [RpcMethod.SettingsGet]: emptyParamsSchema,
  [RpcMethod.SettingsUpdate]: updateSettingsDataSchema,
  [RpcMethod.ProjectsList]: emptyParamsSchema,
  [RpcMethod.ProjectsGet]: byIdSchema,
  [RpcMethod.ProjectsCreate]: createProjectDataSchema,
  [RpcMethod.ProjectsUpdate]: updateProjectDataSchema,
  [RpcMethod.ProjectsDelete]: byIdSchema,
  [RpcMethod.EnvironmentsList]: listEnvironmentsDataSchema,
  [RpcMethod.EnvironmentsCreate]: createEnvironmentDataSchema,
  [RpcMethod.EnvironmentsUpdate]: updateEnvironmentDataSchema,
  [RpcMethod.EnvironmentsDelete]: byIdSchema,
  [RpcMethod.EnvironmentVariablesSet]: setEnvironmentVariableDataSchema,
  [RpcMethod.EnvironmentVariablesDelete]: byIdSchema,
  [RpcMethod.WorkflowsList]: listWorkflowsDataSchema,
  [RpcMethod.WorkflowsGet]: byIdSchema,
  [RpcMethod.WorkflowsCreate]: createWorkflowDataSchema,
  [RpcMethod.WorkflowsUpdate]: updateWorkflowDataSchema,
  [RpcMethod.WorkflowsDelete]: byIdSchema,
  [RpcMethod.WorkflowsStepShot]: workflowStepShotDataSchema,
  [RpcMethod.FoldersList]: listFoldersDataSchema,
  [RpcMethod.FoldersCreate]: createFolderDataSchema,
  [RpcMethod.FoldersUpdate]: updateFolderDataSchema,
  [RpcMethod.FoldersDelete]: deleteFolderDataSchema,
  [RpcMethod.ArchiveSet]: setArchivedDataSchema,
  [RpcMethod.WorkflowsExport]: workflowExportDataSchema,
  [RpcMethod.WorkflowsDatasetGet]: workflowDatasetDataSchema,
  [RpcMethod.WorkflowsDatasetSet]: setWorkflowDatasetDataSchema,
  [RpcMethod.RunsList]: listRunsDataSchema,
  [RpcMethod.RunsGet]: byIdSchema,
  [RpcMethod.RunsStart]: startRunDataSchema,
  [RpcMethod.RunsCancel]: byIdSchema,
  [RpcMethod.RunsEvidence]: runEvidenceDataSchema,
  [RpcMethod.RunsRequests]: byIdSchema,
  [RpcMethod.PagesInspect]: inspectPageDataSchema,
  [RpcMethod.PagesSnapshot]: inspectPageDataSchema,
  [RpcMethod.PagesList]: listPagesDataSchema,
  [RpcMethod.AiSettingsGet]: emptyParamsSchema,
  [RpcMethod.AiSettingsUpdate]: updateAiSettingsDataSchema,
  [RpcMethod.AiTest]: emptyParamsSchema,
  [RpcMethod.AiDraft]: aiDraftDataSchema,
  [RpcMethod.AiCancel]: emptyParamsSchema,
  [RpcMethod.RecorderStatus]: emptyParamsSchema,
  [RpcMethod.RecorderStart]: startRecordingDataSchema,
  [RpcMethod.RecorderStop]: emptyParamsSchema,
  [RpcMethod.RecorderStepShot]: recorderStepShotDataSchema,
  [RpcMethod.BrowserStatus]: emptyParamsSchema,
  [RpcMethod.BrowserInstall]: emptyParamsSchema,
  [RpcMethod.BrowserLaunch]: launchBrowserDataSchema,
  [RpcMethod.BrowserClose]: emptyParamsSchema,
} as const satisfies Record<RpcMethod, z.ZodType>;

export interface DeletedResource {
  id: string;
}

export interface RpcResults {
  [RpcMethod.SystemPing]: PingResource;
  [RpcMethod.SettingsGet]: SettingsResource;
  [RpcMethod.SettingsUpdate]: SettingsResource;
  [RpcMethod.ProjectsList]: ProjectResource[];
  [RpcMethod.ProjectsGet]: ProjectResource;
  [RpcMethod.ProjectsCreate]: ProjectResource;
  [RpcMethod.ProjectsUpdate]: ProjectResource;
  [RpcMethod.ProjectsDelete]: DeletedResource;
  [RpcMethod.EnvironmentsList]: EnvironmentResource[];
  [RpcMethod.EnvironmentsCreate]: EnvironmentResource;
  [RpcMethod.EnvironmentsUpdate]: EnvironmentResource;
  [RpcMethod.EnvironmentsDelete]: DeletedResource;
  [RpcMethod.EnvironmentVariablesSet]: EnvironmentResource;
  [RpcMethod.EnvironmentVariablesDelete]: EnvironmentResource;
  [RpcMethod.WorkflowsList]: WorkflowSummaryResource[];
  [RpcMethod.WorkflowsGet]: WorkflowResource;
  [RpcMethod.WorkflowsCreate]: WorkflowResource;
  [RpcMethod.WorkflowsUpdate]: WorkflowResource;
  [RpcMethod.WorkflowsDelete]: DeletedResource;
  [RpcMethod.WorkflowsStepShot]: StepShotResource;
  [RpcMethod.FoldersList]: FolderResource[];
  [RpcMethod.FoldersCreate]: FolderResource;
  [RpcMethod.FoldersUpdate]: FolderResource;
  [RpcMethod.FoldersDelete]: Record<string, never>;
  [RpcMethod.ArchiveSet]: ArchiveResource;
  [RpcMethod.WorkflowsExport]: WorkflowExportResource;
  [RpcMethod.WorkflowsDatasetGet]: DatasetResource;
  [RpcMethod.WorkflowsDatasetSet]: DatasetResource;
  [RpcMethod.RunsList]: RunSummaryResource[];
  [RpcMethod.RunsGet]: RunResource;
  [RpcMethod.RunsStart]: RunResource;
  [RpcMethod.RunsCancel]: RunResource;
  [RpcMethod.RunsEvidence]: RunEvidenceResource;
  [RpcMethod.RunsRequests]: RunRequestsResource;
  [RpcMethod.PagesInspect]: PageInspectionResource;
  /** The last reading kept for the page, or null when it was never read. */
  [RpcMethod.PagesSnapshot]: PageInspectionResource | null;
  [RpcMethod.PagesList]: PageListItemResource[];
  [RpcMethod.AiSettingsGet]: AiSettingsResource;
  [RpcMethod.AiSettingsUpdate]: AiSettingsResource;
  [RpcMethod.AiTest]: AiTestResource;
  [RpcMethod.AiDraft]: AiDraftResource;
  [RpcMethod.AiCancel]: AiCancelResource;
  [RpcMethod.RecorderStatus]: RecorderStateResource;
  [RpcMethod.RecorderStart]: RecorderStateResource;
  [RpcMethod.RecorderStop]: RecorderDraftResource;
  [RpcMethod.RecorderStepShot]: StepShotResource;
  [RpcMethod.BrowserStatus]: BrowserStateResource;
  [RpcMethod.BrowserInstall]: BrowserStateResource;
  [RpcMethod.BrowserLaunch]: BrowserStateResource;
  [RpcMethod.BrowserClose]: BrowserStateResource;
}

/** Params as the caller writes them (before defaults are applied). */
export type RpcParams<M extends RpcMethod> = z.input<(typeof rpcParamSchemas)[M]>;

/** Params after validation, as handlers receive them. */
export type RpcParsedParams<M extends RpcMethod> = z.output<(typeof rpcParamSchemas)[M]>;

export type RpcResult<M extends RpcMethod> = RpcResults[M];

export interface RpcNotificationPayloads {
  [RpcNotification.BrowserStateChanged]: BrowserStateResource;
  [RpcNotification.BrowserInstallProgress]: BrowserInstallProgressResource;
  [RpcNotification.BrowserNavigationBlocked]: BrowserNavigationBlockedResource;
  [RpcNotification.RunStateChanged]: RunSummaryResource;
  [RpcNotification.RunStepFinished]: RunStepFinishedResource;
  [RpcNotification.AiProgress]: AiProgressResource;
  [RpcNotification.RecorderStateChanged]: RecorderStateResource;
  [RpcNotification.RecorderStepAdded]: RecorderStepAddedResource;
  [RpcNotification.RecorderStepReplaced]: RecorderStepReplacedResource;
  [RpcNotification.RecorderWarning]: RecorderWarningResource;
}
