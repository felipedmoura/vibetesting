import { useId, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from './InfoTip.tsx';

interface FieldProps {
  label: string;
  hint?: string | undefined;
  /** Longer explanation shown in a "?" bubble next to the label. */
  tip?: string | undefined;
  /** Shows "used/max" once the text gets close to its limit. */
  counter?: { value: number; max: number } | undefined;
  /** Translation key of a validation error. */
  errorKey?: string | undefined;
  children: (props: { id: string; invalid: boolean; describedBy?: string }) => ReactElement;
  trailing?: ReactNode;
}

/** Label, control, hint and translated validation error, accessibly linked. */
export function Field({ label, hint, tip, counter, errorKey, children, trailing }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const messageId = `${id}-message`;
  const hasMessage = Boolean(errorKey ?? hint);

  return (
    <div className="field">
      <span className="field-label">
        <label htmlFor={id}>{label}</label>
        {tip ? <InfoTip text={tip} label={t('common.moreInfoAbout', { name: label })} /> : null}
        {trailing}
        {counter && counter.value >= counter.max * 0.8 ? (
          <span
            className="field-counter"
            data-full={counter.value >= counter.max || undefined}
            aria-live="polite"
          >
            {t('common.counter', { count: counter.value, max: counter.max })}
          </span>
        ) : null}
      </span>
      {children({
        id,
        invalid: Boolean(errorKey),
        ...(hasMessage ? { describedBy: messageId } : {}),
      })}
      {errorKey ? (
        <small id={messageId} className="field-error">
          {t(errorKey)}
        </small>
      ) : hint ? (
        <small id={messageId}>{hint}</small>
      ) : null}
    </div>
  );
}
