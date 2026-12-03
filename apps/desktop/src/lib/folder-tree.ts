import type { FolderResource, WorkflowSummaryResource } from '@vibetesting/contracts';

export interface FolderNode {
  folder: FolderResource;
  children: FolderNode[];
  workflows: WorkflowSummaryResource[];
  /** Recordings in this folder and every folder below it. */
  count: number;
}

export interface FolderTree {
  roots: FolderNode[];
  /** Recordings that are in no folder. */
  workflows: WorkflowSummaryResource[];
}

const byName = (a: { name: string }, b: { name: string }) =>
  a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });

/** Groups recordings under their folders; a recording whose folder is unknown goes to the root. */
export function buildTree(
  folders: readonly FolderResource[],
  workflows: readonly WorkflowSummaryResource[],
): FolderTree {
  const nodes = new Map<string, FolderNode>(
    folders.map((folder) => [folder.id, { folder, children: [], workflows: [], count: 0 }]),
  );
  const roots: FolderNode[] = [];
  for (const node of nodes.values()) {
    const parent = node.folder.parentId === null ? undefined : nodes.get(node.folder.parentId);
    (parent ? parent.children : roots).push(node);
  }
  const rootWorkflows: WorkflowSummaryResource[] = [];
  for (const workflow of workflows) {
    const node = workflow.folderId === null ? undefined : nodes.get(workflow.folderId);
    (node ? node.workflows : rootWorkflows).push(workflow);
  }
  const finish = (node: FolderNode): number => {
    node.children.sort((a, b) => byName(a.folder, b.folder));
    node.workflows.sort(byName);
    node.count =
      node.workflows.length + node.children.reduce((sum, child) => sum + finish(child), 0);
    return node.count;
  };
  roots.sort((a, b) => byName(a.folder, b.folder));
  roots.forEach(finish);
  rootWorkflows.sort(byName);
  return { roots, workflows: rootWorkflows };
}

/** Names from the top folder down to the folder `id` (empty for the root). */
export function folderPath(folders: readonly FolderResource[], id: string | null): string[] {
  const byId = new Map(folders.map((folder) => [folder.id, folder]));
  const path: string[] = [];
  let current = id === null ? undefined : byId.get(id);
  while (current && path.length < 20) {
    path.unshift(current.name);
    current = current.parentId === null ? undefined : byId.get(current.parentId);
  }
  return path;
}

/** Ids of a folder and everything below it. */
export function subtreeIds(folders: readonly FolderResource[], id: string): Set<string> {
  const ids = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const folder of folders) {
      if (folder.parentId !== null && ids.has(folder.parentId) && !ids.has(folder.id)) {
        ids.add(folder.id);
        grew = true;
      }
    }
  }
  return ids;
}

export interface FolderOption {
  id: string;
  /** Indented name for a select. */
  label: string;
  depth: number;
}

/** Every folder in tree order, optionally without one folder and what is inside it. */
export function folderOptions(
  folders: readonly FolderResource[],
  excludeId?: string,
): FolderOption[] {
  const skipped = excludeId === undefined ? new Set<string>() : subtreeIds(folders, excludeId);
  const { roots } = buildTree(folders, []);
  const result: FolderOption[] = [];
  const visit = (node: FolderNode, depth: number) => {
    if (skipped.has(node.folder.id)) return;
    result.push({
      id: node.folder.id,
      label: `${'\u00a0\u00a0'.repeat(depth)}${node.folder.name}`,
      depth,
    });
    node.children.forEach((child) => visit(child, depth + 1));
  };
  roots.forEach((node) => visit(node, 0));
  return result;
}

/** Levels of the folder `id` (1 at the root) and of the deepest folder below it. */
export function folderLevels(
  folders: readonly FolderResource[],
  id: string,
): { depth: number; height: number } {
  const depth = folderPath(folders, id).length;
  const height = (folderId: string): number =>
    1 +
    Math.max(
      0,
      ...folders.filter(({ parentId }) => parentId === folderId).map((child) => height(child.id)),
    );
  return { depth, height: height(id) };
}
