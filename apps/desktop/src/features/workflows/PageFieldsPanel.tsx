import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  PageFieldKind,
  type EnvironmentResource,
  type PageInspectionResource,
} from '@vibetesting/contracts';
import { StepType, isFragileLocator, type Step } from '@vibetesting/workflow-schema';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { FragileBadge } from '../../components/FragileBadge.tsx';
import { toEngineRequestError, type EngineRequestError } from '../../lib/engine-client.ts';
import {
  applyChoices,
  coveringStep,
  initialChoice,
  isTextLike,
  pageSection,
  problemWith,
  type ChoiceProblem,
  type FieldChoice,
} from '../../lib/page-fields.ts';
import { forgetPage, peekPage, prefetchPages, readPage } from '../../lib/page-inspections.ts';
import { describeLocator, type Translate } from '../../lib/step-summary.ts';
import { useAsync } from '../../lib/use-async.ts';
import { saveEnvironmentVariable } from '../../lib/variables.ts';
import { PageShot } from './PageShot.tsx';

interface PageFieldsPanelProps {
  environment: EnvironmentResource;
  /** The whole workflow and the position of the "Open" step whose page is read. */
  steps: readonly Step[];
  index: number;
  /** Receives the workflow after the choices were applied (variables already saved). */
  onApply: (steps: Step[]) => void;
  onEnvironmentChanged: () => void;
}

/** Pages to read in the background after this one: the next ones in the flow come first. */
function likelyNextPages(steps: readonly Step[], index: number): string[] {
  const urls = steps.flatMap((step, position) =>
    step.type === StepType.Navigate && position !== index ? [{ url: step.url, position }] : [],
  );
  const after = urls.filter(({ position }) => position > index);
  const before = urls.filter(({ position }) => position < index);
  const current = steps[index];
  const own = current?.type === StepType.Navigate ? current.url : undefined;
  return [...after, ...before].map(({ url }) => url).filter((url) => url !== own);
}

/**
 * Lists the form controls of the page a navigate step opens, with the identifier
 * a workflow uses to find each one, and lets the user attach a variable (name
 * and value) to them. Reading starts as soon as the panel opens (or the page is
 * already known), and the pages that follow are read ahead of time.
 */
export function PageFieldsPanel(props: PageFieldsPanelProps) {
  const [attempt, setAttempt] = useState(0);
  const { t } = useTranslation();
  const { environment, steps, index } = props;
  const step = steps[index];
  const url = step?.type === StepType.Navigate ? step.url : undefined;

  useEffect(() => {
    prefetchPages(environment.id, likelyNextPages(steps, index));
    // Only when the panel opens: later edits to the steps do not need new reads.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [environment.id]);

  function rescan() {
    if (url) forgetPage(environment.id, url);
    // Remounting starts a new read, so the editable state below always matches the page.
    setAttempt((n) => n + 1);
  }

  return (
    <div className="page-fields stack">
      <p className="faint" style={{ margin: 0 }}>
        {t('pageFields.hint')}
      </p>
      {url ? <PageScan key={attempt} {...props} url={url} onRescan={rescan} /> : null}
    </div>
  );
}

type ScanProps = PageFieldsPanelProps & { url: string; onRescan: () => void };

function PageScan(props: ScanProps) {
  // Decided once: a page already in memory opens at once, without a loading state.
  const [known] = useState(() => peekPage(props.environment.id, props.url));
  return known ? <FieldsEditor inspection={known} {...props} /> : <PendingRead {...props} />;
}

function PendingRead(props: ScanProps) {
  const { t } = useTranslation();
  const scan = useAsync(() => readPage(props.environment.id, props.url), []);

  return (
    <>
      <ErrorBanner error={scan.error} />
      {scan.loading ? (
        <p className="muted" style={{ margin: 0 }} role="status">
          {t('pageFields.scanning')}
        </p>
      ) : null}
      {scan.error ? (
        <div className="row">
          <button type="button" className="button button-small" onClick={props.onRescan}>
            {t('pageFields.retry')}
          </button>
        </div>
      ) : null}
      {scan.data ? <FieldsEditor inspection={scan.data} {...props} /> : null}
    </>
  );
}

interface FormState {
  inForm: boolean;
  choices: FieldChoice[];
}

function FieldsEditor({
  inspection,
  environment,
  steps,
  index,
  onApply,
  onEnvironmentChanged,
  onRescan,
}: PageFieldsPanelProps & { inspection: PageInspectionResource; onRescan: () => void }) {
  const { t } = useTranslation();
  const variableNamed = (name: string) => environment.variables.find((v) => v.name === name);
  const exists = (name: string) => variableNamed(name) !== undefined;

  const [forms, setForms] = useState<FormState[]>(() => {
    const section = pageSection(steps, index);
    return inspection.forms.map(({ inForm, fields }) => ({
      inForm,
      choices: fields.map((field) =>
        initialChoice(
          field,
          inForm,
          (name) => {
            const existing = variableNamed(name);
            return existing && !existing.isSecret ? (existing.value ?? undefined) : undefined;
          },
          coveringStep(field, section),
        ),
      ),
    }));
  });
  const [applying, setApplying] = useState(false);
  const [active, setActive] = useState<number>();
  const [error, setError] = useState<EngineRequestError>();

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
      if (saved.size > 0) onEnvironmentChanged();
      onApply(applyChoices(steps, index, chosen, () => crypto.randomUUID()));
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setApplying(false);
    }
  }

  return (
    <>
      <p className="muted" style={{ margin: 0 }}>
        {t('pageFields.found', { title: inspection.title || inspection.url })}
      </p>
      {all.length === 0 ? <p className="faint">{t('pageFields.none')}</p> : null}
      {inspection.screenshot && all.length > 0 ? (
        <PageShot
          screenshot={inspection.screenshot}
          choices={all}
          active={active}
          onActivate={setActive}
        />
      ) : null}
      {forms.map((form, formIndex) => {
        const offset = forms.slice(0, formIndex).reduce((sum, f) => sum + f.choices.length, 0);
        return (
          <fieldset key={formIndex} className="page-form">
            <legend>
              {form.inForm ? t('pageFields.form', { index: formIndex + 1 }) : t('pageFields.loose')}
            </legend>
            {form.choices.map((choice, fieldIndex) => (
              <FieldRow
                key={fieldIndex}
                number={offset + fieldIndex + 1}
                highlighted={active === offset + fieldIndex}
                onHover={(on) => setActive(on ? offset + fieldIndex : undefined)}
                choice={choice}
                problem={problemWith(choice, exists)}
                existing={variableNamed(choice.variableName)?.isSecret}
                onChange={(change) => update(formIndex, fieldIndex, change)}
              />
            ))}
          </fieldset>
        );
      })}
      <ErrorBanner error={error} />
      <div className="row">
        {all.length > 0 ? (
          <button
            type="button"
            className="button button-primary button-small"
            disabled={applying || blocked || chosen.length === 0}
            onClick={() => void apply()}
          >
            {applying ? t('common.saving') : t('pageFields.apply', { count: chosen.length })}
          </button>
        ) : null}
        <button
          type="button"
          className="button button-small"
          disabled={applying}
          onClick={onRescan}
        >
          {t('pageFields.rescan')}
        </button>
      </div>
    </>
  );
}

