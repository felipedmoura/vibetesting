import { RpcMethod } from '@vibetesting/contracts';
import { toProjectResource } from '../resources/project-resource.ts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { ProjectService } from '../services/project-service.ts';

type ProjectHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.ProjectsList
  | typeof RpcMethod.ProjectsGet
  | typeof RpcMethod.ProjectsCreate
  | typeof RpcMethod.ProjectsUpdate
  | typeof RpcMethod.ProjectsDelete
>;

export function createProjectHandlers(projects: ProjectService): ProjectHandlers {
  return {
    /** @rpc projects.list */
    [RpcMethod.ProjectsList]: () => ({ result: projects.list().map(toProjectResource) }),

    /** @rpc projects.get */
    [RpcMethod.ProjectsGet]: ({ id }) => ({
      result: toProjectResource(projects.getWithEnvironmentCount(id)),
    }),

    /** @rpc projects.create */
    [RpcMethod.ProjectsCreate]: (params) => {
      const project = projects.create(params);
      return { result: toProjectResource(projects.getWithEnvironmentCount(project.id)) };
    },

    /** @rpc projects.update */
    [RpcMethod.ProjectsUpdate]: (params) => {
      projects.update(projects.get(params.id), params);
      return { result: toProjectResource(projects.getWithEnvironmentCount(params.id)) };
    },

    /** @rpc projects.delete */
    [RpcMethod.ProjectsDelete]: ({ id }) => {
      const { value, releasedSecretRefs } = projects.delete(projects.get(id));
      return { result: { id: value.id }, releasedSecretRefs };
    },
  };
}
