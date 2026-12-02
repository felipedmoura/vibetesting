import { useCallback, useEffect, useState } from 'react';
import { toEngineRequestError, type EngineRequestError } from './engine-client.ts';

export interface AsyncState<T> {
  data: T | undefined;
  error: EngineRequestError | undefined;
  loading: boolean;
  /** Loads again, keeping the current data visible meanwhile. */
  reload: () => void;
}

interface Snapshot<T> {
  data: T | undefined;
  error: EngineRequestError | undefined;
  loading: boolean;
}

/** Loads data from the engine; reloads when `deps` change or on `reload()`. */
export function useAsync<T>(load: () => Promise<T>, deps: readonly unknown[]): AsyncState<T> {
  const [snapshot, setSnapshot] = useState<Snapshot<T>>({
    data: undefined,
    error: undefined,
    loading: true,
  });
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let cancelled = false;
    load().then(
      (data) => {
        if (!cancelled) setSnapshot({ data, error: undefined, loading: false });
      },
      (caught: unknown) => {
        if (!cancelled) {
          setSnapshot((previous) => ({
            ...previous,
            error: toEngineRequestError(caught),
            loading: false,
          }));
        }
      },
    );
    return () => {
      cancelled = true;
    };
    // `load` is a fresh closure each render; `deps` lists what it depends on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, version]);

  const reload = useCallback(() => setVersion((current) => current + 1), []);

  return { ...snapshot, reload };
}
