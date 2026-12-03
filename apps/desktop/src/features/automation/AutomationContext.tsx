import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  RecorderStatus,
  RpcMethod,
  RpcNotification,
  RunStatus,
  type RecorderDraftResource,
  type RecorderStateResource,
  type RecorderWarning,
  type RunResource,
  type RunStepResource,
  type RunSummaryResource,
} from '@vibetesting/contracts';
import type { Step } from '@vibetesting/workflow-schema';
import {
  engineRequest,
  onEngineNotification,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';

const IDLE: RecorderStateResource = {
  status: RecorderStatus.Idle,
  environmentId: null,
  stepCount: 0,
};

interface AutomationValue {
  recorder: RecorderStateResource;
  /** Steps captured so far in the current recording (live). */
  liveSteps: readonly Step[];
  liveWarnings: readonly RecorderWarning[];
  /** The finished recording awaiting a name; null when there is none. */
  draft: RecorderDraftResource | null;
  startRecording: (environmentId: string) => Promise<void>;
  stopRecording: () => Promise<void>;
  discardDraft: () => void;

  /** The run being watched: the running one, or the last one that finished. */
  run: RunResource | undefined;
  /** Increments whenever a run ends, so history lists can reload. */
  runsVersion: number;
  startRun: (workflowId: string, headless: boolean, useDataset?: boolean) => Promise<void>;
  cancelRun: () => Promise<void>;
  /** Shows a past run (from the history) in the run view. */
  showRun: (run: RunResource) => void;

  error: EngineRequestError | undefined;
}

const AutomationContext = createContext<AutomationValue | null>(null);

/**
 * Recorder and run state for the whole app, driven by engine notifications so
 * a recording or replay keeps progressing while the user visits other screens.
 */
export function AutomationProvider({ children }: { children: ReactNode }) {
  const [recorder, setRecorder] = useState<RecorderStateResource>(IDLE);
  const [liveSteps, setLiveSteps] = useState<Step[]>([]);
  const [liveWarnings, setLiveWarnings] = useState<RecorderWarning[]>([]);
  const [draft, setDraft] = useState<RecorderDraftResource | null>(null);

  const [summary, setSummary] = useState<RunSummaryResource>();
  const [runSteps, setRunSteps] = useState<RunStepResource[]>([]);
  const [runsVersion, setRunsVersion] = useState(0);
  const [error, setError] = useState<EngineRequestError>();
  const collecting = useRef(false);
  /** Id of the run being shown; lets notification handlers decide without reading state. */
  const watchedRun = useRef<string | undefined>(undefined);

  /** Starts showing `next`; steps of a different run are dropped. */
  const watch = useCallback((next: RunSummaryResource, steps?: RunStepResource[]) => {
    if (watchedRun.current !== next.id) {
      watchedRun.current = next.id;
      setRunSteps(steps ?? []);
    } else if (steps) {
      setRunSteps(steps);
    }
    setSummary(next);
  }, []);

  const collectDraft = useCallback(async () => {
    if (collecting.current) return;
    collecting.current = true;
    try {
      setDraft(await engineRequest(RpcMethod.RecorderStop));
      setRecorder(IDLE);
    } catch (caught) {
      setError(toEngineRequestError(caught));
    } finally {
      collecting.current = false;
    }
  }, []);

  useEffect(() => {
    const subscriptions = [
      onEngineNotification(RpcNotification.RecorderStateChanged, (state) => {
        setRecorder(state);
        // The user closed the window: collect what was recorded instead of losing it.
        if (state.status === RecorderStatus.Finished) void collectDraft();
      }),
      onEngineNotification(RpcNotification.RecorderStepAdded, ({ index, step }) =>
        setLiveSteps((steps) => {
          const next = [...steps];
          next[index] = step;
          return next;
        }),
      ),
      onEngineNotification(RpcNotification.RecorderStepReplaced, ({ index, step }) =>
        setLiveSteps((steps) => steps.map((existing, i) => (i === index ? step : existing))),
      ),
      onEngineNotification(RpcNotification.RecorderWarning, ({ warning }) =>
        setLiveWarnings((warnings) =>
          warnings.includes(warning) ? warnings : [...warnings, warning],
        ),
      ),
      onEngineNotification(RpcNotification.RunStateChanged, (next) => {
        watch(next);
        if (next.status !== RunStatus.Running) setRunsVersion((version) => version + 1);
      }),
      onEngineNotification(RpcNotification.RunStepFinished, ({ runId, step }) => {
        if (watchedRun.current !== runId) return;
        setRunSteps((steps) => [...steps.filter((s) => s.stepId !== step.stepId), step]);
      }),
    ];
    // Pick up a recording that was already in progress (e.g. after a UI reload).
    void engineRequest(RpcMethod.RecorderStatus)
      .then((state) => {
        setRecorder(state);
        if (state.status === RecorderStatus.Finished) void collectDraft();
      })
      .catch(() => undefined);
    return () => {
      for (const subscription of subscriptions) void subscription.then((unlisten) => unlisten());
    };
  }, [collectDraft, watch]);

  const guard = useCallback(async (action: () => Promise<void>) => {
    setError(undefined);
    try {
      await action();
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }, []);

  const value = useMemo<AutomationValue>(
    () => ({
      recorder,
      liveSteps,
      liveWarnings,
      draft,
      startRecording: (environmentId) =>
        guard(async () => {
          setLiveSteps([]);
          setLiveWarnings([]);
          setDraft(null);
          setRecorder(await engineRequest(RpcMethod.RecorderStart, { environmentId }));
        }),
      stopRecording: () => guard(collectDraft),
      discardDraft: () => setDraft(null),

      run: summary ? { ...summary, steps: runSteps } : undefined,
      runsVersion,
      startRun: (workflowId, headless, useDataset = false) =>
        guard(async () => {
          const { steps, ...started } = await engineRequest(RpcMethod.RunsStart, {
            workflowId,
            headless,
            useDataset,
          });
          // Step notifications may already have arrived; never overwrite them with the empty list.
          watch(started, watchedRun.current === started.id ? undefined : steps);
        }),
      cancelRun: () =>
        guard(async () => {
          if (!summary) return;
          const { steps, ...cancelled } = await engineRequest(RpcMethod.RunsCancel, {
            id: summary.id,
          });
          watch(cancelled, steps);
        }),
      showRun: ({ steps, ...shown }) => watch(shown, steps),
      error,
    }),
    [
      recorder,
      liveSteps,
      liveWarnings,
      draft,
      summary,
      runSteps,
      runsVersion,
      error,
      guard,
      collectDraft,
      watch,
    ],
  );

  return <AutomationContext.Provider value={value}>{children}</AutomationContext.Provider>;
}

export function useAutomation(): AutomationValue {
  const value = useContext(AutomationContext);
  if (!value) throw new Error('useAutomation must be used inside AutomationProvider');
  return value;
}
