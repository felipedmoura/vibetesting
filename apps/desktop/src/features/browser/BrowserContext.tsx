import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  BrowserStatus,
  RpcMethod,
  RpcNotification,
  type BrowserNavigationBlockedResource,
  type BrowserStateResource,
} from '@vibetesting/contracts';
import {
  engineRequest,
  getEngineRunning,
  onEngineNotification,
  onEngineStatus,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';

export interface EnvironmentEditRequest {
  projectId: string;
  environmentId: string;
}

interface RuntimeValue {
  engineRunning: boolean | undefined;
  browser: BrowserStateResource | undefined;
  installPercent: number | null;
  error: EngineRequestError | undefined;
  /** The last navigation the allowlist blocked in the open session, until dismissed. */
  blocked: BrowserNavigationBlockedResource | undefined;
  dismissBlocked: () => void;
  /** Increments when environments change outside their own screen, so lists reload. */
  environmentsVersion: number;
  bumpEnvironments: () => void;
  /** An environment the user asked to edit from elsewhere (e.g. the blocked-navigation notice). */
  editRequest: EnvironmentEditRequest | undefined;
  requestEnvironmentEdit: (request: EnvironmentEditRequest) => void;
  clearEditRequest: () => void;
  install: () => Promise<void>;
  launch: (environmentId: string) => Promise<void>;
  close: () => Promise<void>;
}

const RuntimeContext = createContext<RuntimeValue | null>(null);

/**
 * Engine and browser state for the whole app, kept current by the engine's
 * notifications rather than polling.
 */
export function RuntimeProvider({ children }: { children: ReactNode }) {
  const [engineRunning, setEngineRunning] = useState<boolean>();
  const [browser, setBrowser] = useState<BrowserStateResource>();
  const [installPercent, setInstallPercent] = useState<number | null>(null);
  const [error, setError] = useState<EngineRequestError>();
  const [blocked, setBlocked] = useState<BrowserNavigationBlockedResource>();
  const [environmentsVersion, setEnvironmentsVersion] = useState(0);
  const [editRequest, setEditRequest] = useState<EnvironmentEditRequest>();

  const refresh = useCallback(async () => {
    try {
      setBrowser(await engineRequest(RpcMethod.BrowserStatus));
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }, []);

  useEffect(() => {
    const subscriptions = [
      onEngineNotification(RpcNotification.BrowserStateChanged, (state) => {
        setBrowser(state);
        // Only a new session makes the warning stale. It must survive the session ending: the
        // test browser covers the app, and the user reads this when they come back.
        if (state.status === BrowserStatus.Launching) setBlocked(undefined);
      }),
      onEngineNotification(RpcNotification.BrowserNavigationBlocked, setBlocked),
      onEngineNotification(RpcNotification.BrowserInstallProgress, ({ percent }) =>
        setInstallPercent(percent),
      ),
      onEngineStatus((running) => {
        setEngineRunning(running);
        if (running) void refresh();
      }),
    ];
    void getEngineRunning().then((running) => {
      setEngineRunning(running);
      if (running) void refresh();
    });
    return () => {
      for (const subscription of subscriptions) void subscription.then((unlisten) => unlisten());
    };
  }, [refresh]);

  const run = useCallback(async (action: () => Promise<BrowserStateResource>) => {
    setError(undefined);
    try {
      setBrowser(await action());
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }, []);

  const value = useMemo<RuntimeValue>(
    () => ({
      engineRunning,
      browser,
      installPercent,
      error,
      blocked,
      dismissBlocked: () => setBlocked(undefined),
      environmentsVersion,
      bumpEnvironments: () => setEnvironmentsVersion((version) => version + 1),
      editRequest,
      requestEnvironmentEdit: setEditRequest,
      clearEditRequest: () => setEditRequest(undefined),
      install: async () => {
        setInstallPercent(null);
        await run(() => engineRequest(RpcMethod.BrowserInstall));
      },
      launch: (environmentId) =>
        run(() => engineRequest(RpcMethod.BrowserLaunch, { environmentId })),
      close: () => run(() => engineRequest(RpcMethod.BrowserClose)),
    }),
    [engineRunning, browser, installPercent, error, blocked, environmentsVersion, editRequest, run],
  );

  return <RuntimeContext.Provider value={value}>{children}</RuntimeContext.Provider>;
}

export function useRuntime(): RuntimeValue {
  const value = useContext(RuntimeContext);
  if (!value) throw new Error('useRuntime must be used inside RuntimeProvider');
  return value;
}
