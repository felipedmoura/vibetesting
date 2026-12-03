import { RpcMethod } from '@vibetesting/contracts';
import { exportPlaywrightTest, playwrightEnvironmentVariables } from '@vibetesting/execution';
import type { HandlerMap } from '../rpc/handler.ts';
import type { DatasetService } from '../services/dataset-service.ts';
import type { EnvironmentService } from '../services/environment-service.ts';
import type { WorkflowService } from '../services/workflow-service.ts';

type ExportHandlers = Pick<HandlerMap, typeof RpcMethod.WorkflowsExport>;

/** A file name that is safe on every platform. */
function fileNameFor(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .toLowerCase();
  return `${slug || 'workflow'}.spec.ts`;
}

export function createExportHandlers(
  workflows: WorkflowService,
  environments: EnvironmentService,
  datasets: DatasetService,
): ExportHandlers {
  return {
    /** @rpc workflows.export */
    [RpcMethod.WorkflowsExport]: ({ id }) => {
      const { workflow, record } = workflows.get(id);
      const { environment } = environments.getWithVariables(record.environmentId);
      const dataset = datasets.get(id);
      const input = { workflow, baseUrl: environment.baseUrl, dataset };
      return {
        result: {
          fileName: fileNameFor(workflow.name),
          content: exportPlaywrightTest(input),
          environmentVariables: playwrightEnvironmentVariables(input),
        },
      };
    },
  };
}
