import { useTranslation } from 'react-i18next';
import type { EngineRequestError } from '../lib/engine-client.ts';

export function ErrorBanner({ error }: { error: EngineRequestError | undefined }) {
  const { t } = useTranslation();
  if (!error) return null;
  return (
    <div className="banner" role="alert">
      {t(error.key, { defaultValue: t('errors.internal') })}
    </div>
  );
}
