import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

interface FilterMenuProps {
  /** How many filters differ from their default; shown on the button. */
  activeCount: number;
  onClear: () => void;
  children: ReactNode;
}

/** A "Filters" button that opens a small panel of controls and shows how many are active. */
export function FilterMenu({ activeCount, onClear, children }: FilterMenuProps) {
  const { t } = useTranslation();
  const id = useId();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent) {
        if (event.key === 'Escape') setOpen(false);
      } else if (root.current && !root.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', close);
    };
  }, [open]);

  return (
    <div className="filter-menu" ref={root}>
      <button
        type="button"
        className="button button-small"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        {t('common.filters')}
        {activeCount > 0 ? <span className="filter-count">{activeCount}</span> : null}
      </button>
      {open ? (
        <div id={id} className="filter-panel" role="group" aria-label={t('common.filters')}>
          <div className="stack">{children}</div>
          <button
            type="button"
            className="button button-ghost button-small"
            disabled={activeCount === 0}
            onClick={onClear}
          >
            {t('common.clearFilters')}
          </button>
        </div>
      ) : null}
    </div>
  );
}