interface FieldRowProps {
  /** Position on the page, matching the number drawn on the screenshot. */
  number: number;
  highlighted: boolean;
  onHover: (on: boolean) => void;
  choice: FieldChoice;
  problem: ChoiceProblem | undefined;
  /** The environment's variable with this name: undefined = none, otherwise whether it is a secret. */
  existing: boolean | undefined;
  onChange: (change: Partial<FieldChoice>) => void;
}

function FieldRow({
  number,
  highlighted,
  onHover,
  choice,
  problem,
  existing,
  onChange,
}: FieldRowProps) {
  const { t } = useTranslation();
  const translate: Translate = (key, options) => t(key, { ...options });
  const { field } = choice;
  const title = field.label ?? field.name ?? t(`pageFields.kind.${field.kind}`);
  const disabled = !field.locator;
  const secret = existing ?? choice.secret;

  return (
    <div
      className="page-field"
      data-disabled={disabled || undefined}
      data-highlighted={highlighted || undefined}
      onMouseEnter={() => onHover(true)}
      onMouseLeave={() => onHover(false)}
    >
      <label className="row" style={{ gap: 8 }}>
        <input
          type="checkbox"
          checked={choice.include && !disabled}
          disabled={disabled}
          onChange={(event) => onChange({ include: event.target.checked })}
        />
        {field.box ? <span className="page-field-number">{number}</span> : null}
        <strong>{title}</strong>
        <span className="tag">{t(`pageFields.kind.${field.kind}`)}</span>
        {field.required ? <span className="faint">{t('pageFields.required')}</span> : null}
      </label>

      <div className="page-field-id">
        {field.locator ? (
          <>
            <span className="faint">{t('pageFields.identifier')}</span>
            <code className="mono">{describeLocator(translate, field.locator)}</code>
            {isFragileLocator(field.locator) ? <FragileBadge /> : null}
            {field.name ? <span className="faint mono">name="{field.name}"</span> : null}
          </>
        ) : (
          <span className="faint">{t('pageFields.noLocator')}</span>
        )}
        {choice.covered ? (
          <span className="tag" data-kind="development">
            {t('pageFields.covered', { position: choice.covered.position })}
          </span>
        ) : null}
      </div>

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
                type={secret ? 'password' : 'text'}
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
                checked={secret}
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
