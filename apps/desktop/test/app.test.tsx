import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { App } from '../src/app/App.tsx';
import i18n from '../src/i18n/index.ts';

afterEach(cleanup);

describe('App shell outside the desktop runtime', () => {
  it('explains that the desktop app is required instead of showing fake data', async () => {
    await act(async () => {
      render(<App />);
    });

    expect(screen.getByRole('alert').textContent).toBe(i18n.t('engine.browserOnly'));
    expect(screen.getByRole('button', { name: /Dashboard/ }).getAttribute('aria-current')).toBe(
      'page',
    );
    // Sections that do not exist yet are not offered.
    expect(screen.queryByRole('button', { name: /Automations/ })).toBeNull();
  });

  it('collapses the menu to icons and remembers the choice', async () => {
    localStorage.removeItem('rail');
    await act(async () => {
      render(<App />);
    });
    fireEvent.click(screen.getByRole('button', { name: i18n.t('nav.collapse') }));
    expect(localStorage.getItem('rail')).toBe('collapsed');
    // Still reachable by name once only the icon is visible.
    expect(screen.getByRole('button', { name: 'Projects' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: i18n.t('nav.expand') }));
    expect(localStorage.getItem('rail')).toBe('expanded');
  });

  it('switches language', async () => {
    await act(async () => {
      render(<App />);
      await i18n.changeLanguage('pt');
    });
    expect(screen.getByRole('button', { name: /Projetos/ })).toBeTruthy();
    await act(() => i18n.changeLanguage('en'));
  });
});
