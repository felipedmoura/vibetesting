import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { EnvironmentResource } from '@vibetesting/contracts';
import { StepType, type Step } from '@vibetesting/workflow-schema';
import {
  candidatesOf,
  insertStepAfter,
  locatorSlots,
  moveStep,
  moveStepTo,
  newAssertStep,
  newWaitStep,
  preferCandidate,
  applyVariable,
  removeStep,
  replaceStep,
  withLocator,
  type AssertKind,
  type WaitKind,
} from '../../lib/step-editing.ts';
import {
  describeLocator,
  describeStep,
  fallbackCount,
  hasFragileLocator,
  isInFrame,
  type Translate,
} from '../../lib/step-summary.ts';
import { Field } from '../../components/Field.tsx';
import { FragileBadge } from '../../components/FragileBadge.tsx';
import { StepShot, type StepShotSource } from '../../components/StepShot.tsx';
import { variableNameForLocator } from '../../lib/variables.ts';
import { CustomLocatorForm } from './CustomLocatorForm.tsx';
import { PageFieldsPanel } from './PageFieldsPanel.tsx';
import { StepVariableForm } from './StepVariableForm.tsx';

export interface VariableOption {
  name: string;
  isSecret: boolean;
}

interface StepEditorProps {
  steps: readonly Step[];
  variables: readonly VariableOption[];
  /** The environment the workflow runs in; needed to read pages and save variables. */
  environment?: EnvironmentResource | undefined;
  /** Pictures taken while recording, when the workflow has them. */
  shots?: StepShotSource | undefined;
  onEnvironmentChanged?: (() => void) | undefined;
  onChange: (steps: Step[]) => void;
}

