import { randomUUID } from 'node:crypto';
import { demoStrings } from './strings.mjs';

export type DemoLocale = keyof typeof demoStrings;

const role = (value: string, name: string) => ({ strategy: 'role', value, name, fallbacks: [] });
const step = (fields: object) => ({ id: randomUUID(), ...fields });

/** The demo workflows, with locators and names in the language of the demo app. */
export function demoWorkflows(lang: DemoLocale) {
  const s = demoStrings[lang];
  return {
    signUp: {
      name: s.signUp,
      steps: [
        step({ type: 'navigate', url: '/' }),
        step({ type: 'assert', check: { kind: 'visible', target: role('heading', s.signUp) } }),
        step({
          type: 'fill',
          target: role('textbox', s.email),
          value: { kind: 'variable', name: 'EMAIL' },
        }),
        step({ type: 'click', target: role('button', s.create) }),
        step({ type: 'assert', check: { kind: 'url', contains: '/welcome' } }),
        step({ type: 'assert', check: { kind: 'visible', target: role('heading', s.welcome) } }),
      ],
    },
    checkout: {
      name: s.checkout,
      steps: [
        step({ type: 'navigate', url: '/checkout' }),
        step({ type: 'click', target: role('button', s.pay) }),
        step({ type: 'assert', check: { kind: 'noFailedRequests' } }),
        step({ type: 'assert', check: { kind: 'visible', target: role('heading', s.confirmed) } }),
      ],
    },
    home: {
      name: s.homeName,
      steps: [
        step({ type: 'navigate', url: '/' }),
        step({ type: 'assert', check: { kind: 'title', contains: s.signUp } }),
      ],
    },
  };
}

export const demoDataset = {
  columns: ['EMAIL'],
  rows: [['ada@example.com'], ['grace@example.com'], ['not-an-email']],
};
