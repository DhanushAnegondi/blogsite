import { useId } from 'react';
import { alfa, ems } from '../../../art/letter';
import { at, penTilt, place, Printed, type Placed } from './end-card-art';
import { CARD_W, DIE_CUT, PEN_STROKE, RULE_STROKE } from './stock';

/**
 * The suggestion receipt stub (E05-REQ-11, EXPERIENCE.md#qsl-cards): the half of the card the station tears off. Pink
 * stock, 3.08:1, a column of punched holes on the left edge where it came off the card, call sign "SUG" plus the
 * month and day. The blanks (Rcvd, Words, Images) are printed rules that exist in the same frame as the submit; when
 * the server confirms, the pen values and the pen cross in the "Logged to suggestions.md" box fade in over 150ms
 * (.qsl-fade in app/globals.css, off under reduced motion). On failure the Rcvd blank reads NOT LOGGED and the box
 * stays empty, so the card never claims a save that did not happen.
 *
 * Anti-average move (antialgorithm, 2026-12-06): the mockup draws a perforation as a dashed line and states "Logged"
 * as a printed sentence. Here the holes are really punched through both layers (the page shows through, evenodd), and
 * the sentence is a tick box like the end card's channel boxes: the pen cross IS the confirmation, so empty = pending,
 * crossed = saved, empty with NOT LOGGED = failed, from one drawing. Why: the stub is a receipt, and a receipt is
 * proof you can see, not a claim printed on it.
 *
 * Two layouts (#172): the 616 x 200 stub above, and a taller 360 x 250 one that stacks the three blanks. The card
 * shows the tall one when its own width is under NARROW_BELOW px, by a container query in qsl-card.tsx (the card sits in
 * columns of any width, so the viewport is the wrong thing to ask). 508 is where the wide layout's printed labels
 * (ink 14 x 0.78 = 10.9 units of 616) fall under 9px on screen; the tall layout keeps them at 15 x 0.78 = 11.7 units of
 * 360, which is 9.4px at the narrowest card (288px) and grows from there.
 */

export interface ReceiptData {
  /** Day of the submit, YYYY-MM-DD: the call sign is SUG + month and day. Known in the same frame as the submit. */
  date: string;
  /** "YYYY-MM-DD HH:MM" from the appended heading; absent until the server confirms. */
  rcvd?: string;
  words?: number;
  images?: number;
  /** The save failed: Rcvd reads NOT LOGGED, nothing else is filled. */
  failed?: boolean;
  /** Cleaned sticker URL for the reaction stuck over the top-right corner. */
  sticker?: string;
}

export const RECEIPT_H = 200;
/** The tall layout's canvas, and the card width (px) under which the card shows it instead of the wide one. */
export const RECEIPT_NARROW = { width: 360, height: 250 } as const;
export const NARROW_BELOW = 508;
const MARGIN = 44;
const RIGHT_LIMIT = CARD_W - 30;
const ROW_Y = 112;
const LOGGED_Y = 152;
const NOT_LOGGED = 'NOT LOGGED';
/** The spec's 56px reaction on a 560px stub, in viewBox units (616 wide). */
const STICKER = 62;

type Key = 'rcvd' | 'words' | 'images';
export interface ReceiptRow {
  key: Key;
  label: Placed;
  rule: { x1: number; x2: number; y: number };
  value?: Placed;
}

export interface ReceiptLayout {
  width: number;
  height: number;
  rightLimit: number;
  callSign: Placed;
  rows: ReceiptRow[];
  logged: { box: { x: number; y: number; size: number }; marked: boolean; label: Placed };
  credit: Placed;
  holes: { cx: number; cy: number; r: number }[];
  sticker?: { href: string; x: number; y: number; size: number; rot: number; cx: number; cy: number };
}

function validate(d: ReceiptData): void {
  const bad = (field: string, why: string): never => {
    throw new Error(`qsl receipt: ${field} ${why}`);
  };
  const realDate = (s: string) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
    return !!m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === s.slice(0, 10);
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.date ?? '') || !realDate(d.date)) bad('date', `must be a real YYYY-MM-DD date, got ${JSON.stringify(d.date)}`);
  if (d.rcvd !== undefined && (!/^\d{4}-\d{2}-\d{2} (?:[01]\d|2[0-3]):[0-5]\d$/.test(d.rcvd) || !realDate(d.rcvd))) {
    bad('rcvd', `must be a real "YYYY-MM-DD HH:MM", got ${JSON.stringify(d.rcvd)}`);
  }
  for (const f of ['words', 'images'] as const) {
    const v = d[f];
    if (v !== undefined && (!Number.isInteger(v) || v < 0)) bad(f, `must be a whole number of 0 or more, got ${v}`);
  }
}

