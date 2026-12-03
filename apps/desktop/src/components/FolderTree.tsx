import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { FolderResource, WorkflowSummaryResource } from '@vibetesting/contracts';
import { buildTree, type FolderNode } from '../lib/folder-tree.ts';

const DRAG_TYPE = 'application/x-vibetesting-item';

interface FolderTreeProps {
  folders: readonly FolderResource[];
  workflows: readonly WorkflowSummaryResource[];
  selectedWorkflowId: string | undefined;
  /** Name of the environment of a recording, shown as a hint. */
  environmentName: (environmentId: string) => string;
  onSelectWorkflow: (id: string) => void;
  onMoveWorkflow: (workflowId: string, folderId: string | null) => void;
  onMoveFolder: (folderId: string, parentId: string | null) => void;
  onCreateFolder: (parentId: string | null) => void;
  onRenameFolder: (folder: FolderResource) => void;
  onDeleteFolder: (folder: FolderResource) => void;
}

/** Folders and recordings as a tree; items can be dragged onto a folder or the project root. */
export function FolderTree(props: FolderTreeProps) {
  const { t } = useTranslation();
  const { roots, workflows: rootWorkflows } = buildTree(props.folders, props.workflows);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(new Set());
  const [dropTarget, setDropTarget] = useState<string | null | undefined>();

  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  /** Drop zone handlers; `target` null is the project root. */
  const zone = (target: string | null) => ({
    onDragOver: (event: React.DragEvent) => {
      if (!event.dataTransfer.types.includes(DRAG_TYPE)) return;
      event.preventDefault();
      event.stopPropagation();
      setDropTarget(target);
    },
    onDragLeave: () => setDropTarget(undefined),
    onDrop: (event: React.DragEvent) => {
      const raw = event.dataTransfer.getData(DRAG_TYPE);
      setDropTarget(undefined);
      if (!raw) return;
      event.preventDefault();
      event.stopPropagation();
      const [kind, id] = raw.split(':');
      if (!id) return;
      if (kind === 'workflow') props.onMoveWorkflow(id, target);
      if (kind === 'folder' && id !== target) props.onMoveFolder(id, target);
    },
  });

  const drag = (kind: 'workflow' | 'folder', id: string) => ({
    draggable: true,
    onDragStart: (event: React.DragEvent) => {
      event.dataTransfer.setData(DRAG_TYPE, `${kind}:${id}`);
      event.dataTransfer.effectAllowed = 'move';
    },
    onDragEnd: () => setDropTarget(undefined),
  });

  function workflowRow(workflow: WorkflowSummaryResource) {
    return (
      <li key={workflow.id}>
        <button
          type="button"
          className="tree-row tree-workflow"
          data-archived={workflow.archivedAt !== null}
          aria-current={workflow.id === props.selectedWorkflowId}
          title={props.environmentName(workflow.environmentId)}
          onClick={() => props.onSelectWorkflow(workflow.id)}
          {...drag('workflow', workflow.id)}
        >
          <span className="tree-name">{workflow.name}</span>
          {workflow.archivedAt ? (
            <span className="tag tag-archived">{t('common.archived')}</span>
          ) : null}
          <span className="faint">{t('workflows.stepCount', { count: workflow.stepCount })}</span>
        </button>
      </li>
    );
  }

  function folderRow(node: FolderNode) {
    const open = !collapsed.has(node.folder.id);
    return (
      <li key={node.folder.id}>
        <div
          className="tree-row tree-folder"
          data-drop={dropTarget === node.folder.id || undefined}
          {...drag('folder', node.folder.id)}
          {...zone(node.folder.id)}
        >
          <button
            type="button"
            className="tree-toggle"
            aria-expanded={open}
            aria-label={t(open ? 'folders.collapse' : 'folders.expand', {
              name: node.folder.name,
            })}
            onClick={() => toggle(node.folder.id)}
          >
            {open ? '▾' : '▸'}
          </button>
          <span className="tree-name">{node.folder.name}</span>
          <span className="faint">{node.count}</span>
          <span className="tree-actions">
            <button
              type="button"
              className="button button-ghost button-small"
              title={t('folders.newSub')}
              aria-label={t('folders.newSubIn', { name: node.folder.name })}
              onClick={() => props.onCreateFolder(node.folder.id)}
            >
              +
            </button>
            <button
              type="button"
              className="button button-ghost button-small"
              title={t('folders.rename')}
              aria-label={t('folders.renameNamed', { name: node.folder.name })}
              onClick={() => props.onRenameFolder(node.folder)}
            >
              ✎
            </button>
            <button
              type="button"
              className="button button-ghost button-small"
              title={t('common.delete')}
              aria-label={t('folders.deleteNamed', { name: node.folder.name })}
              onClick={() => props.onDeleteFolder(node.folder)}
            >
              ×
            </button>
          </span>
        </div>
        {open ? (
          <ul className="tree-children">
            {node.children.map(folderRow)}
            {node.workflows.map(workflowRow)}
          </ul>
        ) : null}
      </li>
    );
  }

  return (
    <div className="tree" data-drop={dropTarget === null || undefined} {...zone(null)}>
      <ul>
        {roots.map(folderRow)}
        {rootWorkflows.map(workflowRow)}
      </ul>
    </div>
  );
}
