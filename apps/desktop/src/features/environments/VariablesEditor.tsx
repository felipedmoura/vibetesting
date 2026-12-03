import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  RpcMethod,
  type EnvironmentResource,
  type EnvironmentVariableResource,
} from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { Limits, cleanVariableName } from '../../lib/input-filters.ts';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { secretExists } from '../../lib/secrets.ts';
import { useAsync } from '../../lib/use-async.ts';
import { saveEnvironmentVariable } from '../../lib/variables.ts';

interface VariablesEditorProps {
  environment: EnvironmentResource;
  onChange: (environment: EnvironmentResource) => void;
}

/**
 * Plain variables are stored by the engine. For secrets, the engine only
 * registers the name and returns a keychain reference; the value is written
 * to the OS keychain directly by the shell.
 */
export function VariablesEditor({ environment, onChange }: VariablesEditorProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [value, setValue] = useState('');
  const [isSecret, setIsSecret] = useState(false);
  const [error, setError] = useState<EngineRequestError>();
  const [saving, setSaving] = useState(false);

  const secretRefs = environment.variables.flatMap(({ secretRef }) =>
    secretRef ? [secretRef] : [],
  );
  const stored = useAsync(
    async () =>
      new Map(
        await Promise.all(secretRefs.map(async (ref) => [ref, await secretExists(ref)] as const)),
      ),
    [secretRefs.join(',')],
  );

  async function saveVariable(variableName: string, secret: boolean, variableValue: string) {
    const updated = await saveEnvironmentVariable(
      environment.id,
      variableName,
      secret,
      variableValue,
    );
    onChange(updated);
    stored.reload();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      await saveVariable(name, isSecret, value);
      setName('');
      setValue('');
      setIsSecret(false);
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function remove(variable: EnvironmentVariableResource) {
    setError(undefined);
    try {
      onChange(await engineRequest(RpcMethod.EnvironmentVariablesDelete, { id: variable.id }));
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }

  return (
    <div className="stack">
      <h3 style={{ fontSize: 14 }}>{t('variables.title')}</h3>
      {environment.variables.length === 0 ? (
        <p className="faint" style={{ margin: 0 }}>
          {t('variables.empty')}
        </p>
      ) : (
        <div>
          {environment.variables.map((variable) => (
            <div className="variable-row" key={variable.id}>
              <span className="mono">{variable.name}</span>
              {variable.isSecret ? (
                <span className="row">
                  <span className="secret-dots">••••••••</span>
                  <span className="tag">
                    {stored.data?.get(variable.secretRef ?? '')
                      ? t('variables.secretStored')
                      : t('variables.secretMissing')}
                  </span>
                </span>
              ) : (
                <span className="mono muted">{variable.value}</span>
              )}
              <span className="tag">
                {variable.isSecret ? t('variables.secret') : t('variables.plain')}
              </span>
              <button
                type="button"
                className="button button-ghost button-small"
                onClick={() => void remove(variable)}
                aria-label={t('variables.deleteLabel', { name: variable.name })}
              >
                {t('common.delete')}
              </button>
            </div>
          ))}
        </div>
      )}
      <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
        <div className="grid-2">
          <Field
            label={t('variables.name')}
            tip={t('variables.nameTip')}
            errorKey={error?.issueFor('name')}
          >
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                className="input mono"
                value={name}
                maxLength={Limits.variableName}
                autoCapitalize="characters"
                spellCheck={false}
                onChange={(event) => setName(cleanVariableName(event.target.value))}
                aria-invalid={invalid}
                aria-describedby={describedBy}
                placeholder="USER_EMAIL"
              />
            )}
          </Field>
          <Field
            label={t('variables.value')}
            tip={isSecret ? t('variables.secretTip') : undefined}
            counter={{ value: value.length, max: Limits.variableValue }}
            hint={isSecret ? t('variables.secretHint') : undefined}
            errorKey={error?.issueFor('value')}
          >
            {({ id, invalid, describedBy }) => (
              <input
                id={id}
                className="input mono"
                type={isSecret ? 'password' : 'text'}
                autoComplete="off"
                spellCheck={false}
                maxLength={Limits.variableValue}
                placeholder={
                  isSecret ? t('variables.secretPlaceholder') : t('variables.valuePlaceholder')
                }
                value={value}
                onChange={(event) => setValue(event.target.value.replace(/[\r\n]/g, ''))}
                aria-invalid={invalid}
                aria-describedby={describedBy}
              />
            )}
          </Field>
        </div>
        <div className="row" style={{ justifyContent: 'space-between' }}>
          <label className="checkbox">
            <input
              type="checkbox"
              checked={isSecret}
              onChange={(event) => setIsSecret(event.target.checked)}
            />
            {t('variables.markSecret')}
          </label>
          <button type="submit" className="button button-small" disabled={saving}>
            {saving ? t('common.saving') : t('variables.save')}
          </button>
        </div>
        {error && error.issues.length === 0 ? <ErrorBanner error={error} /> : null}
      </form>
    </div>
  );
}
