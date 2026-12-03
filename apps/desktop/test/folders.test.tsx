import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { FolderResource, WorkflowSummaryResource } from '@vibetesting/contracts';
import '../src/i18n/index.ts';
import { FolderTree } from '../src/components/FolderTree.tsx';
import { PromptDialog } from '../src/components/PromptDialog.tsx';
import {
  buildTree,
  folderLevels,
  folderOptions,
  folderPath,
  subtreeIds,
} from '../src/lib/folder-tree.ts';

afterEach(cleanup);

const stamp = '2026-01-01T00:00:00.000Z';
const folder = (id: string, name: string, parentId: string | null = null): FolderResource => ({
  id,
  projectId: 'p',
  parentId,
  name,
  createdAt: stamp,
  updatedAt: stamp,
});
const workflow = (id: string, name: string, folderId: string | null): WorkflowSummaryResource => ({
  id,
  projectId: 'p',
  environmentId: 'e',
  name,
  latestVersion: 1,
  stepCount: 2,
  folderId,
  archivedAt: null,
  createdAt: stamp,
  updatedAt: stamp,
});

const folders = [folder('b', 'Billing', 'a'), folder('a', 'Account'), folder('c', 'Cards', 'b')];
const workflows = [
  workflow('w1', 'Login', 'a'),
  workflow('w2', 'Pay', 'c'),
  workflow('w3', 'Loose', null),
];

describe('folder tree helpers', () => {
  it('groups recordings under their folders and counts the whole subtree', () => {
    const tree = buildTree(folders, workflows);
    expect(tree.workflows.map(({ name }) => name)).toEqual(['Loose']);
    const [account] = tree.roots;
    expect(account?.folder.name).toBe('Account');
    expect(account?.count).toBe(2);
    expect(account?.children[0]?.children[0]?.workflows[0]?.name).toBe('Pay');
  });

  it('puts a recording of an unknown folder at the root', () => {
    expect(buildTree([], [workflow('x', 'Orphan', 'gone')]).workflows).toHaveLength(1);
  });

  it('reports paths, subtrees, levels and the options that exclude a subtree', () => {
    expect(folderPath(folders, 'c')).toEqual(['Account', 'Billing', 'Cards']);
    expect(folderPath(folders, null)).toEqual([]);
    expect([...subtreeIds(folders, 'b')].sort()).toEqual(['b', 'c']);
    expect(folderLevels(folders, 'b')).toEqual({ depth: 2, height: 2 });
    expect(folderOptions(folders).map(({ id }) => id)).toEqual(['a', 'b', 'c']);
    expect(folderOptions(folders, 'b').map(({ id }) => id)).toEqual(['a']);
  });
});

describe('FolderTree', () => {
  const callbacks = () => ({
    environmentName: () => 'Staging',
    onSelectWorkflow: vi.fn(),
    onMoveWorkflow: vi.fn(),
    onMoveFolder: vi.fn(),
    onCreateFolder: vi.fn(),
    onRenameFolder: vi.fn(),
    onDeleteFolder: vi.fn(),
  });

  it('shows nested recordings, collapses a folder and selects a recording', () => {
    const props = callbacks();
    render(
      <FolderTree folders={folders} workflows={workflows} selectedWorkflowId="w1" {...props} />,
    );
    expect(screen.getByText('Pay')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Login/ }).getAttribute('aria-current')).toBe('true');

    fireEvent.click(screen.getByRole('button', { name: 'Collapse Account' }));
    expect(screen.queryByText('Pay')).toBeNull();
    expect(screen.getByText('Loose')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /Loose/ }));
    expect(props.onSelectWorkflow).toHaveBeenCalledWith('w3');
  });

  it('offers folder actions by name', () => {
    const props = callbacks();
    render(
      <FolderTree folders={folders} workflows={[]} selectedWorkflowId={undefined} {...props} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'New subfolder in Billing' }));
    expect(props.onCreateFolder).toHaveBeenCalledWith('b');
    fireEvent.click(screen.getByRole('button', { name: 'Delete folder Cards' }));
    expect(props.onDeleteFolder).toHaveBeenCalledWith(expect.objectContaining({ id: 'c' }));
  });

  it('moves a recording or a folder when dropped on a folder or the root', () => {
    const props = callbacks();
    const { container } = render(
      <FolderTree
        folders={folders}
        workflows={workflows}
        selectedWorkflowId={undefined}
        {...props}
      />,
    );
    const store = new Map<string, string>();
    const dataTransfer = {
      types: ['application/x-vibetesting-item'],
      setData: (type: string, value: string) => store.set(type, value),
      getData: (type: string) => store.get(type) ?? '',
      effectAllowed: '',
    };
    const type = 'application/x-vibetesting-item';

    fireEvent.dragStart(screen.getByRole('button', { name: /Loose/ }), { dataTransfer });
    const cards = screen.getByText('Cards').closest('.tree-folder')!;
    fireEvent.dragOver(cards, { dataTransfer });
    fireEvent.drop(cards, { dataTransfer });
    expect(props.onMoveWorkflow).toHaveBeenCalledWith('w3', 'c');

    store.set(type, 'folder:c');
    fireEvent.drop(container.querySelector('.tree')!, { dataTransfer });
    expect(props.onMoveFolder).toHaveBeenCalledWith('c', null);
  });
});

describe('PromptDialog', () => {
  beforeAll(() => {
    HTMLDialogElement.prototype.showModal = function showModal() {
      this.setAttribute('open', '');
    };
    HTMLDialogElement.prototype.close = function close() {
      this.removeAttribute('open');
    };
  });

  it('confirms a trimmed name, keeps the button off while empty and shows an error', () => {
    const onConfirm = vi.fn();
    render(
      <PromptDialog
        open
        title="New folder"
        label="Folder name"
        confirmLabel="Create"
        errorKey="errors.folder.name_taken"
        onConfirm={onConfirm}
        onCancel={vi.fn()}
      />,
    );
    const create = screen.getByRole('button', { name: 'Create' }) as HTMLButtonElement;
    expect(create.disabled).toBe(true);
    expect(screen.getByText(/already exists/)).toBeTruthy();
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.maxLength).toBe(120);
    fireEvent.change(input, { target: { value: '  Checkout  ' } });
    fireEvent.click(create);
    expect(onConfirm).toHaveBeenCalledWith('Checkout');
  });
});
