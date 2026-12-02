import { useMemo, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RpcMethod,
  type EnvironmentVariableResource,
  type RecorderDraftResource,
  type WorkflowResource,
} from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { StepList } from '../../components/StepList.tsx';
import { applyVariable, replaceStep, suggestVariables } from '../../lib/step-editing.ts';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { Warnings } from './RecorderPanel.tsx';

interface SaveRecordingFormProps {
  draft: RecorderDraftResource;
  /** Variables of the environment that was recorded, to match typed values with. */
  variables: readonly EnvironmentVariableResource[];
  onSaved: (workflow: WorkflowResource) => void;
  onDiscard: () => void;
}

/** Reviews a finished recording and saves it as a workflow. */
export function SaveRecordingForm({
  draft,
  variables,
  onSaved,
  onDiscard,
}: SaveRecordingFormProps) {
  const { t } = useTranslation();
  const [steps, setSteps] = useState(draft.steps);
  const suggestions = useMemo(() => suggestVariables(steps, variables), [steps, variables]);
  const [name, setName] = useState('');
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
        <Warnings warnings={draft.warnings} />
        {steps.length === 0 ? (
          <p className="faint" style={{ margin: 0 }}>
            {t('recorder.emptyDraft')}
          </p>
        ) : (
          <StepList steps={steps} />
        )}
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
              onChange={(event) => setName(event.target.value)}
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
