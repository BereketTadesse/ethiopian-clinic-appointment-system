'use client';

import { useEffect, useRef } from 'react';

/** Run `refresh` every 30 seconds while `enabled`, skipping it when the browser tab is hidden. */
export const useAutoRefresh = (refresh, enabled, intervalMs = 30000) => {
  const latest = useRef(refresh);
  useEffect(() => { latest.current = refresh; });

  useEffect(() => {
    if (!enabled) return undefined;
    const run = () => { if (!document.hidden) latest.current(); };
    const timer = setInterval(run, intervalMs);
    document.addEventListener('visibilitychange', run); // catch up when the tab is opened again
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', run);
    };
  }, [enabled, intervalMs]);
};
