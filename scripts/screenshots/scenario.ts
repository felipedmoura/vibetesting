import { RpcMethod, type RunSummaryResource } from '../../packages/contracts/src/index.ts';
import { demoDataset, demoWorkflows, type DemoLocale } from '../../examples/demo/fixture.ts';
import type { Harness } from './harness.ts';

export interface Scenario {
  projectId: string;
  environmentId: string;
  workflows: { signUp: string; checkout: string; home: string };
  names: { signUp: string; checkout: string; home: string };
}

/** Waits until every run of the workflow has finished and at least `count` exist. */
export async function waitForRuns(
  h: Harness,
  workflowId: string,
  count: number,
): Promise<RunSummaryResource[]> {
  for (let attempt = 0; attempt < 240; attempt++) {
    const runs = await h.call<RunSummaryResource[]>(RpcMethod.RunsList, { workflowId });
    if (runs.length >= count && runs.every((run) => run.finishedAt !== null)) return runs;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Runs of ${workflowId} did not finish`);
}

/**
 * A realistic project: an environment with a plain and a secret variable, three workflows, a
 * dataset and a run history that includes a pass, a batch with one failing row and a failure with
 * evidence. Everything goes through the engine, exactly like the desktop app would.
 */
export async function seedScenario(h: Harness, locale: DemoLocale): Promise<Scenario> {
  await h.call(RpcMethod.SettingsUpdate, { locale });
  const project = await h.call<{ id: string }>(RpcMethod.ProjectsCreate, { name: 'Acme' });
  const environment = await h.call<{ id: string }>(RpcMethod.EnvironmentsCreate, {
    projectId: project.id,
    name: 'Staging',
    baseUrl: h.baseUrl,
  });
  await h.call(RpcMethod.EnvironmentVariablesSet, {
    environmentId: environment.id,
    name: 'EMAIL',
    isSecret: false,
    value: 'ada@example.com',
  });
  const withSecret = await h.call<{ variables: { name: string; secretRef: string | null }[] }>(
    RpcMethod.EnvironmentVariablesSet,
    { environmentId: environment.id, name: 'PASSWORD', isSecret: true, value: null },
  );
  const ref = withSecret.variables.find((variable) => variable.name === 'PASSWORD')?.secretRef;
  if (ref) h.storeSecret(ref, 'correct horse battery staple');

  const defs = demoWorkflows(locale);
  const create = async (def: { name: string; steps: object[] }) =>
    (
      await h.call<{ id: string }>(RpcMethod.WorkflowsCreate, {
        environmentId: environment.id,
        name: def.name,
        steps: def.steps,
      })
    ).id;
  const home = await create(defs.home);
  const signUp = await create(defs.signUp);
  const checkout = await create(defs.checkout);
  await h.call(RpcMethod.WorkflowsDatasetSet, { id: signUp, ...demoDataset });

  await h.call(RpcMethod.RunsStart, { workflowId: home, headless: true });
  await waitForRuns(h, home, 1);
  await h.call(RpcMethod.RunsStart, { workflowId: checkout, headless: true });
  await waitForRuns(h, checkout, 1);
  await h.call(RpcMethod.RunsStart, { workflowId: signUp, headless: true, useDataset: true });
  await waitForRuns(h, signUp, demoDataset.rows.length);

  return {
    projectId: project.id,
    environmentId: environment.id,
    workflows: { signUp, checkout, home },
    names: { signUp: defs.signUp.name, checkout: defs.checkout.name, home: defs.home.name },
  };
}
