// Pose table for the animated icons (E01-REQ-16, INV-3, AD-7). Data only: no DOM, so Vitest can check it.
// Rebuilt from the behaviour measured in docs/components/animated-icons.md (skiper42, paid, never sourced):
// small stroke transforms (translate 2px, rotate, scale 0.9, opacity fade) on the SVG parts, nothing but transform
// and opacity. The demo toggles on click only; ours also nudges on hover/focus (decision on bug #106).
import { DUR } from '../../../motion/tokens';

export type Pose = { transform?: string; opacity?: number };

export interface IconSpec {
  /** States the icon can show. Stateless icons have the one state `rest` and pulse when activated. */
  readonly states: readonly string[];
  /** Duration of the state toggle, ms: the 180 plate or the 400 reflow duration. */
  readonly toggleMs: number;
  /** Hover/focus pose of the whole glyph (the `nudge` wrapper), per state. */
  readonly nudge: (state: string) => string;
  /** Parts that change with state: part name -> state -> pose. Rendered as `data-part` groups. */
  readonly parts: Readonly<Record<string, Readonly<Record<string, Pose>>>>;
}

/** Hover/focus nudge, ms: the colour duration. */
export const NUDGE_MS = DUR.colour;
/** Press pulse for stateless icons, ms. */
export const PULSE_MS = DUR.plate;

const swap = (a: Pose, b: Pose, states: [string, string]) => ({ [states[0]]: a, [states[1]]: b });

export const ICON_SPECS = {
  // Sun and moon cross-turn and cross-fade. Shows the current theme.
  theme: {
    states: ['light', 'dark'],
    toggleMs: DUR.reflow,
    nudge: () => 'rotate(15deg)',
    parts: {
      sun: swap({ transform: 'rotate(0deg) scale(1)', opacity: 1 }, { transform: 'rotate(90deg) scale(0.6)', opacity: 0 }, ['light', 'dark']),
      moon: swap({ transform: 'rotate(-90deg) scale(0.6)', opacity: 0 }, { transform: 'rotate(0deg) scale(1)', opacity: 1 }, ['light', 'dark']),
    },
  },
  search: { states: ['rest'], toggleMs: DUR.plate, nudge: () => 'rotate(-12deg)', parts: {} },
  // Three bars become a cross: outer bars slide 6px and turn 45deg, the middle bar thins out.
  menu: {
    states: ['closed', 'open'],
    toggleMs: DUR.plate,
    nudge: (s) => (s === 'open' ? 'scale(0.92)' : 'translateX(1.5px)'),
    parts: {
      top: swap({ transform: 'translateY(0px) rotate(0deg)' }, { transform: 'translateY(6px) rotate(45deg)' }, ['closed', 'open']),
      mid: swap({ transform: 'scaleX(1)', opacity: 1 }, { transform: 'scaleX(0.4)', opacity: 0 }, ['closed', 'open']),
      bottom: swap({ transform: 'translateY(0px) rotate(0deg)' }, { transform: 'translateY(-6px) rotate(-45deg)' }, ['closed', 'open']),
    },
  },
  // Two sheets squash out, a check squashes in.
  copy: {
    states: ['idle', 'copied'],
    toggleMs: DUR.plate,
    nudge: () => 'translate(1px, -1px)',
    parts: {
      sheets: swap({ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.8)', opacity: 0 }, ['idle', 'copied']),
      check: swap({ transform: 'scale(0.6)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }, ['idle', 'copied']),
    },
  },
  // Disclosure chevron (inspect summary, accordions): half turn, and the nudge leans toward where it will go.
  chevron: {
    states: ['closed', 'open'],
    toggleMs: DUR.plate,
    nudge: (s) => (s === 'open' ? 'translateY(-2px)' : 'translateY(2px)'),
    parts: { chevron: swap({ transform: 'rotate(0deg)' }, { transform: 'rotate(180deg)' }, ['closed', 'open']) },
  },
  // Dock: "Top" arrow and "In this post" list.
  dockTop: { states: ['rest'], toggleMs: DUR.plate, nudge: () => 'translateY(-2px)', parts: {} },
  dockList: { states: ['rest'], toggleMs: DUR.plate, nudge: () => 'translateX(2px)', parts: {} },
} as const satisfies Record<string, IconSpec>;

export type IconName = keyof typeof ICON_SPECS;
export const ICON_NAMES = Object.keys(ICON_SPECS) as IconName[];
