import { useId, useState, type KeyboardEvent } from 'react';
import { useTranslation } from 'react-i18next';

interface InfoTipProps {
  /** The explanation shown in the bubble. */
  text: string;
  /** Accessible name of the "?" button; defaults to a generic one. */
  label?: string;
}

/**
 * A small "?" that explains a field or tool. The bubble opens on hover and focus, stays open
 * after a click, and closes with Escape; it is linked to the button for screen readers.
 */
export function InfoTip({ text, label }: InfoTipProps) {
  const { t } = useTranslation();
  const id = useId();
  const [pinned, setPinned] = useState(false);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') setPinned(false);
  }

  return (
    <span className="info-tip" data-pinned={pinned || undefined} onKeyDown={onKeyDown}>
      <button
        type="button"
        className="info-tip-button"
        aria-label={label ?? t('common.moreInfo')}
        aria-describedby={id}
        aria-expanded={pinned}
        onClick={(event) => {
          // Inside a label, a click must not also focus or toggle the control it labels.
          event.preventDefault();
          event.stopPropagation();
          setPinned(!pinned);
        }}
      >
        ?
      </button>
      <span role="tooltip" id={id} className="info-tip-body">
        {text}
      </span>
    </span>
  );
}
