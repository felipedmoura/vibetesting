import { act, cleanup, render, screen } from '@testing-library/react';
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
    expect(screen.getByRole('button', { name: /Automations/ })).toHaveProperty('disabled', true);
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
