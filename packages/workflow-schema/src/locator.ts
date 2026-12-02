import { z } from 'zod';
import { WorkflowValidationKey as Key } from './validation.ts';

/** How an element is found. Ordered from most to least stable. */
export const LocatorStrategy = {
  Role: 'role',
  Label: 'label',
  Text: 'text',
  TestId: 'testId',
  Css: 'css',
} as const;

export type LocatorStrategy = (typeof LocatorStrategy)[keyof typeof LocatorStrategy];

const candidateFields = {
  strategy: z.enum([
    LocatorStrategy.Role,
    LocatorStrategy.Label,
    LocatorStrategy.Text,
    LocatorStrategy.TestId,
    LocatorStrategy.Css,
  ]),
  value: z.string(Key.Required).min(1, Key.Required).max(500, Key.TooLong),
  /** Accessible name; only meaningful for the `role` strategy. */
  name: z.string().max(500, Key.TooLong).optional(),
};

const nameOnlyForRole = (locator: { strategy: LocatorStrategy; name?: string | undefined }) =>
  locator.name === undefined || locator.strategy === LocatorStrategy.Role;

/** One way of finding an element. */
export const locatorCandidateSchema = z
  .strictObject(candidateFields)
  .refine(nameOnlyForRole, { message: Key.Invalid, path: ['name'] });

/** Frames a locator can sit inside (outermost first). */
export const MAX_FRAME_DEPTH = 3;

/**
 * Preferred locator plus alternatives the recorder verified, tried in order on replay.
 * When the element lives inside iframes, `frames` lists a CSS selector for each
 * iframe element, outermost first; the candidates then apply inside the last one.
 */
export const locatorSchema = z
  .strictObject({
    ...candidateFields,
    fallbacks: z.array(locatorCandidateSchema).max(5, Key.TooMany).default([]),
    frames: z
      .array(z.string(Key.Required).min(1, Key.Required).max(500, Key.TooLong))
      .max(MAX_FRAME_DEPTH, Key.TooMany)
      .optional(),
  })
  .refine(nameOnlyForRole, { message: Key.Invalid, path: ['name'] });

export type LocatorCandidate = z.infer<typeof locatorCandidateSchema>;
export type Locator = z.infer<typeof locatorSchema>;

/** CSS locators break easily with markup changes; the UI warns about them. */
export function isFragileLocator(locator: LocatorCandidate): boolean {
  return locator.strategy === LocatorStrategy.Css;
}

/** The preferred candidate first, then the backups, in order. */
export function locatorCandidates(locator: Locator): LocatorCandidate[] {
  const preferred: LocatorCandidate = {
    strategy: locator.strategy,
    value: locator.value,
    ...(locator.name === undefined ? {} : { name: locator.name }),
  };
  return [preferred, ...locator.fallbacks];
}

/**
 * A locator made of `candidates` (the first is preferred), inside the same frames as
 * `like`. Candidates beyond what the schema allows as backups are dropped.
 */
export function locatorFrom(like: Locator, candidates: readonly LocatorCandidate[]): Locator {
  const [first, ...rest] = candidates;
  if (!first) return like;
  return {
    ...first,
    fallbacks: rest.slice(0, MAX_BACKUPS),
    ...(like.frames && like.frames.length > 0 ? { frames: like.frames } : {}),
  };
}

/** Backups a locator can hold. */
export const MAX_BACKUPS = 5;
