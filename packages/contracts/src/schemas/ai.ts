import { z } from 'zod';
import { stepSchema, type Step } from '@vibetesting/workflow-schema';
import { idSchema, ValidationKey } from './common.ts';

/** Vendors the AI test builder can talk to. Mirrors `ProviderKind` in packages/ai. */
export const AiProviderKind = {
  Anthropic: 'anthropic',
  OpenAiCompatible: 'openai-compatible',
  Ollama: 'ollama',
} as const;

export type AiProviderKind = (typeof AiProviderKind)[keyof typeof AiProviderKind];

export const aiProviderKinds = Object.values(AiProviderKind);

/** May page readings be sent to a provider? See docs/decisions/0006-ai-provider-boundary.md. */
export const AiSharing = {
  /** Ask before each request that would send page readings (default). */
  Ask: 'ask',
  Always: 'always',
  /** Page readings are never sent. */
  Never: 'never',
} as const;

export type AiSharing = (typeof AiSharing)[keyof typeof AiSharing];

export const aiSharingModes = Object.values(AiSharing);

const providerKindSchema = z.enum(aiProviderKinds, ValidationKey.Invalid);

export const aiProviderConfigSchema = z.strictObject({
  kind: providerKindSchema,
  model: z.string().trim().max(200, ValidationKey.TooLong),
  /** Empty = the vendor's default address. */
  baseUrl: z.union([
    z.literal(''),
    z.url({ protocol: /^https?$/, message: ValidationKey.InvalidUrl }),
  ]),
});

export const updateAiSettingsDataSchema = z.strictObject({
  /** Null turns the builder off. */
  activeProvider: providerKindSchema.nullable().optional(),
  sharing: z.enum(aiSharingModes, ValidationKey.Invalid).optional(),
  providers: z.array(aiProviderConfigSchema).max(aiProviderKinds.length).optional(),
});

export type UpdateAiSettingsData = z.infer<typeof updateAiSettingsDataSchema>;

export interface AiProviderResource {
  kind: AiProviderKind;
  model: string;
  baseUrl: string;
  /** The vendor's address used when `baseUrl` is empty. */
  defaultBaseUrl: string;
  /** Keychain reference of the API key; the webview stores the key there but never reads it. */
  apiKeyRef: string;
  /** Local providers keep data on this machine and need no key. */
  needsApiKey: boolean;
  isLocal: boolean;
}

export interface AiSettingsResource {
  activeProvider: AiProviderKind | null;
  sharing: AiSharing;
  providers: AiProviderResource[];
}

export const aiDraftDataSchema = z.strictObject({
  environmentId: idSchema,
  /** A new test described in words, or the change to make to `steps`. */
  instruction: z.string().trim().min(1, ValidationKey.Required).max(4000, ValidationKey.TooLong),
  /** Stored page readings (`pages.list`) the model may use. */
  pageUrls: z.array(z.string().max(2000)).max(8, ValidationKey.TooMany).default([]),
  /** The draft being refined; absent for a new one. */
  steps: z.array(stepSchema).max(100, ValidationKey.TooMany).optional(),
  /** Continues the conversation of an earlier draft. */
  conversationId: idSchema.optional(),
  /** The user agreed to send the page readings to the provider (sharing mode `ask`). */
  shareConfirmed: z.boolean().default(false),
});

export type AiDraftData = z.infer<typeof aiDraftDataSchema>;

export interface AiDraftWarningResource {
  stepId: string;
  /** Translation key. */
  key: string;
}

export interface AiDraftResource {
  /** Pass it back to refine this draft. */
  conversationId: string;
  name: string;
  steps: Step[];
  notes: string[];
  needsInput: string[];
  warnings: AiDraftWarningResource[];
  /** Page readings that went to the provider, to show the user what was shared. */
  sharedPageUrls: string[];
  usage: { inputTokens: number; outputTokens: number };
}

export interface AiTestResource {
  ok: true;
}

export interface AiCancelResource {
  cancelled: boolean;
}

export type AiPhase = 'calling' | 'validating' | 'repairing';

export interface AiProgressResource {
  phase: AiPhase;
}
