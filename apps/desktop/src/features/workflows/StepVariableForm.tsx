import { useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { variableNameSchema } from '@vibetesting/workflow-schema';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { toEngineRequestError, type EngineRequestError } from '../../lib/engine-client.ts';
import { looksSecret, saveEnvironmentVariable } from '../../lib/variables.ts';

interface StepVariableFormProps {
  environmentId: string;
  initialName: string;
  initialValue: string;
  /** The name is fixed when a step already refers to a variable that does not exist yet. */
  nameLocked?: boolean;
  /** Overrides the guess made from the name. */
  initialSecret?: boolean;
  /** Called with the saved variable's name. */
  onSaved: (name: string) => void;
  onCancel: () => void;
}

/** Inline form that stores a value as an environment variable (secrets go to the keychain). */
export function StepVariableForm({
  environmentId,
  initialName,
  initialValue,
  nameLocked = false,
  initialSecret,
  onSaved,
  onCancel,
}: StepVariableFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(initialName);
  const [value, setValue] = useState(initialValue);
  const [secret, setSecret] = useState(initialSecret ?? looksSecret(initialName));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<EngineRequestError>();
  const validName = variableNameSchema.safeParse(name).success;

  async function submit() {
    if (!validName || value === '') return;
    setSaving(true);
    setError(undefined);
    try {
      await saveEnvironmentVariable(environmentId, name, secret, value);
      onSaved(name);
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setSaving(false);
    }
  }

  function submitOnEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.target instanceof HTMLButtonElement) return;
    event.preventDefault();
    void submit();
  }

  return (
    // Not a <form>: this is also shown inside the recording's review form.
    <div className="step-params stack" role="group" onKeyDown={submitOnEnter}>
      <div className="page-field-inputs">
        <label className="field">
          <span>{t('pageFields.variableName')}</span>
          <input
            className="input mono"
            value={name}
            readOnly={nameLocked}
            aria-invalid={!validName}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        <label className="field">
          <span>{t('pageFields.value')}</span>
          <input
            className="input"
            type={secret ? 'password' : 'text'}
            autoComplete="off"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            autoFocus
          />
        </label>
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={secret}
            onChange={(event) => setSecret(event.target.checked)}
          />
          <span>{t('pageFields.secret')}</span>
        </label>
      </div>
      {!validName ? (
        <small className="field-error" role="alert">
          {t('pageFields.problem.invalid_name')}
        </small>
      ) : null}
      <ErrorBanner error={error} />
      <div className="row">
        <button
          type="button"
          className="button button-primary button-small"
          onClick={() => void submit()}
          disabled={saving || !validName || value === ''}
        >
          {saving ? t('common.saving') : t('steps.edit.saveVariable')}
        </button>
        <button type="button" className="button button-small" onClick={onCancel}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
