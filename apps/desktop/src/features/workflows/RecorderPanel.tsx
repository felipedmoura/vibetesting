import { useTranslation } from 'react-i18next';
import { recorderWarningLabel, type RecorderWarning } from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import { StepsView } from '../../components/StepsView.tsx';

interface RecorderPanelProps {
  steps: readonly Step[];
  warnings: readonly RecorderWarning[];
  onStop: () => void;
}

/** Live view of a recording in progress: the steps appear as the user acts in the browser. */
export function RecorderPanel({ steps, warnings, onStop }: RecorderPanelProps) {
  const { t } = useTranslation();
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>
          <span className="rec-dot" aria-hidden="true" /> {t('recorder.recording')}
        </h2>
        <button type="button" className="button button-primary" onClick={onStop}>
          {t('recorder.stop')}
        </button>
      </div>
      <div className="panel-body stack">
        <p className="muted" style={{ margin: 0 }}>
          {t('recorder.recordingHint')}
        </p>
        <Warnings warnings={warnings} />
        {steps.length === 0 ? (
          <p className="faint" style={{ margin: 0 }} aria-live="polite">
            {t('recorder.noStepsYet')}
          </p>
        ) : (
          <div aria-live="polite">
            <StepsView steps={steps} />
          </div>
        )}
      </div>
    </section>
  );
}

export function Warnings({ warnings }: { warnings: readonly RecorderWarning[] }) {
  const { t } = useTranslation();
  if (warnings.length === 0) return null;
  return (
    <ul className="warning-list">
      {warnings.map((warning) => (
        <li key={warning} className="banner banner-warning">
          {t(recorderWarningLabel(warning))}
        </li>
      ))}
    </ul>
  );
}
