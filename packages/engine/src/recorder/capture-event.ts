import { z } from 'zod';
import { locatorCandidateSchema } from '@vibetesting/workflow-schema';

/**
 * Payload sent by the capture script. The recorded page is untrusted, so every
 * event is validated strictly before it can become a step.
 */
const tokenSchema = z.string().regex(/^vt[a-z0-9]{1,16}$/);
/** `unique` is the page's own count at event time, used when the page navigated away. */
const candidatesSchema = z
  .array(z.strictObject({ locator: locatorCandidateSchema, unique: z.boolean() }))
  .min(1)
  .max(8);

export const captureEventSchema = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('click'),
    token: tokenSchema,
    candidates: candidatesSchema,
    doubleClick: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('fill'),
    token: tokenSchema,
    candidates: candidatesSchema,
    value: z.string().max(5000),
    isPassword: z.boolean(),
  }),
  z.strictObject({
    kind: z.literal('select'),
    token: tokenSchema,
    candidates: candidatesSchema,
    value: z.string().max(500),
    label: z.string().max(500),
  }),
  z.strictObject({
    kind: z.literal('check'),
    token: tokenSchema,
    candidates: candidatesSchema,
    checked: z.boolean(),
  }),
  z.strictObject({ kind: z.literal('press'), key: z.enum(['Enter', 'Escape']) }),
]);

export type CaptureEvent = z.infer<typeof captureEventSchema>;
