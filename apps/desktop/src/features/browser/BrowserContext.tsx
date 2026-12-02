import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { RpcMethod, RpcNotification, type BrowserStateResource } from '@vibetesting/contracts';
import {
  engineRequest,
  getEngineRunning,
  onEngineNotification,
  onEngineStatus,
  toEngineRequestError,
  type EngineRequestError,
} from '../../lib/engine-client.ts';

interface RuntimeValue {
  engineRunning: boolean | undefined;
  browser: BrowserStateResource | undefined;
  installPercent: number | null;
  error: EngineRequestError | undefined;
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

  const refresh = useCallback(async () => {
    try {
      setBrowser(await engineRequest(RpcMethod.BrowserStatus));
    } catch (caught) {
      setError(toEngineRequestError(caught));
    }
  }, []);

  useEffect(() => {
    const subscriptions = [
      onEngineNotification(RpcNotification.BrowserStateChanged, setBrowser),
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
      install: async () => {
        setInstallPercent(null);
        await run(() => engineRequest(RpcMethod.BrowserInstall));
      },
      launch: (environmentId) =>
        run(() => engineRequest(RpcMethod.BrowserLaunch, { environmentId })),
      close: () => run(() => engineRequest(RpcMethod.BrowserClose)),
    }),
    [engineRunning, browser, installPercent, error, run],
  );

  return <RuntimeContext.Provider value={value}>{children}</RuntimeContext.Provider>;
}

export function useRuntime(): RuntimeValue {
  const value = useContext(RuntimeContext);
  if (!value) throw new Error('useRuntime must be used inside RuntimeProvider');
  return value;
}
