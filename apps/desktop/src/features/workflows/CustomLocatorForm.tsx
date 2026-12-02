import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LocatorStrategy, type Locator, type LocatorCandidate } from '@vibetesting/workflow-schema';
import { customLocatorProblem, withCustomLocator } from '../../lib/step-editing.ts';

const strategies = [
  LocatorStrategy.Role,
  LocatorStrategy.Label,
  LocatorStrategy.Text,
  LocatorStrategy.TestId,
  LocatorStrategy.Css,
] as const;

interface CustomLocatorFormProps {
  locator: Locator;
  onChange: (locator: Locator) => void;
}

/** Lets the user write a locator by hand; it becomes the first choice and the others stay as backups. */
export function CustomLocatorForm({ locator, onChange }: CustomLocatorFormProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [strategy, setStrategy] = useState<LocatorCandidate['strategy']>(LocatorStrategy.Css);
  const [value, setValue] = useState('');
  const [name, setName] = useState('');

  if (!open) {
    return (
      <button
        type="button"
        className="button button-small"
        style={{ alignSelf: 'flex-start' }}
        onClick={() => setOpen(true)}
      >
        {t('steps.edit.customLocator')}
      </button>
    );
  }

  const candidate: LocatorCandidate = {
    strategy,
    value: value.trim(),
    ...(strategy === LocatorStrategy.Role && name.trim() ? { name: name.trim() } : {}),
  };
  const invalid = customLocatorProblem(candidate) !== undefined;

  return (
    <div className="stack custom-locator" role="group" aria-label={t('steps.edit.customLocator')}>
      <div className="page-field-inputs">
        <label className="field">
          <span>{t('steps.edit.customStrategy')}</span>
          <select
            className="input"
            value={strategy}
            onChange={(event) => setStrategy(event.target.value as typeof strategy)}
          >
            {strategies.map((option) => (
              <option key={option} value={option}>
                {t(`steps.edit.strategy.${option}`)}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>{t(`steps.edit.customValue.${strategy}`)}</span>
          <input
            className="input mono"
            value={value}
            aria-invalid={value !== '' && invalid}
            onChange={(event) => setValue(event.target.value)}
            autoFocus
          />
        </label>
        {strategy === LocatorStrategy.Role ? (
          <label className="field">
            <span>{t('steps.edit.customName')}</span>
            <input
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
        ) : null}
      </div>
      <p className="faint" style={{ margin: 0 }}>
        {t('steps.edit.customHint')}
      </p>
      <div className="row">
        <button
          type="button"
          className="button button-primary button-small"
          disabled={invalid}
          onClick={() => {
            onChange(withCustomLocator(locator, candidate));
            setOpen(false);
            setValue('');
            setName('');
          }}
        >
          {t('steps.edit.customUse')}
        </button>
        <button type="button" className="button button-small" onClick={() => setOpen(false)}>
          {t('common.cancel')}
        </button>
      </div>
    </div>
  );
}