const callSign = (d: ReceiptData) => `SUG ${d.date.slice(5, 7)}${d.date.slice(8, 10)}`;
const filled = (d: ReceiptData) => d.rcvd !== undefined && !d.failed;

/** The fields as text, shared by the label, the caption and the pen values. */
function fields(d: ReceiptData): { key: Key; name: string; value?: string }[] {
  const failed = !!d.failed;
  const on = filled(d);
  return [
    { key: 'rcvd', name: 'Rcvd', value: failed ? NOT_LOGGED : on ? d.rcvd : undefined },
    { key: 'words', name: 'Words', value: on && d.words !== undefined ? String(d.words) : undefined },
    { key: 'images', name: 'Images', value: on && d.images !== undefined ? String(d.images) : undefined },
  ];
}

export function receiptLabel(d: ReceiptData): string {
  validate(d);
  const given = fields(d).filter((f) => f.value !== undefined);
  const head = `QSL receipt stub ${callSign(d)}.`;
  if (d.failed) return `${head} Rcvd ${NOT_LOGGED}. Words and Images blank. Not logged to suggestions.md.`;
  if (!given.length) return `${head} Rcvd, Words and Images are blank. Not logged yet.`;
  return `${head} ${given.map((f) => `${f.name} ${f.value}`).join(', ')}. Logged to suggestions.md.`;
}

export function receiptCaption(d: ReceiptData): string {
  validate(d);
  const given = fields(d).filter((f) => f.value !== undefined);
  const tail = d.failed ? 'Not saved to suggestions.md' : given.length ? 'Logged to suggestions.md' : 'Saving to suggestions.md';
  return [callSign(d), ...given.map((f) => `${f.name} ${f.value}`), tail].join(' \u00b7 ');
}

/** Punched holes down the torn edge: 12 units apart, 22 from the top, as many as fit above the same margin. */
export const receiptHoles = (height = RECEIPT_H) => Array.from({ length: Math.floor((height - 44) / 12) + 1 }, (_, i) => ({ cx: 20, cy: 22 + i * 12, r: 2.6 }));

/** The tall layout: call sign on top, the three blanks stacked with their rules lined up, then the Logged box. */
function narrowLayout(d: ReceiptData): ReceiptLayout {
  const { width, height } = RECEIPT_NARROW;
  const left = 34;
  const right = width - 26;
  const sign = place(alfa, callSign(d), left, 60, 46, 30, 250);
  const text = Object.fromEntries(fields(d).map((f) => [f.key, f.value])) as Record<Key, string | undefined>;
  const spec: { key: Key; label: string; y: number }[] = [
    { key: 'rcvd', label: 'RCVD', y: 106 },
    { key: 'words', label: 'WORDS', y: 142 },
    { key: 'images', label: 'IMAGES', y: 178 },
  ];
  const labels = spec.map((s) => place(alfa, s.label, left, s.y, 15, 15, 120));
  const x1 = left + Math.max(...labels.map((l) => l.width)) + 8;
  const rows = spec.map((s, i): ReceiptRow => {
    const rule = { x1, x2: right, y: s.y + 2 };
    const { rot, dy } = penTilt(s.key);
    const value = text[s.key] ? place(ems, text[s.key]!, x1 + 8, s.y - 3 + dy, 24, 16, rule.x2 - x1 - 12, rot) : undefined;
    return { key: s.key, label: labels[i], rule, value };
  });
  const box = { x: left, y: 201, size: 15 };
  const logged = { box, marked: filled(d), label: place(alfa, 'LOGGED TO SUGGESTIONS.MD', left + box.size + 10, 214, 15, 15, right - left - box.size - 10) };
  const credit = place(alfa, 'STATION COPY KEPT \u00b7 PRINTED IN-HOUSE', left, 239, 10, 10, right - left);
  const size = 64;
  const sticker = d.sticker ? { href: d.sticker, x: width - size, y: 2, size, rot: 8, cx: width - size / 2, cy: 2 + size / 2 } : undefined;
  return { width, height, rightLimit: right, callSign: sign, rows, logged, credit, holes: receiptHoles(height), sticker };
}

