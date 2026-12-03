import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Breadcrumbs } from '../src/components/Breadcrumbs.tsx';
import { Field } from '../src/components/Field.tsx';
import { FilterMenu } from '../src/components/FilterMenu.tsx';
import { InfoTip } from '../src/components/InfoTip.tsx';
import { SearchBox } from '../src/components/SearchBox.tsx';
import i18n from '../src/i18n/index.ts';
import { matchesQuery, normalizeText } from '../src/lib/search.ts';

afterEach(cleanup);

describe('search matching', () => {
  it('ignores case and accents and needs every word', () => {
    expect(normalizeText('  Configuração ')).toBe('configuracao');
    expect(matchesQuery('config login', 'Configuração', 'Login do site')).toBe(true);
    expect(matchesQuery('config checkout', 'Configuração', 'Login do site')).toBe(false);
    expect(matchesQuery('   ', 'anything')).toBe(true);
    expect(matchesQuery('x', null, undefined)).toBe(false);
  });
});

describe('Breadcrumbs', () => {
  it('links the levels above and marks the current page', () => {
    const home = vi.fn();
    render(
      <Breadcrumbs
        items={[
          { label: 'Home', onSelect: home },
          { label: 'Projects', onSelect: vi.fn() },
          { label: 'App' },
        ]}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Home' }));
    expect(home).toHaveBeenCalledOnce();
    expect(screen.getByText('App').getAttribute('aria-current')).toBe('page');
    expect(screen.queryByRole('button', { name: 'App' })).toBeNull();
    expect(screen.getByRole('navigation', { name: i18n.t('breadcrumbs.label') })).toBeTruthy();
  });
});

describe('InfoTip', () => {
  it('is described by its bubble, stays open after a click and closes with Escape', () => {
    render(<InfoTip text="Explains the field" />);
    const button = screen.getByRole('button', { name: i18n.t('common.moreInfo') });
    const bubble = screen.getByRole('tooltip');
    expect(button.getAttribute('aria-describedby')).toBe(bubble.id);
    expect(bubble.textContent).toBe('Explains the field');
    expect(button.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(button);
    expect(button.getAttribute('aria-expanded')).toBe('true');
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(button.getAttribute('aria-expanded')).toBe('false');
  });

  it('is offered by a field without activating the control it labels', () => {
    const onChange = vi.fn();
    render(
      <Field label="Base URL" tip="Where the site lives">
        {({ id }) => <input id={id} type="checkbox" onChange={onChange} />}
      </Field>,
    );
    fireEvent.click(screen.getByRole('button', { name: /Base URL/ }));
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByRole('tooltip').textContent).toBe('Where the site lives');
  });
});

describe('SearchBox', () => {
  function Harness() {
    const [value, setValue] = useState('');
    return <SearchBox value={value} onChange={setValue} placeholder="Search things…" />;
  }

  it('clears with the button and with Escape', () => {
    render(<Harness />);
    const input = screen.getByRole('searchbox', { name: 'Search things…' }) as HTMLInputElement;
    fireEvent.change(input, { target: { value: 'abc' } });
    expect(input.value).toBe('abc');
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.clearSearch') }));
    expect(input.value).toBe('');
    fireEvent.change(input, { target: { value: 'abc' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input.value).toBe('');
    expect(screen.queryByRole('button', { name: i18n.t('common.clearSearch') })).toBeNull();
  });
});

describe('FilterMenu', () => {
  it('shows how many filters are active, clears them and closes on Escape', async () => {
    const onClear = vi.fn();
    render(
      <FilterMenu activeCount={2} onClear={onClear}>
        <span>Only mine</span>
      </FilterMenu>,
    );
    const button = screen.getByRole('button', { name: new RegExp(i18n.t('common.filters')) });
    expect(button.textContent).toContain('2');
    expect(screen.queryByText('Only mine')).toBeNull();
    fireEvent.click(button);
    expect(screen.getByText('Only mine')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: i18n.t('common.clearFilters') }));
    expect(onClear).toHaveBeenCalledOnce();
    await act(async () => {
      fireEvent.keyDown(document, { key: 'Escape' });
    });
    expect(screen.queryByText('Only mine')).toBeNull();
  });
});
