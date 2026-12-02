import { RpcMethod } from '@vibetesting/contracts';
import { toEnvironmentResource } from '../resources/environment-resource.ts';
import type { HandlerMap } from '../rpc/handler.ts';
import type { EnvironmentService } from '../services/environment-service.ts';

type EnvironmentHandlers = Pick<
  HandlerMap,
  | typeof RpcMethod.EnvironmentsList
  | typeof RpcMethod.EnvironmentsCreate
  | typeof RpcMethod.EnvironmentsUpdate
  | typeof RpcMethod.EnvironmentsDelete
  | typeof RpcMethod.EnvironmentVariablesSet
  | typeof RpcMethod.EnvironmentVariablesDelete
>;

export function createEnvironmentHandlers(environments: EnvironmentService): EnvironmentHandlers {
  const resourceOf = (id: string) => toEnvironmentResource(environments.getWithVariables(id));

  return {
    /** @rpc environments.list */
    [RpcMethod.EnvironmentsList]: ({ projectId }) => ({
      result: environments.listByProject(projectId).map(toEnvironmentResource),
    }),

    /** @rpc environments.create */
    [RpcMethod.EnvironmentsCreate]: (params) => ({
      result: resourceOf(environments.create(params).id),
    }),

    /** @rpc environments.update */
    [RpcMethod.EnvironmentsUpdate]: (params) => {
      environments.update(environments.get(params.id), params);
      return { result: resourceOf(params.id) };
    },

    /** @rpc environments.delete */
    [RpcMethod.EnvironmentsDelete]: ({ id }) => {
      const { value, releasedSecretRefs } = environments.delete(environments.get(id));
      return { result: { id: value.id }, releasedSecretRefs };
    },

    /** @rpc environments.variables.set */
    [RpcMethod.EnvironmentVariablesSet]: (params) => {
      const { value, releasedSecretRefs } = environments.setVariable(params);
      return { result: resourceOf(value.environmentId), releasedSecretRefs };
    },

    /** @rpc environments.variables.delete */
    [RpcMethod.EnvironmentVariablesDelete]: ({ id }) => {
      const { value, releasedSecretRefs } = environments.deleteVariable(id);
      return { result: resourceOf(value.environmentId), releasedSecretRefs };
    },
  };
}
