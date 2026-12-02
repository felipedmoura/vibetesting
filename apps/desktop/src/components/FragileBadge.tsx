import { useId } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * "Fragile" marker with a tooltip that opens on hover and on keyboard focus,
 * explaining why a CSS selector is risky and what to do about it.
 */
export function FragileBadge() {
  const { t } = useTranslation();
  const tipId = useId();
  return (
    <span className="tag has-tip" data-kind="staging" tabIndex={0} aria-describedby={tipId}>
      {t('steps.fragile')}
      <span id={tipId} role="tooltip" className="tip">
        {t('steps.fragileHint')}
      </span>
    </span>
  );
}
