import {
  ErrorCode,
  MAX_FOLDER_DEPTH,
  type CreateFolderData,
  type UpdateFolderData,
} from '@vibetesting/contracts';
import type {
  Database,
  ProjectRepository,
  WorkflowFolder,
  WorkflowFolderRepository,
  WorkflowRepository,
} from '@vibetesting/storage';
import { newId, type Clock } from '../clock.ts';
import { EngineError } from '../errors.ts';
import type { EventBus } from '../events/event-bus.ts';

/** Folders that group a project's recordings, nested up to MAX_FOLDER_DEPTH levels. */
export class FolderService {
  constructor(
    private readonly database: Database,
    private readonly projects: ProjectRepository,
    private readonly folders: WorkflowFolderRepository,
    private readonly workflows: WorkflowRepository,
    private readonly events: EventBus,
    private readonly clock: Clock,
  ) {}

  list(projectId: string): WorkflowFolder[] {
    if (!this.projects.findById(projectId)) {
      throw EngineError.notFound(ErrorCode.ProjectNotFound, 'Project', projectId);
    }
    return this.folders.listByProject(projectId);
  }

  create(data: CreateFolderData): WorkflowFolder {
    return this.database.transaction(() => {
      const all = this.list(data.projectId);
      if (data.parentId !== null) {
        const parent = this.require(data.parentId);
        if (parent.projectId !== data.projectId) {
          throw new EngineError(ErrorCode.FolderOtherProject, 'The parent is in another project');
        }
        if (depthOf(all, parent.id) + 1 > MAX_FOLDER_DEPTH) {
          throw new EngineError(ErrorCode.FolderTooDeep, 'Folders nest too deeply');
        }
      }
      this.assertNameFree(all, data.parentId, data.name);
      const now = this.clock.now();
      const folder: WorkflowFolder = {
        id: newId(),
        projectId: data.projectId,
        parentId: data.parentId,
        name: data.name,
        createdAt: now,
        updatedAt: now,
      };
      this.folders.insert(folder);
      this.events.dispatch({ type: 'FolderChanged', change: 'created', folder });
      return folder;
    });
  }

  update(data: UpdateFolderData): WorkflowFolder {
    return this.database.transaction(() => {
      let folder = this.require(data.id);
      const all = this.folders.listByProject(folder.projectId);

      if (data.name !== undefined && data.name !== folder.name) {
        this.assertNameFree(all, folder.parentId, data.name, folder.id);
        const updatedAt = this.clock.now();
        this.folders.update(folder.id, { name: data.name }, updatedAt);
        this.events.dispatch({
          type: 'FolderChanged',
          change: 'renamed',
          folder: { ...folder, name: data.name, updatedAt },
          oldValue: folder.name,
          newValue: data.name,
        });
        folder = { ...folder, name: data.name, updatedAt };
      }

      if (data.parentId !== undefined && data.parentId !== folder.parentId) {
        if (data.parentId !== null) {
          const parent = this.require(data.parentId);
          if (parent.projectId !== folder.projectId) {
            throw new EngineError(ErrorCode.FolderOtherProject, 'The parent is in another project');
          }
          // A folder cannot go inside itself or one of its own sub-folders.
          if (data.parentId === folder.id || descendantsOf(all, folder.id).has(data.parentId)) {
            throw new EngineError(ErrorCode.FolderCycle, 'A folder cannot move into itself');
          }
          if (depthOf(all, parent.id) + heightOf(all, folder.id) > MAX_FOLDER_DEPTH) {
            throw new EngineError(ErrorCode.FolderTooDeep, 'Folders nest too deeply');
          }
        }
        this.assertNameFree(all, data.parentId, folder.name, folder.id);
        const updatedAt = this.clock.now();
        this.folders.update(folder.id, { parentId: data.parentId }, updatedAt);
        this.events.dispatch({
          type: 'FolderChanged',
          change: 'moved',
          folder: { ...folder, parentId: data.parentId, updatedAt },
          oldValue: folder.parentId,
          newValue: data.parentId,
        });
        folder = { ...folder, parentId: data.parentId, updatedAt };
      }
      return folder;
    });
  }

  /** Deleting a folder keeps what is inside: sub-folders and recordings go up one level. */
  delete(id: string): void {
    this.database.transaction(() => {
      const folder = this.require(id);
      const siblings = this.folders.listByProject(folder.projectId);
      // Names must stay unique where the contents land.
      for (const child of siblings.filter(({ parentId }) => parentId === id)) {
        this.assertNameFree(siblings, folder.parentId, child.name, child.id);
      }
      this.folders.moveChildren(id, folder.parentId);
      this.workflows.moveFolderContents(id, folder.parentId);
      this.folders.delete(id);
      this.events.dispatch({ type: 'FolderChanged', change: 'deleted', folder });
    });
  }

  private require(id: string): WorkflowFolder {
    const folder = this.folders.findById(id);
    if (!folder) throw EngineError.notFound(ErrorCode.FolderNotFound, 'Folder', id);
    return folder;
  }

  private assertNameFree(
    all: readonly WorkflowFolder[],
    parentId: string | null,
    name: string,
    ignoreId?: string,
  ): void {
    const wanted = name.toLowerCase();
    if (
      all.some(
        (other) =>
          other.id !== ignoreId &&
          other.parentId === parentId &&
          other.name.toLowerCase() === wanted,
      )
    ) {
      throw new EngineError(ErrorCode.FolderNameTaken, `Folder name "${name}" in use`);
    }
  }
}

/** Level of a folder: 1 at the root. */
function depthOf(all: readonly WorkflowFolder[], id: string): number {
  let depth = 0;
  let current: string | null = id;
  const byId = new Map(all.map((folder) => [folder.id, folder]));
  while (current !== null && depth <= MAX_FOLDER_DEPTH + 1) {
    depth += 1;
    current = byId.get(current)?.parentId ?? null;
  }
  return depth;
}

/** Levels of the subtree rooted at a folder, itself included. */
function heightOf(all: readonly WorkflowFolder[], id: string): number {
  const children = all.filter(({ parentId }) => parentId === id);
  return 1 + Math.max(0, ...children.map((child) => heightOf(all, child.id)));
}

function descendantsOf(all: readonly WorkflowFolder[], id: string): Set<string> {
  const found = new Set<string>();
  const visit = (parent: string) => {
    for (const child of all.filter(({ parentId }) => parentId === parent)) {
      found.add(child.id);
      visit(child.id);
    }
  };
  visit(id);
  return found;
}
