import { useEffect } from 'react';
import { CinematicVideo } from './CinematicVideo';
export interface RiftTransitionProps { active: boolean; label?: string; durationMs?: number; onComplete: () => void; }
/** Director-rendered dimensional transition. The CSS tear remains the fallback layer. */
export function RiftTransition({ active, label = 'THE RIFT IS OPENING', durationMs = 5000, onComplete }: RiftTransitionProps) {
  useEffect(() => {
    if (!active) return;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion) { onComplete(); return; }
    const timeout = window.setTimeout(onComplete, durationMs + 600);
    return () => window.clearTimeout(timeout);
  }, [active, durationMs, onComplete]);
  if (!active) return null;
  return <div className="vp-rift-transition" role="status" aria-live="polite" style={{ animationDuration: `${durationMs}ms` }}>
    <CinematicVideo src="/cinematics/rift-awakening.mp4" poster="/cinematics/rift-awakening.jpg" className="vp-rift-transition__video" onEnded={onComplete} onError={onComplete} />
    <div className="vp-rift-transition__scrim" aria-hidden="true" />
    <div className="vp-rift-transition__tear" aria-hidden="true" /><p>{label}</p>
  </div>;
}
