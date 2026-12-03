import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import { Field } from './Field.tsx';

interface PromptDialogProps {
  open: boolean;
  title: string;
  label: string;
  initialValue?: string;
  placeholder?: string | undefined;
  maxLength?: number;
  confirmLabel: string;
  /** Translation key of an error to show under the field. */
  errorKey?: string | undefined;
  onConfirm: (value: string) => void;
  onCancel: () => void;
}

/** Asks for one line of text. The field starts focused; Enter confirms, Escape cancels. */
export function PromptDialog({
  open,
  title,
  label,
  initialValue = '',
  placeholder,
  maxLength = 120,
  confirmLabel,
  errorKey,
  onConfirm,
  onCancel,
}: PromptDialogProps) {
  const { t } = useTranslation();
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);

  return (
    <dialog ref={dialog} className="dialog" onCancel={onCancel} aria-labelledby={titleId}>
      {open ? (
        <PromptForm
          key={initialValue}
          titleId={titleId}
          title={title}
          label={label}
          initialValue={initialValue}
          placeholder={placeholder}
          maxLength={maxLength}
          confirmLabel={confirmLabel}
          errorKey={errorKey}
          cancelLabel={t('common.cancel')}
          onConfirm={onConfirm}
          onCancel={onCancel}
        />
      ) : null}
    </dialog>
  );
}

interface PromptFormProps extends Omit<PromptDialogProps, 'open'> {
  titleId: string;
  cancelLabel: string;
}

function PromptForm({
  titleId,
  title,
  label,
  initialValue = '',
  placeholder,
  maxLength = 120,
  confirmLabel,
  cancelLabel,
  errorKey,
  onConfirm,
  onCancel,
}: PromptFormProps) {
  const [value, setValue] = useState(initialValue);
  const trimmed = value.trim();

  function submit(event: FormEvent) {
    event.preventDefault();
    if (trimmed) onConfirm(trimmed);
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="dialog-body stack">
        <h2 id={titleId}>{title}</h2>
        <Field label={label} errorKey={errorKey}>
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              className="input"
              value={value}
              maxLength={maxLength}
              placeholder={placeholder}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              autoComplete="off"
              autoFocus
              onChange={(event) => setValue(event.target.value)}
            />
          )}
        </Field>
      </div>
      <div className="dialog-actions">
        <button type="button" className="button" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button type="submit" className="button button-primary" disabled={!trimmed}>
          {confirmLabel}
        </button>
      </div>
    </form>
  );
}
