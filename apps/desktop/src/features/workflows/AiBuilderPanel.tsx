import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  ErrorCode,
  RpcMethod,
  RpcNotification,
  type AiDraftResource,
  type AiPhase,
  type EnvironmentResource,
  type RecorderDraftResource,
  type WorkflowResource,
} from '@vibetesting/contracts';
import { InfoTip } from '../../components/InfoTip.tsx';
import { cleanText } from '../../lib/input-filters.ts';
import { ErrorBanner } from '../../components/ErrorBanner.tsx';
import {
  engineRequest,
  onEngineNotification,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';
import { diffSteps, type StepDiff } from '../../lib/step-diff.ts';
import { useAsync } from '../../lib/use-async.ts';
import { SaveRecordingForm } from './SaveRecordingForm.tsx';

/** How many of the newest stored pages are ticked at first. */
const DEFAULT_PAGES = 3;
const MAX_PAGES = 8;

interface Revision {
  draft: AiDraftResource;
  /** Bumped for each draft so the review form starts from its steps. */
  key: number;
  recordingId: string;
}

const revisionOf = (draft: AiDraftResource, key: number): Revision => ({
  draft,
  key,
  recordingId: crypto.randomUUID(),
});

interface AiBuilderPanelProps {
  environment: EnvironmentResource | undefined;
  onEnvironmentChanged: () => void;
  onSaved: (workflow: WorkflowResource) => void;
}

/** Describe a test in words, review the AI's draft, refine it and save it. */
export function AiBuilderPanel({
  environment,
  onEnvironmentChanged,
  onSaved,
}: AiBuilderPanelProps) {
  const { t } = useTranslation();
  const settings = useAsync(() => engineRequest(RpcMethod.AiSettingsGet), []);
  const pages = useAsync(
    () =>
      environment
        ? engineRequest(RpcMethod.PagesList, { environmentId: environment.id })
        : Promise.resolve([]),
    [environment?.id],
  );
  const [instruction, setInstruction] = useState('');
  const [overrides, setOverrides] = useState<Record<string, boolean>>({});
  const [phase, setPhase] = useState<AiPhase>();
  const [error, setError] = useState<EngineRequestError>();
  const [consent, setConsent] = useState<{ pageUrls: string[]; run: () => void }>();
  const [current, setCurrent] = useState<Revision>();
  const [previous, setPrevious] = useState<Revision[]>([]);
  const [diff, setDiff] = useState<StepDiff>();

  useEffect(() => {
    const subscription = onEngineNotification(RpcNotification.AiProgress, ({ phase: next }) =>
      setPhase(next),
    );
    return () => void subscription.then((unlisten) => unlisten());
  }, []);

  const provider = settings.data?.providers.find(
    ({ kind }) => kind === settings.data?.activeProvider,
  );
  const stored = pages.data ?? [];
  const chosenUrls = stored
    .filter(({ url }, index) => overrides[url] ?? index < DEFAULT_PAGES)
    .map(({ url }) => url)
    .slice(0, MAX_PAGES);
  const sharingNever = settings.data?.sharing === 'never';
  const working = phase !== undefined;

  async function request(params: {
    instruction: string;
    steps?: AiDraftResource['steps'];
    shareConfirmed: boolean;
  }): Promise<AiDraftResource | undefined> {
    if (!environment) return undefined;
    const pageUrls = sharingNever ? [] : chosenUrls;
    setError(undefined);
    setConsent(undefined);
    setPhase('calling');
    try {
      return await engineRequest(RpcMethod.AiDraft, {
        environmentId: environment.id,
        instruction: params.instruction,
        pageUrls,
        shareConfirmed: params.shareConfirmed,
        ...(params.steps ? { steps: params.steps } : {}),
        ...(current ? { conversationId: current.draft.conversationId } : {}),
      });
    } catch (caught) {
      const failure = toEngineRequestError(caught);
      if (failure.key === ErrorCode.AiConsentRequired) {
        setConsent({ pageUrls, run: () => void create(params.instruction, true) });
      } else if (failure.key !== ErrorCode.AiCancelled) {
        setError(failure);
      }
      return undefined;
    } finally {
      setPhase(undefined);
    }
  }

  async function create(text: string, shareConfirmed: boolean) {
    const draft = await request({ instruction: text, shareConfirmed });
    if (draft) {
      setCurrent(revisionOf(draft, (current?.key ?? 0) + 1));
      setPrevious([]);
      setDiff(undefined);
    }
  }

  async function refine(text: string, steps: AiDraftResource['steps']) {
    if (!current) return false;
    const draft = await request({ instruction: text, steps, shareConfirmed: true });
    if (!draft) return false;
    setPrevious([...previous, { ...current, draft: { ...current.draft, steps } }]);
    setDiff(diffSteps(steps, draft.steps));
    setCurrent(revisionOf(draft, current.key + 1));
    return true;
  }

  function undo() {
    const last = previous.at(-1);
    if (!last) return;
    setPrevious(previous.slice(0, -1));
    setCurrent({ ...last, key: (current?.key ?? 0) + 1 });
    setDiff(undefined);
  }

  function discard() {
    setCurrent(undefined);
    setPrevious([]);
    setDiff(undefined);
    setConsent(undefined);
  }

  const reviewDraft = useMemo<RecorderDraftResource | undefined>(
    () =>
      current && environment
        ? {
            recordingId: current.recordingId,
            environmentId: environment.id,
            steps: current.draft.steps,
            warnings: [],
            stepShots: [],
          }
        : undefined,
    [current, environment],
  );

  if (settings.data && !provider) {
    return (
      <section className="panel">
        <div className="panel-head">
          <h2>{t('builder.title')}</h2>
        </div>
        <div className="panel-body">
          <p className="faint" style={{ margin: 0 }}>
            {t('builder.notConfigured')}
          </p>
        </div>
      </section>
    );
  }

  if (current && reviewDraft) {
    return (
      <SaveRecordingForm
        key={current.key}
        draft={reviewDraft}
        environment={environment}
        onEnvironmentChanged={onEnvironmentChanged}
        onSaved={(workflow) => {
          discard();
          onSaved(workflow);
        }}
        onDiscard={discard}
        initialName={current.draft.name}
        header={
          <DraftNotes
            draft={current.draft}
            diff={diff}
            onUndo={previous.length > 0 ? undo : undefined}
          />
        }
        footer={(steps) => (
          <RefineBox
            working={working}
            phase={phase}
            error={error}
            onRefine={(text) => refine(text, steps)}
            onCancel={() => void engineRequest(RpcMethod.AiCancel)}
          />
        )}
      />
    );
  }

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>{t('builder.title')}</h2>
      </div>
      <div className="panel-body stack">
        <p className="muted" style={{ margin: 0 }}>
          {t('builder.hint')}
        </p>
        <div className="field">
          <span className="field-label">
            <label htmlFor="ai-instruction">{t('builder.prompt')}</label>
            <InfoTip text={t('builder.promptTip')} />
            {instruction.length >= 3200 ? (
              <span className="field-counter" data-full={instruction.length >= 4000 || undefined}>
                {t('common.counter', { count: instruction.length, max: 4000 })}
              </span>
            ) : null}
          </span>
          <textarea
            id="ai-instruction"
            className="input"
            rows={3}
            maxLength={4000}
            value={instruction}
            placeholder={t('builder.placeholder')}
            onChange={(event) => setInstruction(cleanText(event.target.value, 4000))}
          />
        </div>
        {!sharingNever ? (
          <fieldset className="stack" style={{ border: 0, padding: 0, margin: 0 }}>
            <legend className="field-label">{t('builder.pages')}</legend>
            {stored.length === 0 ? (
              <p className="faint" style={{ margin: 0 }}>
                {t('builder.noPages')}
              </p>
            ) : (
              <>
                <p className="faint" style={{ margin: 0 }}>
                  {t('builder.pagesHint')}
                </p>
                {stored.map(({ url, title }) => (
                  <label key={url} className="row">
                    <input
                      type="checkbox"
                      checked={chosenUrls.includes(url)}
                      onChange={(event) =>
                        setOverrides({ ...overrides, [url]: event.target.checked })
                      }
                    />
                    <span>
                      {title === '' ? url : title} <span className="faint mono">{url}</span>
                    </span>
                  </label>
                ))}
              </>
            )}
          </fieldset>
        ) : null}
        {consent && provider ? (
          <div className="banner banner-warning stack" role="alert">
            <strong>{t('builder.consentTitle')}</strong>
            <span>
              {t('builder.consentBody', {
                count: consent.pageUrls.length,
                provider: t(`ai.providers.${provider.kind}`),
              })}
            </span>
            <button
              type="button"
              className="button button-primary"
              style={{ alignSelf: 'flex-start' }}
              onClick={consent.run}
            >
              {t('builder.consentSend')}
            </button>
          </div>
        ) : null}
        <ErrorBanner error={error} />
        <div className="row">
          <button
            type="button"
            className="button button-primary"
            disabled={working || instruction.trim() === '' || !environment}
            onClick={() => void create(instruction, false)}
          >
            {t('builder.send')}
          </button>
          {working ? (
            <>
              <button
                type="button"
                className="button"
                onClick={() => void engineRequest(RpcMethod.AiCancel)}
              >
                {t('builder.cancel')}
              </button>
              <span className="muted" role="status">
                {t(`builder.working.${phase}`)}
              </span>
            </>
          ) : null}
        </div>
      </div>
    </section>
  );
}

