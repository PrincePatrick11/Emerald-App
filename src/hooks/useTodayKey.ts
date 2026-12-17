import { useEffect, useState } from 'react';
import { localIsoDay } from '../lib/helpers';

/**
 * Today's date, as `YYYY-MM-DD`, that changes by itself: at midnight, and
 * on coming back to the window (a computer that slept through it). Whoever
 * shows "today", "yesterday" re-renders then, without a restart.
 */
export function useTodayKey(): string {
  const [day, setDay] = useState(() => localIsoDay());

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const update = () => setDay(localIsoDay());
    const arm = () => {
      const now = new Date();
      const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1).getTime();
      // A second past, so that the clock has surely crossed it.
      timer = setTimeout(() => { update(); arm(); }, midnight - now.getTime() + 1000);
    };
    arm();
    const onShow = () => { if (document.visibilityState === 'visible') { update(); clearTimeout(timer); arm(); } };
    document.addEventListener('visibilitychange', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', onShow);
      window.removeEventListener('focus', onShow);
    };
  }, []);

  return day;
}
