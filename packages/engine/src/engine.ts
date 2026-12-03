import {
  AuditLogRepository,
  type Database,
  EnvironmentRepository,
  EnvironmentVariableRepository,
  WorkflowDatasetRepository,
  PageSnapshotRepository,
  ProjectRepository,
  SettingsRepository,
  WorkflowFolderRepository,
  WorkflowRepository,
  WorkflowRunRepository,
  WorkflowVersionRepository,
} from '@vibetesting/storage';
import { registerAuditListener } from './audit/audit-listener.ts';
import { systemClock, type Clock } from './clock.ts';
import { EventBus } from './events/event-bus.ts';
import { createAiHandlers } from './handlers/ai-handlers.ts';
import { createBrowserHandlers } from './handlers/browser-handlers.ts';
import { createArchiveHandlers } from './handlers/archive-handlers.ts';
import { createFolderHandlers } from './handlers/folder-handlers.ts';
import { createDatasetHandlers } from './handlers/dataset-handlers.ts';
import { createExportHandlers } from './handlers/export-handlers.ts';
import { createEnvironmentHandlers } from './handlers/environment-handlers.ts';
import { createPageHandlers } from './handlers/page-handlers.ts';
import { createRecorderHandlers } from './handlers/recorder-handlers.ts';
import { createRunHandlers } from './handlers/run-handlers.ts';
import { createProjectHandlers } from './handlers/project-handlers.ts';
import { createSystemHandlers } from './handlers/system-handlers.ts';
import { createWorkflowHandlers } from './handlers/workflow-handlers.ts';
import type { Logger } from './logger.ts';
import { RpcDispatcher } from './rpc/dispatcher.ts';
import type { Notifier } from './rpc/notifier.ts';
import { unavailableShell, type ShellClient } from './rpc/shell-client.ts';
import {
  AiBuilderService,
  defaultProviderFactory,
  type ProviderFactory,
} from './services/ai-builder-service.ts';
import { AiSettingsService } from './services/ai-settings-service.ts';
import { BrowserService, type BrowserServiceOptions } from './services/browser-service.ts';
import { ArchiveService } from './services/archive-service.ts';
import { FolderService } from './services/folder-service.ts';
import { DatasetService } from './services/dataset-service.ts';
import { EnvironmentService } from './services/environment-service.ts';
import { PageInspectorService } from './services/page-inspector-service.ts';
import { StepShotStore } from './services/step-shot-store.ts';
import { ProjectService } from './services/project-service.ts';
import { RecorderService } from './services/recorder-service.ts';
import { RunService } from './services/run-service.ts';
import { SettingsService } from './services/settings-service.ts';
import { WorkflowService } from './services/workflow-service.ts';

export interface EngineDependencies {
  database: Database;
  notifier: Notifier;
  logger: Logger;
  browser: BrowserServiceOptions;
  /** App data directory (screenshots of failed steps live here). */
  dataDir: string;
  /** Channel to the desktop shell; absent in tests that do not need secrets. */
  shell?: ShellClient;
  /** Per-step timeout of a run. */
  stepTimeoutMs?: number;
  clock?: Clock;
  /** Builds the AI client; tests pass a scripted one. */
  aiProviderFactory?: ProviderFactory;
}

export interface Engine {
  dispatcher: RpcDispatcher;
  events: EventBus;
  services: {
    projects: ProjectService;
    environments: EnvironmentService;
    workflows: WorkflowService;
    recorder: RecorderService;
    pages: PageInspectorService;
    runs: RunService;
    settings: SettingsService;
    browser: BrowserService;
  };
  shutdown(): Promise<void>;
}

/** Composition root: wires repositories, services, listeners and handlers. */
export function createEngine({
  database,
  notifier,
  logger,
  browser: browserOptions,
  dataDir,
  shell = unavailableShell,
  stepTimeoutMs = 10_000,
  clock = systemClock,
  aiProviderFactory = defaultProviderFactory,
}: EngineDependencies): Engine {
  const events = new EventBus();
  registerAuditListener(events, new AuditLogRepository(database), clock);

  const projectRepository = new ProjectRepository(database);
  const variableRepository = new EnvironmentVariableRepository(database);

  const environments = new EnvironmentService(
    database,
    projectRepository,
    new EnvironmentRepository(database),
    variableRepository,
    events,
    clock,
  );
  const projects = new ProjectService(
    database,
    projectRepository,
    variableRepository,
    environments,
    events,
    clock,
  );
  const workflows = new WorkflowService(
    database,
    projectRepository,
    environments,
    new WorkflowRepository(database),
    new WorkflowFolderRepository(database),
    new WorkflowVersionRepository(database),
    events,
    clock,
  );
  const folders = new FolderService(
    database,
    projectRepository,
    new WorkflowFolderRepository(database),
    new WorkflowRepository(database),
    events,
    clock,
  );
  const settings = new SettingsService(database, new SettingsRepository(database), events);
  const browser = new BrowserService(
    browserOptions,
    database,
    environments,
    events,
    notifier,
    logger,
    clock,
  );

  const shots = new StepShotStore(dataDir);
  shots.clearRecordings();
  // Deleting a workflow, environment or project removes its workflows; their screenshots go too.
  // Deferred so it runs after the deleting transaction committed.
  const workflowRepository = new WorkflowRepository(database);
  const sweepShots = () =>
    queueMicrotask(() => shots.removeOrphanWorkflows(new Set(workflowRepository.listIds())));
  events.on('WorkflowDeleted', sweepShots);
  events.on('EnvironmentDeleted', sweepShots);
  events.on('ProjectDeleted', sweepShots);
  sweepShots();

  const archive = new ArchiveService(
    database,
    projectRepository,
    new EnvironmentRepository(database),
    workflowRepository,
    events,
    clock,
  );

  const recorder = new RecorderService(
    database,
    browser,
    environments,
    events,
    notifier,
    logger,
    shots,
    archive,
  );

  const pages = new PageInspectorService(
    browser,
    environments,
    new PageSnapshotRepository(database),
    clock,
    logger,
  );

  const datasets = new DatasetService(
    database,
    workflows,
    new WorkflowDatasetRepository(database),
    events,
    clock,
  );

  const runs = new RunService(
    { dataDir, stepTimeoutMs },
    database,
    workflows,
    environments,
    new WorkflowRunRepository(database),
    browser,
    pages,
    datasets,
    archive,
    shell,
    events,
    notifier,
    logger,
    clock,
  );

  const aiSettings = new AiSettingsService(database, new SettingsRepository(database), events);
  const aiBuilder = new AiBuilderService(
    aiSettings,
    environments,
    pages,
    shell,
    events,
    notifier,
    logger,
    aiProviderFactory,
  );

  const dispatcher = new RpcDispatcher(
    {
      ...createSystemHandlers(settings),
      ...createProjectHandlers(projects),
      ...createEnvironmentHandlers(environments),
      ...createWorkflowHandlers(workflows, shots),
      ...createFolderHandlers(folders),
      ...createArchiveHandlers(archive),
      ...createDatasetHandlers(datasets),
      ...createExportHandlers(workflows, environments, datasets),
      ...createRunHandlers(runs),
      ...createPageHandlers(pages),
      ...createRecorderHandlers(recorder, shots),
      ...createAiHandlers(aiSettings, aiBuilder),
      ...createBrowserHandlers(browser),
    },
    logger,
  );

  return {
    dispatcher,
    events,
    services: { projects, environments, workflows, recorder, pages, runs, settings, browser },
    shutdown: async () => {
      await runs.shutdown();
      await browser.shutdown();
    },
  };
}
