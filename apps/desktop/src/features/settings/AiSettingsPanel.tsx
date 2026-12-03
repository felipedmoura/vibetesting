import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  type AiSharing,
  RpcMethod,
  aiSharingModes,
  type AiProviderKind,
  type AiProviderResource,
  type AiSettingsResource,
} from '@vibetesting/contracts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import { Field } from '../../components/Field.tsx';
import { Limits, cleanLine, cleanSecret, normalizeUrl } from '../../lib/input-filters.ts';
import {
  engineRequest,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { secretExists, storeSecret } from '../../lib/secrets.ts';
import { useAsync } from '../../lib/use-async.ts';

interface ProviderDraft {
  model: string;
  baseUrl: string;
  /** A new key typed by the user; empty keeps the stored one. */
  apiKey: string;
}

/** Provider, model, key and sharing choices of the AI test builder. */
export function AiSettingsPanel() {
  const { t } = useTranslation();
  const settings = useAsync(() => engineRequest(RpcMethod.AiSettingsGet), []);
  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{t('settings.ai.title')}</h2>
      </div>
      <div className="panel-body stack">
        <p className="muted" style={{ margin: 0 }}>
          {t('settings.ai.body')}
        </p>
        <ErrorBanner error={settings.error} />
        {settings.data ? <AiSettingsForm initial={settings.data} /> : null}
      </div>
    </section>
  );
}

