import { useState, useEffect, useCallback } from 'react';
import { ipc } from '@renderer/lib/api';

interface UseIpcOptions<T> {
  channel: string;
  args?: unknown;
  initialData?: T;
  autoFetch?: boolean;
}

interface UseIpcResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: (overrideArgs?: unknown) => Promise<void>;
}

export function useIpc<T = unknown>({
  channel,
  args,
  initialData,
  autoFetch = true,
}: UseIpcOptions<T>): UseIpcResult<T> {
  const [data, setData] = useState<T | null>(initialData ?? null);
  const [loading, setLoading] = useState(autoFetch);
  const [error, setError] = useState<string | null>(null);

  const refetch = useCallback(async (overrideArgs?: unknown) => {
    setLoading(true);
    setError(null);
    try {
      const result = await ipc<T>(channel, overrideArgs ?? args);
      setData(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur inconnue');
    } finally {
      setLoading(false);
    }
  }, [channel, args]);

  useEffect(() => {
    if (autoFetch) {
      refetch();
    }
  }, [autoFetch, refetch]);

  return { data, loading, error, refetch };
}
