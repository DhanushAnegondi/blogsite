// The one motion curve and three durations (AD-7, INV-3). app/globals.css holds the same values as --ease and --dur-*;
// tests/e01/tokens.test.ts fails when they drift.
export const EASE: [number, number, number, number] = [0.23, 1, 0.32, 1];

/** The same curve as a CSS string, for CSS and WAAPI. GSAP does not take it (CustomEase reads it as an SVG path): it uses `EASE.join(',')` in src/motion/ease.ts. */
export const EASE_CSS = `cubic-bezier(${EASE.join(', ')})`;

/** Milliseconds: colour change, plate (hover/press surface), reflow (layout and presence). */
export const DUR = { colour: 150, plate: 180, reflow: 400 } as const;
