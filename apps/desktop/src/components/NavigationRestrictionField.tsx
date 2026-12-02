import { useTranslation } from 'react-i18next';

interface NavigationRestrictionFieldProps {
  restricted: boolean;
  onChange: (restricted: boolean) => void;
}

/** Checkbox that keeps the test browser on the environment's allowed addresses. */
export function NavigationRestrictionField({
  restricted,
  onChange,
}: NavigationRestrictionFieldProps) {
  const { t } = useTranslation();
  return (
    <label className="row" style={{ gap: 8, alignItems: 'flex-start' }}>
      <input
        type="checkbox"
        checked={restricted}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="stack" style={{ gap: 2 }}>
        <strong>{t('environments.restrictNavigation')}</strong>
        <small className="faint">{t('environments.restrictNavigationHint')}</small>
      </span>
    </label>
  );
}
