import { useEffect, useState } from 'react';

/** Re-renders the caller on an interval; returns the current local time. */
export function useNow(intervalMs = 100): number {
  const [now, setNow] = useState<number>(() => Date.now());
  useEffect(() => {
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(id);
  }, [intervalMs]);
  return now;
}
