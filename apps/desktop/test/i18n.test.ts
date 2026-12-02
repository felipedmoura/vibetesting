import { describe, expect, it } from 'vitest';
import {
  BrowserStatus,
  ErrorCode,
  ValidationKey,
  WorkflowValidationKey,
  browserStatusLabel,
  environmentKindLabel,
  environmentKinds,
  RecorderWarning,
  RunErrorKey,
  runStatuses,
  runStatusLabel,
  runStepStatuses,
  runStepStatusLabel,
  recorderWarningLabel,
  locales,
} from '@vibetesting/contracts';
import { Section } from '../src/app/navigation.ts';
import { resources } from '../src/i18n/index.ts';

type Tree = { [key: string]: string | Tree };

function flatten(tree: Tree, prefix = ''): Map<string, string> {
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof value === 'string') entries.set(path, value);
    else for (const [child, text] of flatten(value, path)) entries.set(child, text);
  }
  return entries;
}

/** Plural forms differ per language (fr has `_many`); compare their base key. */
function baseKeys(entries: Map<string, string>): Set<string> {
  return new Set(
    [...entries.keys()].map((key) => key.replace(/_(zero|one|two|few|many|other)$/, '')),
  );
}

const flattened = Object.fromEntries(
  Object.entries(resources).map(([locale, tree]) => [locale, flatten(tree as Tree)]),
);
const english = flattened.en!;

describe('translations', () => {
  it('ship all four supported locales', () => {
    expect(Object.keys(resources).sort()).toEqual([...locales].sort());
  });

  it.each(locales.filter((locale) => locale !== 'en'))(
    '%s defines exactly the English keys',
    (locale) => {
      expect([...baseKeys(flattened[locale]!)].sort()).toEqual([...baseKeys(english)].sort());
    },
  );

  it.each(locales)('%s has no empty strings and keeps every placeholder', (locale) => {
    for (const [key, text] of flattened[locale]!) {
      expect(text.trim(), key).not.toBe('');
      const englishText = english.get(key) ?? english.get(key.replace(/_many$/, '_other')) ?? '';
      const placeholders = (value: string) =>
        [...value.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]).sort();
      expect(placeholders(text), key).toEqual(placeholders(englishText));
    }
  });

  it('cover every error code, validation key and enum label', () => {
    const required = [
      ...Object.values(ErrorCode),
      ...Object.values(RunErrorKey),
      ...Object.values(ValidationKey),
      ...Object.values(WorkflowValidationKey),
      ...Object.values(BrowserStatus).map(browserStatusLabel),
      ...environmentKinds.map(environmentKindLabel),
      ...Object.values(RecorderWarning).map(recorderWarningLabel),
      ...runStatuses.map(runStatusLabel),
      ...runStepStatuses.map(runStepStatusLabel),
      ...Object.values(Section).map((section) => `nav.${section}`),
      ...locales.map((locale) => `languages.${locale}`),
    ];
    for (const key of required) {
      expect(english.has(key), key).toBe(true);
    }
  });
});
