import type { CSSProperties } from 'react';

/** Lightweight live Hawkins atmosphere. Decorative only; never intercepts interaction. */
export function HawkinsAtmosphere() {
  return (
    <div className="vp-hawkins-atmosphere" aria-hidden="true">
      <div className="vp-hawkins-atmosphere__vignette" />
      <div className="vp-hawkins-atmosphere__rift vp-hawkins-atmosphere__rift--left" />
      <div className="vp-hawkins-atmosphere__rift vp-hawkins-atmosphere__rift--right" />
      <div className="vp-hawkins-atmosphere__embers" />
      <div className="vp-hawkins-atmosphere__grain" />
    </div>
  );
}
