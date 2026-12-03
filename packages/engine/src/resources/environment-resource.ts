import type { EnvironmentResource, EnvironmentVariableResource } from '@vibetesting/contracts';
import type { EnvironmentVariable } from '@vibetesting/storage';
import type { EnvironmentWithVariables } from '../services/environment-service.ts';

export function toEnvironmentVariableResource(
  variable: EnvironmentVariable,
): EnvironmentVariableResource {
  return {
    id: variable.id,
    name: variable.name,
    isSecret: variable.isSecret,
    value: variable.isSecret ? null : variable.value,
    secretRef: variable.secretRef,
  };
}

export function toEnvironmentResource({
  environment,
  variables,
}: EnvironmentWithVariables): EnvironmentResource {
  return {
    id: environment.id,
    projectId: environment.projectId,
    name: environment.name,
    kind: environment.kind,
    baseUrl: environment.baseUrl,
    allowedDomains: [...environment.allowedDomains],
    restrictNavigation: environment.restrictNavigation,
    variables: variables.map(toEnvironmentVariableResource),
    archivedAt: environment.archivedAt,
    createdAt: environment.createdAt,
    updatedAt: environment.updatedAt,
  };
}