/** Editable step list: reorder, enable, remove, tweak parameters, insert waits. */
export function StepEditor({
  steps,
  variables,
  environment,
  shots,
  onEnvironmentChanged,
  onChange,
}: StepEditorProps) {
  const { t } = useTranslation();
  const translate: Translate = (key, options) => t(key, { ...options });
  const [open, setOpen] = useState<string>();
  const [formsOpen, setFormsOpen] = useState<string>();
  const [variableFor, setVariableFor] = useState<string>();
  const [dragging, setDragging] = useState<number>();
  const [dropAt, setDropAt] = useState<number>();

  return (
    <ol className="step-list step-editor">
      {steps.map((step, index) => (
        <li
          key={step.id}
          data-disabled={!step.enabled || undefined}
          data-dragging={dragging === index || undefined}
          data-drop={
            (dragging !== undefined && dropAt === index && dragging !== index) || undefined
          }
          onDragOver={(event) => {
            if (dragging === undefined) return;
            event.preventDefault();
            setDropAt(index);
          }}
          onDrop={(event) => {
            if (dragging === undefined) return;
            event.preventDefault();
            onChange(moveStepTo(steps, dragging, index));
            setDragging(undefined);
            setDropAt(undefined);
          }}
        >
          <span
            className="step-handle"
            draggable
            role="img"
            aria-label={t('steps.edit.dragHandle', { index: index + 1 })}
            title={t('steps.edit.dragHandle', { index: index + 1 })}
            onDragStart={(event) => {
              event.dataTransfer.effectAllowed = 'move';
              event.dataTransfer.setData('text/plain', step.id);
              setDragging(index);
            }}
            onDragEnd={() => {
              setDragging(undefined);
              setDropAt(undefined);
            }}
          >
            ⋮⋮
          </span>
          <span className="step-index mono">{String(index + 1).padStart(2, '0')}</span>
          <div className="step-main">
            <span className="step-text">{describeStep(translate, step)}</span>
            <span className="step-notes">
              {hasFragileLocator(step) ? <FragileBadge /> : null}
              {isInFrame(step) ? <span className="tag">{t('steps.inFrame')}</span> : null}
              {fallbackCount(step) > 0 ? (
                <span className="faint">
                  {t('steps.fallbacks', { count: fallbackCount(step) })}
                </span>
              ) : null}
            </span>
            <div className="row step-controls">
              <button
                type="button"
                className="button button-small"
                disabled={index === 0}
                aria-label={t('steps.edit.moveUp', { index: index + 1 })}
                onClick={() => onChange(moveStep(steps, index, -1))}
              >
                ↑
              </button>
              <button
                type="button"
                className="button button-small"
                disabled={index === steps.length - 1}
                aria-label={t('steps.edit.moveDown', { index: index + 1 })}
                onClick={() => onChange(moveStep(steps, index, 1))}
              >
                ↓
              </button>
              <label className="row" style={{ gap: 6 }}>
                <input
                  type="checkbox"
                  checked={step.enabled}
                  onChange={(event) =>
                    onChange(replaceStep(steps, { ...step, enabled: event.target.checked }))
                  }
                />
                <span>{t('steps.edit.enabled')}</span>
              </label>
              {step.type === StepType.Fill && step.value.kind === 'text' ? (
                <select
                  className="input step-use-variable"
                  value=""
                  disabled={variables.length === 0}
                  title={variables.length === 0 ? t('steps.edit.noVariables') : undefined}
                  aria-label={t('steps.edit.useVariable', { index: index + 1 })}
                  onChange={(event) =>
                    event.target.value
                      ? onChange(replaceStep(steps, applyVariable(step, event.target.value)))
                      : undefined
                  }
                >
                  <option value="">{t('steps.edit.useVariableOption')}</option>
                  {variables.map(({ name, isSecret }) => (
                    <option key={name} value={name}>
                      {isSecret ? `${name} (${t('steps.edit.secret')})` : name}
                    </option>
                  ))}
                </select>
              ) : null}
              {shots ? <StepShot stepId={step.id} source={shots} /> : null}
              {environment && wantsVariable(step, variables) ? (
                <button
                  type="button"
                  className="button button-small"
                  aria-expanded={variableFor === step.id}
                  onClick={() => setVariableFor(variableFor === step.id ? undefined : step.id)}
                >
                  {step.type === StepType.Fill && step.value.kind === 'variable'
                    ? t('steps.edit.createVariable')
                    : t('steps.edit.saveAsVariable')}
                </button>
              ) : null}
              {step.type === StepType.Navigate && environment ? (
                <button
                  type="button"
                  className="button button-small"
                  aria-expanded={formsOpen === step.id}
                  onClick={() => setFormsOpen(formsOpen === step.id ? undefined : step.id)}
                >
                  {formsOpen === step.id ? t('pageFields.hide') : t('pageFields.open')}
                </button>
              ) : null}
              <button
                type="button"
                className="button button-ghost button-small"
                aria-expanded={open === step.id}
                onClick={() => setOpen(open === step.id ? undefined : step.id)}
              >
                {open === step.id ? t('steps.edit.hideDetails') : t('steps.edit.details')}
              </button>
              <button
                type="button"
                className="button button-danger button-small"
                onClick={() => onChange(removeStep(steps, step.id))}
              >
                {t('steps.edit.remove')}
              </button>
            </div>
            {open === step.id ? (
              <StepParams
                step={step}
                variables={variables}
                onChange={(next) => onChange(replaceStep(steps, next))}
              />
            ) : null}
            {step.type === StepType.Fill && environment && variableFor === step.id ? (
              <StepVariableForm
                environmentId={environment.id}
                initialName={
                  step.value.kind === 'variable'
                    ? step.value.name
                    : variableNameForLocator(step.target)
                }
                initialValue={step.value.kind === 'text' ? step.value.text : ''}
                nameLocked={step.value.kind === 'variable'}
                onCancel={() => setVariableFor(undefined)}
                onSaved={(name) => {
                  if (step.value.kind === 'text') {
                    onChange(replaceStep(steps, applyVariable(step, name)));
                  }
                  onEnvironmentChanged?.();
                  setVariableFor(undefined);
                }}
              />
            ) : null}
            {step.type === StepType.Navigate && environment && formsOpen === step.id ? (
              <PageFieldsPanel
                environment={environment}
                steps={steps}
                index={index}
                onEnvironmentChanged={() => onEnvironmentChanged?.()}
                onApply={(next) => {
                  onChange(next);
                  setFormsOpen(undefined);
                }}
              />
            ) : null}
            <AddWait after={step} onAdd={(wait) => onChange(insertStepAfter(steps, index, wait))} />
            <AddAssert
              after={step}
              onAdd={(check) => onChange(insertStepAfter(steps, index, check))}
            />
          </div>
        </li>
      ))}
    </ol>
  );
}

/** A typed text can become a variable; a variable the environment lacks can be created. */
function wantsVariable(step: Step, variables: readonly VariableOption[]): boolean {
  if (step.type !== StepType.Fill) return false;
  if (step.value.kind === 'text') return true;
  const wanted = step.value.name;
  return !variables.some(({ name }) => name === wanted);
}