function DraftNotes({
  draft,
  diff,
  onUndo,
}: {
  draft: AiDraftResource;
  diff: StepDiff | undefined;
  onUndo: (() => void) | undefined;
}) {
  const { t } = useTranslation();
  return (
    <div className="stack">
      <strong>{t('builder.reviewTitle')}</strong>
      {diff ? (
        <p className="row" style={{ margin: 0 }}>
          <span role="status">
            {diff.added + diff.changed + diff.removed === 0
              ? t('builder.noChange')
              : t('builder.diff', { ...diff })}
          </span>
          {onUndo ? (
            <button type="button" className="button button-small" onClick={onUndo}>
              {t('builder.undo')}
            </button>
          ) : null}
        </p>
      ) : null}
      {draft.needsInput.length > 0 ? (
        <div className="banner banner-warning stack">
          <strong>{t('builder.needsInput')}</strong>
          <ul className="warning-list">
            {draft.needsInput.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {draft.warnings.length > 0 ? (
        <ul className="warning-list">
          {draft.warnings.map((warning) => (
            <li key={`${warning.stepId}-${warning.key}`} className="banner banner-warning">
              {t('builder.warningStep', {
                index: draft.steps.findIndex(({ id }) => id === warning.stepId) + 1,
                text: t(warning.key),
              })}
            </li>
          ))}
        </ul>
      ) : null}
      {draft.notes.length > 0 ? (
        <div>
          <strong>{t('builder.notes')}</strong>
          <ul className="warning-list">
            {draft.notes.map((note) => (
              <li key={note} className="faint">
                {note}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className="faint" style={{ margin: 0 }}>
        {draft.sharedPageUrls.length > 0
          ? `${t('builder.shared', { pages: draft.sharedPageUrls.join(', ') })} · `
          : ''}
        {t('builder.usage', { input: draft.usage.inputTokens, output: draft.usage.outputTokens })}
      </p>
    </div>
  );
}

function RefineBox({
  working,
  phase,
  error,
  onRefine,
  onCancel,
}: {
  working: boolean;
  phase: AiPhase | undefined;
  error: EngineRequestError | undefined;
  onRefine: (instruction: string) => Promise<boolean>;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState('');

  // Not a nested form: this sits inside the review form, where Enter would save the test.
  async function send() {
    if (await onRefine(text)) setText('');
  }

  return (
    <div className="stack">
      <label className="field">
        <span className="field-label">{t('builder.refine')}</span>
        <input
          className="input"
          value={text}
          placeholder={t('builder.refinePlaceholder')}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            if (!working && text.trim() !== '') void send();
          }}
        />
      </label>
      <ErrorBanner error={error} />
      <div className="row">
        <button
          type="button"
          className="button"
          disabled={working || text.trim() === ''}
          onClick={() => void send()}
        >
          {t('builder.refineSend')}
        </button>
        {working ? (
          <>
            <button type="button" className="button" onClick={onCancel}>
              {t('builder.cancel')}
            </button>
            <span className="muted" role="status">
              {t(`builder.working.${phase}`)}
            </span>
          </>
        ) : null}
      </div>
    </div>
  );
}
