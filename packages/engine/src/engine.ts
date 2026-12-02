import {
  AuditLogRepository,
  type Database,
  EnvironmentRepository,
  EnvironmentVariableRepository,
  ProjectRepository,
  SettingsRepository,
} from '@vibetesting/storage';
import { registerAuditListener } from './audit/audit-listener.ts';
import { systemClock, type Clock } from './clock.ts';
import { EventBus } from './events/event-bus.ts';
import { createBrowserHandlers } from './handlers/browser-handlers.ts';
import { createEnvironmentHandlers } from './handlers/environment-handlers.ts';
import { createProjectHandlers } from './handlers/project-handlers.ts';
import { createSystemHandlers } from './handlers/system-handlers.ts';
import type { Logger } from './logger.ts';
import { RpcDispatcher } from './rpc/dispatcher.ts';
import type { Notifier } from './rpc/notifier.ts';
import { BrowserService, type BrowserServiceOptions } from './services/browser-service.ts';
import { EnvironmentService } from './services/environment-service.ts';
import { ProjectService } from './services/project-service.ts';
import { SettingsService } from './services/settings-service.ts';

export interface EngineDependencies {
  database: Database;
  notifier: Notifier;
  logger: Logger;
  browser: BrowserServiceOptions;
  clock?: Clock;
}

export interface Engine {
  dispatcher: RpcDispatcher;
  events: EventBus;
  services: {
    projects: ProjectService;
    environments: EnvironmentService;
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
  clock = systemClock,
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

  const dispatcher = new RpcDispatcher(
    {
      ...createSystemHandlers(settings),
      ...createProjectHandlers(projects),
      ...createEnvironmentHandlers(environments),
      ...createBrowserHandlers(browser),
    },
    logger,
  );

  return {
    dispatcher,
    events,
    services: { projects, environments, settings, browser },
    shutdown: () => browser.shutdown(),
  };
}
