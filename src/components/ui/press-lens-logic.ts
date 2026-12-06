// Pure press-lens rules (EXPERIENCE press lens, E01-REQ-18). The DOM side lives in press-lens.tsx.
import { DUR } from '../../motion/tokens';

export const PRESS = {
  scale: 0.97,
  /** Lens diameter and peak displacement, from design-spec/index.html. */
  lens: 128,
  displace: 24,
  growMs: DUR.colour,
  shrinkMs: DUR.plate,
} as const;

export function pressAllowed({ reduced, button, onTextField }: { reduced: boolean; button: number; onTextField: boolean }): boolean {
  return !reduced && button === 0 && !onTextField;
}

export type PressPhase = 'idle' | 'down' | 'releasing';
export type PressEvent = 'down' | 'up' | 'selection' | 'done';
export type PressEffect = 'grow' | 'shrink' | 'hide' | null;

/** One transition: what the lens does next. `hide` is instant (a selection began), `shrink` is animated. */
export function step(phase: PressPhase, event: PressEvent): { phase: PressPhase; effect: PressEffect } {
  if (event === 'down') return phase === 'down' ? { phase, effect: null } : { phase: 'down', effect: 'grow' };
  if (event === 'up') return phase === 'down' ? { phase: 'releasing', effect: 'shrink' } : { phase, effect: null };
  if (event === 'selection') return phase === 'idle' ? { phase, effect: null } : { phase: 'idle', effect: 'hide' };
  return phase === 'releasing' ? { phase: 'idle', effect: null } : { phase, effect: null };
}