export function receiptLayout(d: ReceiptData, narrow = false): ReceiptLayout {
  validate(d);
  if (narrow) return narrowLayout(d);
  const sign = place(alfa, callSign(d), MARGIN, 64, 59, 36, 380);
  const text = Object.fromEntries(fields(d).map((f) => [f.key, f.value])) as Record<Key, string | undefined>;
  const spec: { key: Key; label: string; x: number; right: number; max: number }[] = [
    { key: 'rcvd', label: 'RCVD', x: MARGIN, right: 292, max: 26 },
    { key: 'words', label: 'WORDS', x: 310, right: 440, max: 24 },
    { key: 'images', label: 'IMAGES', x: 456, right: RIGHT_LIMIT, max: 24 },
  ];
  const rows = spec.map((s): ReceiptRow => {
    const label = place(alfa, s.label, s.x, ROW_Y, 14, 14, 120);
    const x1 = label.x + label.width + 8;
    const rule = { x1, x2: s.right, y: ROW_Y + 2 };
    const { rot, dy } = penTilt(s.key);
    const value = text[s.key] ? place(ems, text[s.key]!, x1 + 8, ROW_Y - 3 + dy, s.max, 14, rule.x2 - x1 - 12, rot) : undefined;
    return { key: s.key, label, rule, value };
  });
  const box = { x: MARGIN, y: LOGGED_Y - 12, size: 13 };
  const logged = { box, marked: filled(d), label: place(alfa, 'LOGGED TO SUGGESTIONS.MD', MARGIN + box.size + 10, LOGGED_Y, 14, 14, 400) };
  const credit = place(alfa, 'STATION COPY KEPT \u00b7 PRINTED IN-HOUSE', MARGIN, 184, 9, 9, 300);
  const sticker = d.sticker ? { href: d.sticker, x: CARD_W - STICKER, y: 2, size: STICKER, rot: 8, cx: CARD_W - STICKER / 2, cy: 2 + STICKER / 2 } : undefined;
  return { width: CARD_W, height: RECEIPT_H, rightLimit: RIGHT_LIMIT, callSign: sign, rows, logged, credit, holes: receiptHoles(), sticker };
}

export default function ReceiptArt({ data, narrow = false }: { data: ReceiptData; narrow?: boolean }) {
  const clip = useId();
  const l = receiptLayout(data, narrow);
  const { box } = l.logged;
  return (
    <>
      <defs>
        <clipPath id={clip}>
          <rect x={DIE_CUT} y={DIE_CUT} width={l.width - 2 * DIE_CUT} height={l.height - 2 * DIE_CUT} rx={7} />
        </clipPath>
      </defs>
      <Printed p={l.callSign} part="call-sign" />
      {l.rows.map((r) => (
        <g key={r.key}>
          <Printed p={r.label} part="label" />
          <line data-qsl="rule" className={RULE_STROKE} x1={r.rule.x1} x2={r.rule.x2} y1={r.rule.y} y2={r.rule.y} strokeWidth={1.2} />
          {r.value && (
            <path data-qsl="pen" className={`${PEN_STROKE} fill-none qsl-fade`} d={r.value.d} transform={at(r.value)} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
          )}
        </g>
      ))}
      <rect data-qsl="box" className={`${RULE_STROKE} fill-none`} x={box.x} y={box.y} width={box.size} height={box.size} strokeWidth={1.2} />
      {l.logged.marked && (
        <path
          data-qsl="mark"
          className={`${PEN_STROKE} fill-none qsl-fade`}
          d={`M${box.x + 1.5} ${box.y + 2.5}L${box.x + box.size - 1.5} ${box.y + box.size - 1}M${box.x + box.size - 2} ${box.y + 1.5}L${box.x + 2.5} ${box.y + box.size + 1}`}
          strokeWidth={1.9}
          strokeLinecap="round"
        />
      )}
      <Printed p={l.logged.label} part="label" />
      <Printed p={l.credit} part="credit" />
      {l.sticker && (
        <g clipPath={`url(#${clip})`}>
          <image data-qsl="sticker" href={l.sticker.href} x={l.sticker.x} y={l.sticker.y} width={l.sticker.size} height={l.sticker.size} transform={`rotate(${l.sticker.rot} ${l.sticker.cx} ${l.sticker.cy})`} />
        </g>
      )}
    </>
  );
}
