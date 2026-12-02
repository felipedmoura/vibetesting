/**
 * Purpose of an environment. `production` is used by later phases to demand
 * explicit confirmation before potentially destructive automations.
 */
export const EnvironmentKind = {
  Development: 'development',
  Staging: 'staging',
  Production: 'production',
  Other: 'other',
} as const;

export type EnvironmentKind = (typeof EnvironmentKind)[keyof typeof EnvironmentKind];

export const environmentKinds = Object.values(EnvironmentKind) as [
  EnvironmentKind,
  ...EnvironmentKind[],
];

/** Translation key for the kind's label. */
export function environmentKindLabel(kind: EnvironmentKind): string {
  return `environments.kind.${kind}`;
}
