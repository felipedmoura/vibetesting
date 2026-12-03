import { useId, type ReactElement, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { InfoTip } from './InfoTip.tsx';

interface FieldProps {
  label: string;
  hint?: string | undefined;
  /** Longer explanation shown in a "?" bubble next to the label. */
  tip?: string | undefined;
  /** Translation key of a validation error. */
  errorKey?: string | undefined;
  children: (props: { id: string; invalid: boolean; describedBy?: string }) => ReactElement;
  trailing?: ReactNode;
}

/** Label, control, hint and translated validation error, accessibly linked. */
export function Field({ label, hint, tip, errorKey, children, trailing }: FieldProps) {
  const { t } = useTranslation();
  const id = useId();
  const messageId = `${id}-message`;
  const hasMessage = Boolean(errorKey ?? hint);

  return (
    <label className="field" htmlFor={id}>
      <span>
        {label}
        {tip ? <InfoTip text={tip} label={t('common.moreInfoAbout', { name: label })} /> : null}
        {trailing}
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
    </label>
  );
}