function AddWait({ after, onAdd }: { after: Step; onAdd: (step: Step) => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<WaitKind>('delay');
  const canWaitVisible = locatorSlots(after).length > 0;

  return (
    <div className="row step-add-wait">
      <select
        className="input"
        value={kind}
        aria-label={t('steps.edit.waitKind')}
        onChange={(event) => setKind(event.target.value as WaitKind)}
      >
        <option value="delay">{t('steps.edit.waitDelay')}</option>
        <option value="url">{t('steps.edit.waitUrl')}</option>
        {canWaitVisible ? <option value="visible">{t('steps.edit.waitVisible')}</option> : null}
      </select>
      <button
        type="button"
        className="button button-small"
        onClick={() => {
          const wait = newWaitStep(
            canWaitVisible || kind !== 'visible' ? kind : 'delay',
            after,
            crypto.randomUUID(),
          );
          if (wait) onAdd(wait);
        }}
      >
        {t('steps.edit.addWait')}
      </button>
    </div>
  );
}

function AddAssert({ after, onAdd }: { after: Step; onAdd: (step: Step) => void }) {
  const { t } = useTranslation();
  const [kind, setKind] = useState<AssertKind>('url');
  const hasTarget = locatorSlots(after).length > 0;
  const kinds: AssertKind[] = hasTarget
    ? ['visible', 'hidden', 'text', 'count', 'url', 'title', 'noFailedRequests']
    : ['url', 'title', 'noFailedRequests'];

  return (
    <div className="row step-add-wait">
      <select
        className="input"
        value={kinds.includes(kind) ? kind : 'url'}
        aria-label={t('steps.edit.assertKind')}
        onChange={(event) => setKind(event.target.value as AssertKind)}
      >
        {kinds.map((option) => (
          <option key={option} value={option}>
            {t(`steps.edit.assert.${option}`)}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="button button-small"
        onClick={() => {
          const assertion = newAssertStep(
            kinds.includes(kind) ? kind : 'url',
            after,
            crypto.randomUUID(),
          );
          if (assertion) onAdd(assertion);
        }}
      >
        {t('steps.edit.addAssert')}
      </button>
    </div>
  );
}

interface StepParamsProps {
  step: Step;
  variables: readonly VariableOption[];
  onChange: (step: Step) => void;
}

function StepParams({ step, variables, onChange }: StepParamsProps) {
  const { t } = useTranslation();
  const translate: Translate = (key, options) => t(key, { ...options });

  return (
    <div className="step-params stack">
      {locatorSlots(step).map(({ slot, locator }) => {
        const candidates = candidatesOf(locator);
        return (
          <Field
            key={slot}
            label={t(slot === 'source' ? 'steps.edit.sourceLocator' : 'steps.edit.locator')}
            hint={candidates.length > 1 ? t('steps.edit.locatorHint') : undefined}
          >
            {({ id }) => (
              <select
                id={id}
                className="input"
                value={0}
                disabled={candidates.length < 2}
                onChange={(event) =>
                  onChange(
                    withLocator(step, slot, preferCandidate(locator, Number(event.target.value))),
                  )
                }
              >
                {candidates.map((candidate, position) => (
                  <option
                    key={`${candidate.strategy}:${candidate.value}:${candidate.name ?? ''}`}
                    value={position}
                  >
                    {describeLocator(translate, candidate)}
                  </option>
                ))}
              </select>
            )}
          </Field>
        );
      })}

      {locatorSlots(step).map(({ slot, locator }) => (
        <CustomLocatorForm
          key={`custom-${slot}`}
          locator={locator}
          onChange={(next) => onChange(withLocator(step, slot, next))}
        />
      ))}

      {step.type === StepType.Navigate ? (
        <TextParam
          label={t('steps.edit.url')}
          value={step.url}
          onChange={(url) => onChange({ ...step, url })}
        />
      ) : null}

      {step.type === StepType.SwitchTab ? (
        <Field label={t('steps.edit.tab')}>
          {({ id }) => (
            <select
              id={id}
              className="input"
              value={step.to}
              onChange={(event) => onChange({ ...step, to: event.target.value as typeof step.to })}
            >
              <option value="new">{t('steps.edit.tabNew')}</option>
              <option value="previous">{t('steps.edit.tabPrevious')}</option>
            </select>
          )}
        </Field>
      ) : null}

      {step.type === StepType.Click ? (
        <div className="row">
          <Field label={t('steps.edit.button')}>
            {({ id }) => (
              <select
                id={id}
                className="input"
                value={step.button}
                onChange={(event) =>
                  onChange({ ...step, button: event.target.value as typeof step.button })
                }
              >
                <option value="left">{t('steps.edit.buttonLeft')}</option>
                <option value="right">{t('steps.edit.buttonRight')}</option>
                <option value="middle">{t('steps.edit.buttonMiddle')}</option>
              </select>
            )}
          </Field>
          <label className="row" style={{ gap: 6 }}>
            <input
              type="checkbox"
              checked={step.doubleClick}
              onChange={(event) => onChange({ ...step, doubleClick: event.target.checked })}
            />
            <span>{t('steps.edit.doubleClick')}</span>
          </label>
        </div>
      ) : null}

      {step.type === StepType.Fill ? (
        <FillValue step={step} variables={variables} onChange={onChange} />
      ) : null}

      {step.type === StepType.Select ? (
        <TextParam
          label={t('steps.edit.option')}
          value={step.option.value}
          onChange={(value) => onChange({ ...step, option: { ...step.option, value } })}
        />
      ) : null}

      {step.type === StepType.Check ? (
        <label className="row" style={{ gap: 6 }}>
          <input
            type="checkbox"
            checked={step.checked}
            onChange={(event) => onChange({ ...step, checked: event.target.checked })}
          />
          <span>{t('steps.edit.checked')}</span>
        </label>
      ) : null}

      {step.type === StepType.Press ? (
        <TextParam
          label={t('steps.edit.key')}
          value={step.key}
          onChange={(key) => onChange({ ...step, key })}
        />
      ) : null}

      {step.type === StepType.Upload ? (
        <Field label={t('steps.edit.files')} hint={t('steps.edit.filesHint')}>
          {({ id }) => (
            <textarea
              id={id}
              className="input"
              rows={3}
              value={step.files.join('\n')}
              onChange={(event) =>
                onChange({
                  ...step,
                  files: event.target.value.split('\n').filter((line) => line.trim() !== ''),
                })
              }
            />
          )}
        </Field>
      ) : null}

      {step.type === StepType.Assert ? (
        <AssertParams step={step} variables={variables} onChange={onChange} />
      ) : null}

      {step.type === StepType.WaitFor && step.condition.kind === 'url' ? (
        <TextParam
          label={t('steps.edit.urlContains')}
          value={step.condition.contains}
          onChange={(contains) => onChange({ ...step, condition: { kind: 'url', contains } })}
        />
      ) : null}

      {step.type === StepType.WaitFor && step.condition.kind === 'delay' ? (
        <Field label={t('steps.edit.delaySeconds')}>
          {({ id }) => (
            <input
              id={id}
              className="input"
              type="number"
              min={0.1}
              max={30}
              step={0.1}
              value={step.condition.kind === 'delay' ? step.condition.ms / 1000 : 0}
              onChange={(event) =>
                onChange({
                  ...step,
                  condition: {
                    kind: 'delay',
                    ms: Math.min(
                      30_000,
                      Math.max(1, Math.round(Number(event.target.value) * 1000)),
                    ),
                  },
                })
              }
            />
          )}
        </Field>
      ) : null}
    </div>
  );
}

function TextParam({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Field label={label}>
      {({ id }) => (
        <input id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </Field>
  );
}

/** Edits what an assertion expects: text, a variable, a count or a fragment of the URL/title. */
function AssertParams({
  step,
  variables,
  onChange,
}: StepParamsProps & { step: Extract<Step, { type: 'assert' }> }) {
  const { t } = useTranslation();
  const { check } = step;
  const set = (next: typeof check) => onChange({ ...step, check: next });

  if (check.kind === 'url' || check.kind === 'title') {
    return (
      <TextParam
        label={t(check.kind === 'url' ? 'steps.edit.urlContains' : 'steps.edit.titleContains')}
        value={check.contains}
        onChange={(contains) => set({ ...check, contains })}
      />
    );
  }
  if (check.kind === 'noFailedRequests') {
    return (
      <Field label={t('steps.edit.requestsContain')} hint={t('steps.edit.requestsContainHint')}>
        {({ id, describedBy }) => (
          <input
            id={id}
            className="input mono"
            aria-describedby={describedBy}
            value={check.urlContains ?? ''}
            onChange={(event) =>
              set(
                event.target.value === ''
                  ? { kind: 'noFailedRequests' }
                  : { kind: 'noFailedRequests', urlContains: event.target.value },
              )
            }
          />
        )}
      </Field>
    );
  }
  if (check.kind === 'count') {
    return (
      <div className="row">
        <Field label={t('steps.edit.comparison')}>
          {({ id }) => (
            <select
              id={id}
              className="input"
              value={check.comparison}
              onChange={(event) =>
                set({ ...check, comparison: event.target.value as typeof check.comparison })
              }
            >
              <option value="atLeast">{t('steps.edit.atLeast')}</option>
              <option value="equals">{t('steps.edit.exactly')}</option>
            </select>
          )}
        </Field>
        <Field label={t('steps.edit.count')}>
          {({ id }) => (
            <input
              id={id}
              className="input"
              type="number"
              min={0}
              max={1000}
              value={check.n}
              onChange={(event) =>
                set({
                  ...check,
                  n: Math.min(1000, Math.max(0, Math.round(Number(event.target.value)))),
                })
              }
            />
          )}
        </Field>
      </div>
    );
  }
  if (check.kind === 'text' || check.kind === 'value') {
    const { expected } = check;
    const known =
      expected.kind === 'variable' && variables.some(({ name }) => name === expected.name);
    return (
      <div className="stack">
        {check.kind === 'text' ? (
          <Field label={t('steps.edit.match')}>
            {({ id }) => (
              <select
                id={id}
                className="input"
                value={check.match}
                onChange={(event) =>
                  set({ ...check, match: event.target.value as typeof check.match })
                }
              >
                <option value="contains">{t('steps.edit.matchContains')}</option>
                <option value="equals">{t('steps.edit.matchEquals')}</option>
              </select>
            )}
          </Field>
        ) : null}
        <Field label={t('steps.edit.valueKind')}>
          {({ id }) => (
            <select
              id={id}
              className="input"
              value={expected.kind}
              onChange={(event) =>
                set({
                  ...check,
                  expected:
                    event.target.value === 'variable'
                      ? { kind: 'variable', name: variables[0]?.name ?? 'VALUE' }
                      : { kind: 'text', text: '' },
                })
              }
            >
              <option value="text">{t('steps.edit.valueText')}</option>
              <option value="variable">{t('steps.edit.valueVariable')}</option>
            </select>
          )}
        </Field>
        {expected.kind === 'text' ? (
          <TextParam
            label={t('steps.edit.expectedText')}
            value={expected.text}
            onChange={(text) => set({ ...check, expected: { kind: 'text', text } })}
          />
        ) : (
          <Field
            label={t('steps.edit.variable')}
            hint={known ? undefined : t('steps.edit.variableMissing', { name: expected.name })}
          >
            {({ id }) => (
              <select
                id={id}
                className="input"
                value={expected.name}
                onChange={(event) =>
                  set({ ...check, expected: { kind: 'variable', name: event.target.value } })
                }
              >
                {known ? null : <option value={expected.name}>{expected.name}</option>}
                {variables.map(({ name }) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            )}
          </Field>
        )}
      </div>
    );
  }
  return null;
}

/** Literal text or a variable (secrets are only reachable as variables). */
function FillValue({
  step,
  variables,
  onChange,
}: StepParamsProps & { step: Extract<Step, { type: 'fill' }> }) {
  const { t } = useTranslation();
  const { value } = step;
  const known = value.kind === 'variable' && variables.some(({ name }) => name === value.name);

  return (
    <div className="stack">
      <Field label={t('steps.edit.valueKind')}>
        {({ id }) => (
          <select
            id={id}
            className="input"
            value={value.kind}
            onChange={(event) =>
              onChange({
                ...step,
                value:
                  event.target.value === 'variable'
                    ? { kind: 'variable', name: variables[0]?.name ?? 'VALUE' }
                    : { kind: 'text', text: '' },
              })
            }
          >
            <option value="text">{t('steps.edit.valueText')}</option>
            <option value="variable">{t('steps.edit.valueVariable')}</option>
          </select>
        )}
      </Field>
      {value.kind === 'text' ? (
        <TextParam
          label={t('steps.edit.text')}
          value={value.text}
          onChange={(text) => onChange({ ...step, value: { kind: 'text', text } })}
        />
      ) : (
        <Field
          label={t('steps.edit.variable')}
          hint={known ? undefined : t('steps.edit.variableMissing', { name: value.name })}
        >
          {({ id }) => (
            <select
              id={id}
              className="input"
              value={value.name}
              onChange={(event) =>
                onChange({ ...step, value: { kind: 'variable', name: event.target.value } })
              }
            >
              {known ? null : <option value={value.name}>{value.name}</option>}
              {variables.map(({ name, isSecret }) => (
                <option key={name} value={name}>
                  {isSecret ? `${name} (${t('steps.edit.secret')})` : name}
                </option>
              ))}
            </select>
          )}
        </Field>
      )}
    </div>
  );
}
