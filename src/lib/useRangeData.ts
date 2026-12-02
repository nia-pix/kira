import { useCallback, useEffect, useState } from 'react';
import { api } from './api';
import type { CalEvent, Shift } from './types';

export function useRangeData(from: string, to: string) {
  const [events, setEvents] = useState<CalEvent[]>([]);
  const [shifts, setShifts] = useState<Shift[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [ev, sh] = await Promise.all([api.listEvents(from, to), api.listShifts(from, to)]);
      setEvents(ev);
      setShifts(sh);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [from, to]);

  useEffect(() => {
    setLoading(true);
    void reload();
    // 相手が更新した予定を拾えるよう、アプリに戻ってきたら再取得
    const onVisible = () => document.visibilityState === 'visible' && void reload();
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [reload]);

  return { events, shifts, loading, error, reload };
}
