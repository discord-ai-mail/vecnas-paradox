import { useEffect } from 'react';
export interface RiftTransitionProps { active: boolean; label?: string; durationMs?: number; onComplete: () => void; }
/** Short CSS transition layer; trigger only for meaningful event-state changes. */
export function RiftTransition({ active, label = 'THE RIFT IS OPENING', durationMs = 1450, onComplete }: RiftTransitionProps) {
  useEffect(() => {
    if (!active) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const timeout = window.setTimeout(onComplete, reduceMotion ? 0 : durationMs);
    return () => window.clearTimeout(timeout);
  }, [active, durationMs, onComplete]);
  if (!active) return null;
  return <div className="vp-rift-transition" role="status" aria-live="polite">
    <div className="vp-rift-transition__tear" aria-hidden="true" /><p>{label}</p>
  </div>;
}
