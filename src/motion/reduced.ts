// Reduced motion for JS (INV-4). CSS zeroes --dur-* itself; components that need a static state ask here.
export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/** False on the server. Read it at event time, not at module load, so a changed setting is honoured. */
export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia(REDUCED_MOTION_QUERY).matches;
}
