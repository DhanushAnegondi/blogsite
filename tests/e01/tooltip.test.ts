import { describe, expect, it } from 'vitest';
import {
  GAP,
  VIEWPORT_MARGIN,
  createTooltipController,
  inputAllowsTooltip,
  placeLeft,
  placeTop,
} from '../../src/components/ui/tooltip/logic';

function watch() {
  const c = createTooltipController();
  const seen: Array<string | null> = [];
  c.subscribe((open) => seen.push(open));
  return { c, seen };
}

describe('tooltip controller (E01-REQ-17, tooltip.md: 0ms open, hand-off, leave closes)', () => {
  it('opens at once on request and closes on release', () => {
    const { c, seen } = watch();
    c.request('a');
    expect(c.open).toBe('a');
    c.release('a');
    expect(c.open).toBeNull();
    expect(seen).toEqual(['a', null]);
  });

  it('hands off between neighbours without closing', () => {
    const { c, seen } = watch();
    c.request('a');
    c.request('b'); // pointerenter on b ...
    c.release('a'); // ... then a late pointerleave on a must not close b
    expect(c.open).toBe('b');
    expect(seen).toEqual(['a', 'b']);
  });

  it('Esc dismisses and stays quiet until the pointer or focus leaves that control', () => {
    const { c, seen } = watch();
    c.request('a');
    c.dismiss();
    expect(c.open).toBeNull();
    c.request('a'); // same control still hovered or focused: stays closed
    expect(c.open).toBeNull();
    c.release('a'); // leaves
    c.request('a'); // comes back: opens again
    expect(c.open).toBe('a');
    expect(seen).toEqual(['a', null, 'a']);
  });

  it('dismiss with nothing open is a no-op and another control still opens', () => {
    const { c, seen } = watch();
    c.dismiss();
    c.request('b');
    expect(c.open).toBe('b');
    expect(seen).toEqual(['b']);
  });

  it('close() shuts it without suppressing the control', () => {
    const { c } = watch();
    c.request('a');
    c.close();
    expect(c.open).toBeNull();
    c.request('a');
    expect(c.open).toBe('a');
  });

  it('a repeated request for the open control emits nothing', () => {
    const { c, seen } = watch();
    c.request('a');
    c.request('a');
    expect(seen).toEqual(['a']);
  });

  it('unsubscribe stops delivery', () => {
    const c = createTooltipController();
    const seen: Array<string | null> = [];
    const off = c.subscribe((o) => seen.push(o));
    off();
    c.request('a');
    expect(seen).toEqual([]);
  });
});

describe('tooltip placement (tooltip.md: above, 16px gap, clamp to viewport)', () => {
  it('centres the window on the control', () => {
    expect(placeLeft(640, 100, 1280)).toBe(590);
  });

  it('clamps to the left and right viewport edges', () => {
    expect(placeLeft(10, 100, 375)).toBe(VIEWPORT_MARGIN);
    expect(placeLeft(370, 100, 375)).toBe(375 - 100 - VIEWPORT_MARGIN);
  });

  it('a window wider than the viewport pins to the left margin', () => {
    expect(placeLeft(100, 500, 375)).toBe(VIEWPORT_MARGIN);
  });

  it('sits GAP above the control', () => {
    expect(GAP).toBe(16);
    expect(placeTop(434, 478, 28)).toEqual({ top: 434 - 16 - 28, below: false });
  });

  it('flips below only when there is no room above', () => {
    expect(placeTop(30, 74, 28)).toEqual({ top: 74 + 16, below: true });
  });
});

describe('tooltip input gate (INV-5: off on touch)', () => {
  it('allows mouse and pen on a hover device', () => {
    expect(inputAllowsTooltip({ pointerType: 'mouse', hoverNone: false })).toBe(true);
    expect(inputAllowsTooltip({ pointerType: 'pen', hoverNone: false })).toBe(true);
    expect(inputAllowsTooltip({ pointerType: 'keyboard', hoverNone: false })).toBe(true);
  });

  it('refuses touch and any input on a hover-less device', () => {
    expect(inputAllowsTooltip({ pointerType: 'touch', hoverNone: false })).toBe(false);
    expect(inputAllowsTooltip({ pointerType: 'mouse', hoverNone: true })).toBe(false);
    expect(inputAllowsTooltip({ pointerType: 'keyboard', hoverNone: true })).toBe(false);
  });
});
