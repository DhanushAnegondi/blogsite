import { describe, expect, it } from 'vitest';
import { DUR } from '../../src/motion/tokens';
import { PRESS, pressAllowed, step } from '../../src/components/ui/press-lens-logic';

describe('press lens timings (E01-REQ-18, EXPERIENCE press lens)', () => {
  it('scales to 0.97, grows in 150ms, shrinks in 180ms, from the shared durations', () => {
    expect(PRESS.scale).toBe(0.97);
    expect(PRESS.growMs).toBe(150);
    expect(PRESS.shrinkMs).toBe(180);
    expect(PRESS.growMs).toBe(DUR.colour);
    expect(PRESS.shrinkMs).toBe(DUR.plate);
  });
});

describe('press lens gate', () => {
  const ok = { reduced: false, button: 0, onTextField: false };
  it('allows a primary press', () => expect(pressAllowed(ok)).toBe(true));
  it('is off under reduced motion (AC-4)', () => expect(pressAllowed({ ...ok, reduced: true })).toBe(false));
  it('ignores non-primary buttons', () => expect(pressAllowed({ ...ok, button: 2 })).toBe(false));
  it('ignores presses inside text fields', () => expect(pressAllowed({ ...ok, onTextField: true })).toBe(false));
});

describe('press lens phases', () => {
  it('press grows, release shrinks, shrink end returns to idle (AC-2)', () => {
    let s = step('idle', 'down');
    expect(s).toEqual({ phase: 'down', effect: 'grow' });
    s = step(s.phase, 'up');
    expect(s).toEqual({ phase: 'releasing', effect: 'shrink' });
    s = step(s.phase, 'done');
    expect(s).toEqual({ phase: 'idle', effect: null });
  });

  it('a selection starting while pressed hides the lens at once, no shrink (AC-3)', () => {
    expect(step('down', 'selection')).toEqual({ phase: 'idle', effect: 'hide' });
    expect(step('releasing', 'selection')).toEqual({ phase: 'idle', effect: 'hide' });
  });

  it('a new press during the shrink grows again', () => {
    expect(step('releasing', 'down')).toEqual({ phase: 'down', effect: 'grow' });
  });

  it('stray release or selection while idle does nothing', () => {
    expect(step('idle', 'up')).toEqual({ phase: 'idle', effect: null });
    expect(step('idle', 'selection')).toEqual({ phase: 'idle', effect: null });
  });
});
