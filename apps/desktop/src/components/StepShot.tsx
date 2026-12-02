import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { StepShotResource } from '@vibetesting/contracts';
import { useAsync } from '../lib/use-async.ts';
import { ErrorBanner } from './ErrorBanner.tsx';

/** Where the pictures taken while recording come from. */
export interface StepShotSource {
  has: (stepId: string) => boolean;
  load: (stepId: string) => Promise<StepShotResource>;
}

/** Button that shows what the page looked like right after a recorded step. */
export function StepShot({ stepId, source }: { stepId: string; source: StepShotSource }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  if (!source.has(stepId)) return null;

  return (
    <>
      <button
        type="button"
        className="button button-small"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? t('steps.shot.hide') : t('steps.shot.show')}
      </button>
      {open ? <ShotImage stepId={stepId} source={source} /> : null}
    </>
  );
}

function ShotImage({ stepId, source }: { stepId: string; source: StepShotSource }) {
  const { t } = useTranslation();
  const shot = useAsync(() => source.load(stepId), [stepId]);
  return (
    <div className="step-shot">
      <ErrorBanner error={shot.error} />
      {shot.loading ? (
        <span className="muted" role="status">
          {t('steps.shot.loading')}
        </span>
      ) : null}
      {shot.data ? (
        <img
          src={`data:${shot.data.mimeType};base64,${shot.data.dataBase64}`}
          alt={t('steps.shot.alt')}
          draggable={false}
        />
      ) : null}
    </div>
  );
}
