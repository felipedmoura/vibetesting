/**
 * Translation keys explaining why a step failed during a run. Stored in the run
 * history (`workflow_run_steps.error_key`), so values must never change.
 */
export const RunErrorKey = {
  LocatorNotFound: 'errors.run.locator_not_found',
  LocatorAmbiguous: 'errors.run.locator_ambiguous',
  StepTimeout: 'errors.run.step_timeout',
  StepFailed: 'errors.run.step_failed',
  VariableMissing: 'errors.run.variable_missing',
  NavigationBlocked: 'errors.run.navigation_blocked',
  TabNotFound: 'errors.run.tab_not_found',
  AssertionFailed: 'errors.run.assertion_failed',
} as const;

export type RunErrorKey = (typeof RunErrorKey)[keyof typeof RunErrorKey];
