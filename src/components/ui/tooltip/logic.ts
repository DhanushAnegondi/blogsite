// Framework-free tooltip rules (tests/e01/tooltip.test.ts). The group component wires these to the DOM and Motion.

/** Space between the surface and the control, from the measured demo (tooltip.md). */
export const GAP = 16;
/** Closest the surface may come to a viewport edge. The demo does not clamp; our controls sit near the edge. */
export const VIEWPORT_MARGIN = 8;

type Listener = (open: string | null) => void;

/**
 * Which control's tooltip is open. Measured demo rules: open with no delay, hand over between controls without
 * closing, leave closes with no grace. Added for us: Esc dismisses until the pointer or focus leaves that control.
 */
export function createTooltipController() {
  let open: string | null = null;
  let suppressed: string | null = null;
  const listeners = new Set<Listener>();

  const set = (next: string | null) => {
    if (next === open) return;
    open = next;
    for (const l of listeners) l(open);
  };

  return {
    get open() {
      return open;
    },
    request(id: string) {
      if (suppressed === id) return;
      set(id);
    },
    release(id: string) {
      if (suppressed === id) suppressed = null;
      // A late leave from a control that is no longer showing (the hand-off order) must not close the new one.
      if (open === id) set(null);
    },
    dismiss() {
      if (open === null) return;
      suppressed = open;
      set(null);
    },
    close() {
      set(null);
    },
    subscribe(listener: Listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** Left edge of the surface: centred on the control, kept inside the viewport. */
export function placeLeft(centerX: number, width: number, viewportWidth: number, margin = VIEWPORT_MARGIN) {
  const max = viewportWidth - width - margin;
  return Math.max(margin, Math.min(centerX - width / 2, max));
}

/** Top edge of the surface: GAP above the control, or GAP below it when the top of the viewport is in the way. */
export function placeTop(triggerTop: number, triggerBottom: number, height: number, margin = VIEWPORT_MARGIN) {
  const above = triggerTop - GAP - height;
  if (above >= margin) return { top: above, below: false };
  return { top: triggerBottom + GAP, below: true };
}

/** INV-5: no tooltip on touch. A hover-less or coarse primary input never opens one, nor does a touch pointer. */
export function inputAllowsTooltip({ pointerType, hoverNone }: { pointerType: string; hoverNone: boolean }) {
  return !hoverNone && pointerType !== 'touch';
}