function AiSettingsForm({ initial }: { initial: AiSettingsResource }) {
  const { t } = useTranslation();
  const [active, setActive] = useState<AiProviderKind | ''>(initial.activeProvider ?? '');
  const [sharing, setSharing] = useState<AiSharing>(initial.sharing);
  const [drafts, setDrafts] = useState<Record<string, ProviderDraft>>(() =>
    Object.fromEntries(
      initial.providers.map(({ kind, model, baseUrl }) => [kind, { model, baseUrl, apiKey: '' }]),
    ),
  );
  const [status, setStatus] = useState<'saved' | 'tested'>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<EngineRequestError>();
  const stored = useAsync(
    () =>
      Promise.all(
        initial.providers.map(
          async ({ kind, apiKeyRef }) => [kind, await secretExists(apiKeyRef)] as const,
        ),
      ).then((entries) => Object.fromEntries(entries) as Record<string, boolean>),
    [initial],
  );
  const [justStored, setJustStored] = useState<Record<string, boolean>>({});

  function edit(kind: string, change: Partial<ProviderDraft>) {
    setStatus(undefined);
    setDrafts({ ...drafts, [kind]: { ...(drafts[kind] as ProviderDraft), ...change } });
  }

  async function save(): Promise<boolean> {
    setBusy(true);
    setError(undefined);
    try {
      const keys: Record<string, boolean> = {};
      for (const provider of initial.providers) {
        const key = drafts[provider.kind]?.apiKey ?? '';
        if (key.trim() === '') continue;
        await storeSecret(provider.apiKeyRef, key.trim());
        keys[provider.kind] = true;
      }
      await engineRequest(RpcMethod.AiSettingsUpdate, {
        activeProvider: active === '' ? null : active,
        sharing,
        providers: initial.providers.map(({ kind }) => ({
          kind,
          model: drafts[kind]?.model.trim() ?? '',
          baseUrl: drafts[kind]?.baseUrl.trim() ?? '',
        })),
      });
      setJustStored({ ...justStored, ...keys });
      setDrafts(
        Object.fromEntries(
          Object.entries(drafts).map(([kind, draft]) => [kind, { ...draft, apiKey: '' }]),
        ),
      );
      setStatus('saved');
      return true;
    } catch (caught) {
      setError(toEngineRequestError(caught));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    if (!(await save())) return;
    setBusy(true);
    try {
      await engineRequest(RpcMethod.AiTest);
      setStatus('tested');
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      <Field label={t('settings.ai.active')}>
        {({ id }) => (
          <select
            id={id}
            className="select"
            style={{ maxWidth: 280 }}
            value={active}
            onChange={(event) => {
              setStatus(undefined);
              setActive(event.target.value as AiProviderKind | '');
            }}
          >
            <option value="">{t('settings.ai.none')}</option>
            {initial.providers.map(({ kind }) => (
              <option key={kind} value={kind}>
                {t(`ai.providers.${kind}`)}
              </option>
            ))}
          </select>
        )}
      </Field>

      {initial.providers
        .filter(({ kind }) => kind === active)
        .map((provider) => (
          <ProviderFields
            key={provider.kind}
            provider={provider}
            draft={drafts[provider.kind] as ProviderDraft}
            keyStored={justStored[provider.kind] ?? stored.data?.[provider.kind] ?? false}
            onChange={(change) => edit(provider.kind, change)}
          />
        ))}

      <Field label={t('settings.ai.sharing')} hint={t('settings.ai.sharingHint')}>
        {({ id, describedBy }) => (
          <select
            id={id}
            className="select"
            style={{ maxWidth: 280 }}
            value={sharing}
            aria-describedby={describedBy}
            onChange={(event) => {
              setStatus(undefined);
              setSharing(event.target.value as AiSharing);
            }}
          >
            {aiSharingModes.map((mode) => (
              <option key={mode} value={mode}>
                {t(`ai.sharing.${mode}`)}
              </option>
            ))}
          </select>
        )}
      </Field>

      <ErrorBanner error={error} />
      <div className="row">
        <button
          type="button"
          className="button button-primary"
          disabled={busy}
          onClick={() => void save()}
        >
          {t('settings.ai.save')}
        </button>
        <button
          type="button"
          className="button"
          disabled={busy || active === ''}
          onClick={() => void test()}
        >
          {busy ? t('settings.ai.testing') : t('settings.ai.test')}
        </button>
        <span className="muted" role="status">
          {status === 'saved' ? t('settings.ai.saved') : null}
          {status === 'tested' ? t('settings.ai.testOk') : null}
        </span>
      </div>
    </div>
  );
}

function ProviderFields({
  provider,
  draft,
  keyStored,
  onChange,
}: {
  provider: AiProviderResource;
  draft: ProviderDraft;
  keyStored: boolean;
  onChange: (change: Partial<ProviderDraft>) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="stack">
      {provider.isLocal ? (
        <p className="faint" style={{ margin: 0 }}>
          {t('settings.ai.local')}
        </p>
      ) : null}
      <div className="grid-2">
        <Field label={t('settings.ai.model')} tip={t('settings.ai.modelTip')}>
          {({ id }) => (
            <input
              id={id}
              className="input"
              value={draft.model}
              maxLength={Limits.model}
              spellCheck={false}
              autoCapitalize="none"
              onChange={(event) => onChange({ model: cleanLine(event.target.value, Limits.model) })}
            />
          )}
        </Field>
        <Field
          label={t('settings.ai.baseUrl')}
          hint={t('settings.ai.baseUrlHint', { url: provider.defaultBaseUrl })}
        >
          {({ id, describedBy }) => (
            <input
              id={id}
              className="input mono"
              value={draft.baseUrl}
              aria-describedby={describedBy}
              placeholder={provider.defaultBaseUrl}
              maxLength={Limits.url}
              inputMode="url"
              spellCheck={false}
              onChange={(event) => onChange({ baseUrl: event.target.value.replace(/\s/g, '') })}
              onBlur={() => onChange({ baseUrl: normalizeUrl(draft.baseUrl) })}
            />
          )}
        </Field>
      </div>
      <Field
        label={t('settings.ai.apiKey')}
        tip={t('settings.ai.apiKeyTip')}
        hint={keyStored ? t('settings.ai.apiKeyStored') : t('settings.ai.apiKeyMissing')}
      >
        {({ id, describedBy }) => (
          <input
            id={id}
            className="input mono"
            type="password"
            autoComplete="off"
            value={draft.apiKey}
            aria-describedby={describedBy}
            placeholder={keyStored ? t('settings.ai.apiKeyPlaceholder') : ''}
            spellCheck={false}
            maxLength={Limits.apiKey}
            onChange={(event) => onChange({ apiKey: cleanSecret(event.target.value) })}
          />
        )}
      </Field>
    </div>
  );
}
