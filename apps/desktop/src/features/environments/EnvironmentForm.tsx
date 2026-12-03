import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  EnvironmentKind,
  RpcMethod,
  environmentKindLabel,
  environmentKinds,
  type EnvironmentResource,
} from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { NavigationRestrictionField } from '../../components/NavigationRestrictionField.tsx';
import { Limits, cleanLine, normalizeDomains, normalizeUrl } from '../../lib/input-filters.ts';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';

interface EnvironmentFormProps {
  projectId: string;
  environment?: EnvironmentResource;
  onSaved: (environment: EnvironmentResource) => void;
  onCancel: () => void;
}

function parseDomains(text: string): string[] {
  return text
    .split(/[\s,]+/)
    .map((domain) => domain.trim())
    .filter(Boolean);
}

/** First issue on `allowedDomains` or any of its items. */
function domainIssue(error: EngineRequestError | undefined): string | undefined {
  return error?.issues.find((issue) => issue.path.startsWith('allowedDomains'))?.key;
}

export function EnvironmentForm({
  projectId,
  environment,
  onSaved,
  onCancel,
}: EnvironmentFormProps) {
  const { t } = useTranslation();
  const [name, setName] = useState(environment?.name ?? '');
  const [kind, setKind] = useState<EnvironmentKind>(environment?.kind ?? EnvironmentKind.Staging);
  const [baseUrl, setBaseUrl] = useState(environment?.baseUrl ?? '');
  const [restrictNavigation, setRestrictNavigation] = useState(
    environment?.restrictNavigation ?? true,
  );
  const [domains, setDomains] = useState(environment?.allowedDomains.join('\n') ?? '');
  const [error, setError] = useState<EngineRequestError>();
  const [saving, setSaving] = useState(false);

  async function save(): Promise<EnvironmentResource> {
    const allowedDomains = parseDomains(domains);
    if (environment) {
      return engineRequest(RpcMethod.EnvironmentsUpdate, {
        id: environment.id,
        ...(name !== environment.name ? { name } : {}),
        ...(kind !== environment.kind ? { kind } : {}),
        ...(baseUrl !== environment.baseUrl ? { baseUrl } : {}),
        ...(allowedDomains.join('\n') !== environment.allowedDomains.join('\n')
          ? { allowedDomains }
          : {}),
        ...(restrictNavigation !== environment.restrictNavigation ? { restrictNavigation } : {}),
      });
    }
    return engineRequest(RpcMethod.EnvironmentsCreate, {
      projectId,
      name,
      kind,
      baseUrl,
      allowedDomains,
      restrictNavigation,
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError(undefined);
    try {
      onSaved(await save());
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setSaving(false);
    }
  }

  return (
    <form className="stack" onSubmit={(event) => void submit(event)} noValidate>
      <div className="grid-2">
        <Field
          label={t('environments.name')}
          counter={{ value: name.length, max: Limits.name }}
          errorKey={error?.issueFor('name')}
        >
          {({ id, invalid, describedBy }) => (
            <input
              id={id}
              className="input"
              value={name}
              maxLength={Limits.name}
              placeholder={t('environments.namePlaceholder')}
              onChange={(event) => setName(cleanLine(event.target.value))}
              aria-invalid={invalid}
              aria-describedby={describedBy}
              autoFocus={!environment}
            />
          )}
        </Field>
        <Field label={t('environments.kindLabel')}>
          {({ id }) => (
            <select
              id={id}
              className="select"
              value={kind}
              onChange={(event) => setKind(event.target.value as EnvironmentKind)}
            >
              {environmentKinds.map((option) => (
                <option key={option} value={option}>
                  {t(environmentKindLabel(option))}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field
        label={t('environments.baseUrl')}
        tip={t('environments.baseUrlTip')}
        errorKey={error?.issueFor('baseUrl')}
      >
        {({ id, invalid, describedBy }) => (
          <input
            id={id}
            className="input mono"
            inputMode="url"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={Limits.url}
            value={baseUrl}
            onChange={(event) => setBaseUrl(event.target.value.replace(/\s/g, ''))}
            onBlur={() => setBaseUrl(normalizeUrl(baseUrl))}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            placeholder="https://staging.example.com"
          />
        )}
      </Field>
      <NavigationRestrictionField
        restricted={restrictNavigation}
        onChange={setRestrictNavigation}
      />
      <Field
        label={t('environments.allowedDomains')}
        tip={t('environments.domainsTip')}
        hint={
          restrictNavigation
            ? t('environments.allowedDomainsHint')
            : t('environments.allowedDomainsUnused')
        }
        errorKey={domainIssue(error)}
      >
        {({ id, invalid, describedBy }) => (
          <textarea
            id={id}
            className="textarea mono"
            disabled={!restrictNavigation}
            value={domains}
            spellCheck={false}
            autoCapitalize="none"
            onChange={(event) => setDomains(event.target.value)}
            onBlur={() => setDomains(normalizeDomains(domains))}
            aria-invalid={invalid}
            aria-describedby={describedBy}
            placeholder={'auth.example.com\n*.example-cdn.com'}
          />
        )}
      </Field>
      {kind === EnvironmentKind.Production ? (
        <div className="banner banner-warning">{t('environments.productionWarning')}</div>
      ) : null}
      {error && error.issues.length === 0 ? <ErrorBanner error={error} /> : null}
      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="button button-ghost" onClick={onCancel}>
          {t('common.cancel')}
        </button>
        <button type="submit" className="button button-primary" disabled={saving}>
          {saving ? t('common.saving') : environment ? t('common.save') : t('environments.create')}
        </button>
      </div>
    </form>
  );
}
