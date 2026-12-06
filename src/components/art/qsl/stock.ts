/**
 * QSL card colours (INV-2): printed ink, pen ink, the cream die-cut and ONE stock per card, all `object-*` tokens
 * from app/globals.css. Class names are written out in full so Tailwind finds them; no hex in any component.
 */
export const PRINT_FILL = 'fill-object-ink';
export const RULE_STROKE = 'stroke-object-ink';
export const PEN_STROKE = 'stroke-object-pen';
export const DIE_CUT_FILL = 'fill-object-cream';

/** Series stock (end card), receipt stock (pink) and no-signal stock (lilac): DESIGN.md `components.qsl-card`, `series-stock`. */
export const STOCKS = {
  orange: { fill: 'fill-object-orange' },
  lime: { fill: 'fill-object-lime' },
  cyan: { fill: 'fill-object-cyan' },
  mustard: { fill: 'fill-object-mustard' },
  pink: { fill: 'fill-object-pink' },
  lilac: { fill: 'fill-object-lilac' },
} as const;

export type StockName = keyof typeof STOCKS;

export const isStockName = (name: unknown): name is StockName => typeof name === 'string' && Object.hasOwn(STOCKS, name);

/** Card geometry in viewBox units: 616 x 400 is the 1.54:1 of the old CB cards; the cream die-cut is 6 units (DESIGN.md). */
export const CARD_W = 616;
export const CARD_H = 400;
export const DIE_CUT = 6;
