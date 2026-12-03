import type { ProjectResource } from '@vibetesting/contracts';
import type { ProjectWithEnvironmentCount } from '@vibetesting/storage';

export function toProjectResource({
  project,
  environmentCount,
}: ProjectWithEnvironmentCount): ProjectResource {
  return {
    id: project.id,
    name: project.name,
    description: project.description,
    environmentCount,
    archivedAt: project.archivedAt,
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
  };
}
