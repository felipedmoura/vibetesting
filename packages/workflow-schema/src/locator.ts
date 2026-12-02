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

/** Preferred locator plus alternatives the recorder verified, tried in order on replay. */
export const locatorSchema = z
  .strictObject({
    ...candidateFields,
    fallbacks: z.array(locatorCandidateSchema).max(5, Key.TooMany).default([]),
  })
  .refine(nameOnlyForRole, { message: Key.Invalid, path: ['name'] });

export type LocatorCandidate = z.infer<typeof locatorCandidateSchema>;
export type Locator = z.infer<typeof locatorSchema>;

/** CSS locators break easily with markup changes; the UI warns about them. */
export function isFragileLocator(locator: LocatorCandidate): boolean {
  return locator.strategy === LocatorStrategy.Css;
}
