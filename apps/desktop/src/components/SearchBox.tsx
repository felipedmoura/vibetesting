import { useId } from 'react';
import { useTranslation } from 'react-i18next';

interface SearchBoxProps {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  /** Accessible name; defaults to the placeholder. */
  label?: string;
}

/** Search field with a clear button; filtering itself is done by the caller. */
export function SearchBox({ value, onChange, placeholder, label }: SearchBoxProps) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className="search-box">
      <svg viewBox="0 0 20 20" width="14" height="14" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" strokeWidth="1.8" />
        <path d="m13 13 4 4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
      <input
        id={id}
        type="search"
        className="search-input"
        value={value}
        maxLength={100}
        placeholder={placeholder}
        aria-label={label ?? placeholder}
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onChange('');
        }}
      />
      {value ? (
        <button
          type="button"
          className="search-clear"
          aria-label={t('common.clearSearch')}
          onClick={() => onChange('')}
        >
          ×
        </button>
      ) : null}
    </div>
  );
}
