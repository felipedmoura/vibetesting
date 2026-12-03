import { useTranslation } from 'react-i18next';

export interface Crumb {
  label: string;
  /** Absent for the page the user is on. */
  onSelect?: () => void;
}

/** Where the user is, with a link back to every level above. */
export function Breadcrumbs({ items }: { items: readonly Crumb[] }) {
  const { t } = useTranslation();
  return (
    <nav className="breadcrumbs" aria-label={t('breadcrumbs.label')}>
      <ol>
        {items.map((item, index) => {
          const last = index === items.length - 1;
          return (
            <li key={`${index}:${item.label}`}>
              {item.onSelect && !last ? (
                <button type="button" className="crumb" onClick={item.onSelect}>
                  {item.label}
                </button>
              ) : (
                <span className="crumb" aria-current={last ? 'page' : undefined}>
                  {item.label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
