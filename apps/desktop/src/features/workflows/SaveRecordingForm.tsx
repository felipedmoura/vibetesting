import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RpcMethod,
  type RecorderDraftResource,
  type WorkflowResource,
} from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { StepList } from '../../components/StepList.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { Warnings } from './RecorderPanel.tsx';

interface SaveRecordingFormProps {
  draft: RecorderDraftResource;
  onSaved: (workflow: WorkflowResource) => void;
  onDiscard: () => void;
}

/** Reviews a finished recording and saves it as a workflow. */
export function SaveRecordingForm({ draft, onSaved, onDiscard }: SaveRecordingFormProps) {
  const { t } = useTranslation();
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
          steps: draft.steps,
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
        {draft.steps.length === 0 ? (
          <p className="faint" style={{ margin: 0 }}>
            {t('recorder.emptyDraft')}
          </p>
        ) : (
          <StepList steps={draft.steps} />
        )}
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
