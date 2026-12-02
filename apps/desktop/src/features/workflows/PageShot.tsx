import { useTranslation } from 'react-i18next';
import type { PageScreenshotResource } from '@vibetesting/contracts';
import type { FieldChoice } from '../../lib/page-fields.ts';

interface PageShotProps {
  screenshot: PageScreenshotResource;
  /** Every field of the page in display order; its position is the number shown. */
  choices: readonly FieldChoice[];
  active: number | undefined;
  onActivate: (index: number | undefined) => void;
}

/** The page picture with a numbered frame over each field, matching the list below. */
export function PageShot({ screenshot, choices, active, onActivate }: PageShotProps) {
  const { t } = useTranslation();
  return (
    <div className="page-shot" role="group" aria-label={t('pageFields.shotLabel')}>
      <div
        className="page-shot-canvas"
        style={{ aspectRatio: `${screenshot.width} / ${screenshot.height}` }}
      >
        <img
          src={`data:image/jpeg;base64,${screenshot.data}`}
          alt={t('pageFields.shotAlt')}
          draggable={false}
        />
        {choices.map((choice, index) => {
          const { box } = choice.field;
          if (!box) return null;
          const title = choice.field.label ?? choice.field.name ?? choice.field.kind;
          return (
            <button
              key={index}
              type="button"
              className="page-shot-box"
              data-active={active === index || undefined}
              data-included={choice.include || undefined}
              aria-label={t('pageFields.shotField', { number: index + 1, title })}
              style={{
                left: `${box.x * 100}%`,
                top: `${box.y * 100}%`,
                width: `${box.width * 100}%`,
                height: `${box.height * 100}%`,
              }}
              onMouseEnter={() => onActivate(index)}
              onMouseLeave={() => onActivate(undefined)}
              onFocus={() => onActivate(index)}
              onBlur={() => onActivate(undefined)}
            >
              <span className="page-shot-number">{index + 1}</span>
              {choice.include && isNamed(choice) ? (
                <span className="page-shot-name mono">{choice.variableName}</span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function isNamed(choice: FieldChoice): boolean {
  return (
    choice.variableName !== '' &&
    choice.field.kind !== 'select' &&
    choice.field.kind !== 'checkbox' &&
    choice.field.kind !== 'radio'
  );
}
