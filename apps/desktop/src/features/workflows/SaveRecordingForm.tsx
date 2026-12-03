import { useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RpcMethod,
  type EnvironmentResource,
  type RecorderDraftResource,
  type WorkflowResource,
} from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { StepsView } from '../../components/StepsView.tsx';
import type { StepShotSource } from '../../components/StepShot.tsx';
import {
  applyVariable,
  missingVariables,
  replaceStep,
  suggestVariables,
} from '../../lib/step-editing.ts';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { Limits, cleanLine } from '../../lib/input-filters.ts';
import { looksSecret } from '../../lib/variables.ts';
import { Warnings } from './RecorderPanel.tsx';
import { StepVariableForm } from './StepVariableForm.tsx';

interface SaveRecordingFormProps {
  draft: RecorderDraftResource;
  /** The environment that was recorded: its variables are matched with typed values and can be created here. */
  environment: EnvironmentResource | undefined;
  onEnvironmentChanged: () => void;
  onSaved: (workflow: WorkflowResource) => void;
  onDiscard: () => void;
  /** Starts the name field filled in (an AI draft proposes one). */
  initialName?: string;
  /** Shown above the steps. */
  header?: ReactNode;
  /** Shown under the steps, given the steps as edited so far. */
  footer?: (steps: RecorderDraftResource['steps']) => ReactNode;
}

/** Reviews a finished recording and saves it as a workflow. */
export function SaveRecordingForm({
  draft,
  environment,
  onEnvironmentChanged,
  onSaved,
  onDiscard,
  initialName = '',
  header,
  footer,
}: SaveRecordingFormProps) {
  const { t } = useTranslation();
  const [steps, setSteps] = useState(draft.steps);
  const variables = useMemo(() => environment?.variables ?? [], [environment]);
  const missing = missingVariables(steps, variables);
  const [creating, setCreating] = useState<string>();
  const shots = useMemo<StepShotSource>(
    () => ({
      has: (stepId) => draft.stepShots.includes(stepId),
      load: (stepId) =>
        engineRequest(RpcMethod.RecorderStepShot, { recordingId: draft.recordingId, stepId }),
    }),
    [draft.recordingId, draft.stepShots],
  );
  const suggestions = useMemo(() => suggestVariables(steps, variables), [steps, variables]);
  const [name, setName] = useState(initialName);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<EngineRequestError>();

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      onSaved(
        await engineRequest(RpcMethod.WorkflowsCreate, {
          environmentId: draft.environmentId,
          name,
          steps,
          recordingId: draft.recordingId,
        }),
      );
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="panel" onSubmit={(event) => void submit(event)} noValidate>
      <div className="panel-head">
        <h2>{t('recorder.reviewTitle')}</h2>
      </div>
      <div className="panel-body stack">
        {header}
        <Warnings warnings={draft.warnings} />
        {steps.length === 0 ? (
          <p className="faint" style={{ margin: 0 }}>
            {t('recorder.emptyDraft')}
          </p>
        ) : (
          <StepsView
            steps={steps}
            shots={shots}
            {...(environment
              ? { pageFields: { environment, onApply: setSteps, onEnvironmentChanged } }
              : {})}
          />
        )}
        {footer?.(steps)}
        {environment && missing.length > 0 ? (
          <div className="stack" role="group" aria-label={t('recorder.missingTitle')}>
            <strong>{t('recorder.missingTitle')}</strong>
            <p className="faint" style={{ margin: 0 }}>
              {t('recorder.missingHint')}
            </p>
            <ul className="warning-list">
              {missing.map((variable) => (
                <li key={variable} className="banner stack">
                  <span className="row" style={{ justifyContent: 'space-between' }}>
                    <code className="mono">{variable}</code>
                    <button
                      type="button"
                      className="button button-small"
                      aria-expanded={creating === variable}
                      onClick={() => setCreating(creating === variable ? undefined : variable)}
                    >
                      {t('steps.edit.createVariable')}
                    </button>
                  </span>
                  {creating === variable ? (
                    <StepVariableForm
                      environmentId={environment.id}
                      initialName={variable}
                      initialValue=""
                      nameLocked
                      initialSecret={looksSecret(variable)}
                      onCancel={() => setCreating(undefined)}
                      onSaved={() => {
                        setCreating(undefined);
                        onEnvironmentChanged();
                      }}
                    />
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {suggestions.length > 0 ? (
          <div className="stack" role="group" aria-label={t('recorder.suggestionsTitle')}>
            <strong>{t('recorder.suggestionsTitle')}</strong>
            <p className="faint" style={{ margin: 0 }}>
              {t('recorder.suggestionsHint')}
            </p>
            <ul className="warning-list">
              {suggestions.map(({ stepId, name, text }) => (
                <li key={stepId} className="banner row" style={{ justifyContent: 'space-between' }}>
                  <span>
                    {t('recorder.suggestion', {
                      index: steps.findIndex((step) => step.id === stepId) + 1,
                      text,
                      name,
                    })}
                  </span>
                  <button
                    type="button"
                    className="button button-small"
                    onClick={() => setSteps(applySuggestion(steps, stepId, name))}
                  >
                    {t('recorder.useVariable', { name })}
                  </button>
                </li>
              ))}
            </ul>
            {suggestions.length > 1 ? (
              <button
                type="button"
                className="button button-small"
                style={{ alignSelf: 'flex-start' }}
                onClick={() =>
                  setSteps(
                    suggestions.reduce(
                      (current, suggestion) =>
                        applySuggestion(current, suggestion.stepId, suggestion.name),
                      steps,
                    ),
                  )
                }
              >
                {t('recorder.useAllVariables')}
              </button>
            ) : null}
          </div>
        ) : null}
        <Field
          label={t('workflows.name')}
          tip={t('workflows.nameTip')}
          counter={{ value: name.length, max: Limits.name }}
          errorKey={
            error?.issueFor('name') ??
            (error?.key === 'errors.workflow.name_taken' ? error.key : undefined)
          }
        >
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              className="input"
              value={name}
              maxLength={Limits.name}
              onChange={(event) => setName(cleanLine(event.target.value))}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              placeholder={t('workflows.namePlaceholder')}
              autoFocus
            />
          )}
        </Field>
        <ErrorBanner error={error?.key === 'errors.workflow.name_taken' ? undefined : error} />
        <div className="row">
          <button type="submit" className="button button-primary" disabled={saving}>
            {saving ? t('common.saving') : t('recorder.save')}
          </button>
          <button type="button" className="button" onClick={onDiscard} disabled={saving}>
            {t('recorder.discard')}
          </button>
        </div>
      </div>
    </form>
  );
}

function applySuggestion(steps: RecorderDraftResource['steps'], stepId: string, name: string) {
  const step = steps.find(({ id }) => id === stepId);
  return step ? replaceStep(steps, applyVariable(step, name)) : steps;
}
