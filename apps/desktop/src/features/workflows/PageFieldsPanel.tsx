import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PageFieldKind,
  RpcMethod,
  type EnvironmentResource,
  type PageInspectionResource,
} from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import {
  initialChoice,
  isTextLike,
  problemWith,
  stepForChoice,
  type ChoiceProblem,
  type FieldChoice,
} from '../../lib/page-fields.ts';
import { saveEnvironmentVariable } from '../../lib/variables.ts';

interface PageFieldsPanelProps {
  environment: EnvironmentResource;
  /** Address of the page to read (a navigate step's URL). */
  url: string;
  /** Receives the steps to insert; called after the variables were saved. */
  onAdd: (steps: Step[]) => void;
  onEnvironmentChanged: () => void;
}

type Forms = { inForm: boolean; choices: FieldChoice[] }[];

/**
 * Reads the form controls of a page and lets the user attach a variable (name
 * and value) to each one. Applying creates or updates the variables of the
 * environment and offers the matching steps to the editor.
 */
export function PageFieldsPanel({
  environment,
  url,
  onAdd,
  onEnvironmentChanged,
}: PageFieldsPanelProps) {
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'scanning' | 'ready'>('idle');
  const [inspection, setInspection] = useState<PageInspectionResource>();
  const [forms, setForms] = useState<Forms>([]);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<EngineRequestError>();

  const variableNamed = (name: string) => environment.variables.find((v) => v.name === name);
  const exists = (name: string) => variableNamed(name) !== undefined;

  async function scan() {
    setState('scanning');
    setError(undefined);
    try {
      const result = await engineRequest(RpcMethod.PagesInspect, {
        environmentId: environment.id,
        url,
      });
      setInspection(result);
      setForms(
        result.forms.map(({ inForm, fields }) => ({
          inForm,
          choices: fields.map((field) =>
            initialChoice(field, (name) => {
              const existing = variableNamed(name);
              return existing && !existing.isSecret ? (existing.value ?? undefined) : undefined;
            }),
          ),
        })),
      );
      setState('ready');
    } catch (caught) {
      setError(toEngineRequestError(caught));
      setState('idle');
    }
  }

  function update(formIndex: number, fieldIndex: number, change: Partial<FieldChoice>) {
    setForms((current) =>
      current.map((form, i) =>
        i === formIndex
          ? {
              ...form,
              choices: form.choices.map((choice, j) =>
                j === fieldIndex ? { ...choice, ...change } : choice,
              ),
            }
          : form,
      ),
    );
  }

  const all = forms.flatMap(({ choices }) => choices);
  const chosen = all.filter(({ include, field }) => include && field.locator);
  const blocked = chosen.some((choice) => problemWith(choice, exists) !== undefined);

  async function apply() {
    setApplying(true);
    setError(undefined);
    try {
      // One variable may feed several controls; save each name once, with the typed value.
      const saved = new Set<string>();
      for (const choice of chosen) {
        if (!isTextLike(choice.field.kind) || saved.has(choice.variableName)) continue;
        saved.add(choice.variableName);
        if (choice.value !== '' || !exists(choice.variableName)) {
          await saveEnvironmentVariable(
            environment.id,
            choice.variableName,
            variableNamed(choice.variableName)?.isSecret ?? choice.secret,
            choice.value,
          );
        }
      }
      const steps = chosen.flatMap((choice) => {
        const step = stepForChoice(choice, crypto.randomUUID());
        return step ? [step] : [];
      });
      if (saved.size > 0) onEnvironmentChanged();
      onAdd(steps);
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setApplying(false);
    }
  }

  return (
    <div className="page-fields stack">
      <p className="faint" style={{ margin: 0 }}>
        {t('pageFields.hint')}
      </p>
      {state !== 'ready' ? (
        <div className="row">
          <button
            type="button"
            className="button button-small"
            disabled={state === 'scanning'}
            onClick={() => void scan()}
          >
            {state === 'scanning' ? t('pageFields.scanning') : t('pageFields.scan')}
          </button>
        </div>
      ) : null}
      <ErrorBanner error={error} />

      {state === 'ready' && inspection ? (
        <>
          <p className="muted" style={{ margin: 0 }}>
            {t('pageFields.found', { title: inspection.title || inspection.url })}
          </p>
          {all.length === 0 ? <p className="faint">{t('pageFields.none')}</p> : null}
          {forms.map((form, formIndex) => (
            <fieldset key={formIndex} className="page-form">
              <legend>
                {form.inForm
                  ? t('pageFields.form', { index: formIndex + 1 })
                  : t('pageFields.loose')}
              </legend>
              {form.choices.map((choice, fieldIndex) => (
                <FieldRow
                  key={fieldIndex}
                  choice={choice}
                  problem={problemWith(choice, exists)}
                  existing={variableNamed(choice.variableName)?.isSecret ?? undefined}
                  onChange={(change) => update(formIndex, fieldIndex, change)}
                />
              ))}
            </fieldset>
          ))}
          <div className="row">
            <button
              type="button"
              className="button button-primary button-small"
              disabled={applying || blocked || chosen.length === 0}
              onClick={() => void apply()}
            >
              {applying ? t('common.saving') : t('pageFields.add', { count: chosen.length })}
            </button>
            <button
              type="button"
              className="button button-small"
              disabled={applying}
              onClick={() => void scan()}
            >
              {t('pageFields.rescan')}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}

interface FieldRowProps {
  choice: FieldChoice;
  problem: ChoiceProblem | undefined;
  /** Whether the environment already has this variable: undefined = no, true = secret. */
  existing: boolean | undefined;
  onChange: (change: Partial<FieldChoice>) => void;
}

function FieldRow({ choice, problem, existing, onChange }: FieldRowProps) {
  const { t } = useTranslation();
  const { field } = choice;
  const title = field.label ?? field.name ?? t(`pageFields.kind.${field.kind}`);
  const disabled = !field.locator;

  return (
    <div className="page-field" data-disabled={disabled || undefined}>
      <label className="row" style={{ gap: 8 }}>
        <input
          type="checkbox"
          checked={choice.include && !disabled}
          disabled={disabled}
          onChange={(event) => onChange({ include: event.target.checked })}
        />
        <strong>{title}</strong>
        <span className="tag">{t(`pageFields.kind.${field.kind}`)}</span>
        {field.required ? <span className="faint">{t('pageFields.required')}</span> : null}
      </label>
      {disabled ? <span className="faint">{t('pageFields.noLocator')}</span> : null}

      {choice.include && !disabled ? (
        isTextLike(field.kind) ? (
          <div className="page-field-inputs">
            <label className="field">
              <span>{t('pageFields.variableName')}</span>
              <input
                className="input mono"
                value={choice.variableName}
                aria-invalid={problem === 'invalid_name'}
                onChange={(event) => onChange({ variableName: event.target.value })}
              />
            </label>
            <label className="field">
              <span>{t('pageFields.value')}</span>
              <input
                className="input"
                type={(existing ?? choice.secret) ? 'password' : 'text'}
                autoComplete="off"
                value={choice.value}
                placeholder={existing === undefined ? undefined : t('pageFields.keepValue')}
                aria-invalid={problem === 'missing_value'}
                onChange={(event) => onChange({ value: event.target.value })}
              />
            </label>
            <label className="row" style={{ gap: 6 }}>
              <input
                type="checkbox"
                checked={existing ?? choice.secret}
                disabled={existing !== undefined}
                onChange={(event) => onChange({ secret: event.target.checked })}
              />
              <span>{t('pageFields.secret')}</span>
            </label>
          </div>
        ) : field.kind === PageFieldKind.Select ? (
          <label className="field">
            <span>{t('pageFields.option')}</span>
            <select
              className="input"
              value={choice.option}
              onChange={(event) => onChange({ option: event.target.value })}
            >
              {field.options.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={choice.checked}
              onChange={(event) => onChange({ checked: event.target.checked })}
            />
            <span>{t('pageFields.checked')}</span>
          </label>
        )
      ) : null}
      {problem ? (
        <small className="field-error" role="alert">
          {t(`pageFields.problem.${problem}`)}
        </small>
      ) : null}
    </div>
  );
}
