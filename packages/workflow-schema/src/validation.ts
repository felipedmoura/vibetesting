/** Translation keys for workflow validation issues (same `validation.*` namespace as contracts). */
export const WorkflowValidationKey = {
  Required: 'validation.required',
  TooLong: 'validation.too_long',
  TooMany: 'validation.too_many',
  InvalidId: 'validation.invalid_id',
  InvalidUrl: 'validation.invalid_url',
  InvalidVariableName: 'validation.invalid_variable_name',
  DuplicateStepId: 'validation.workflow.duplicate_step_id',
  UnsupportedVersion: 'validation.workflow.unsupported_version',
  Invalid: 'validation.invalid',
} as const;
