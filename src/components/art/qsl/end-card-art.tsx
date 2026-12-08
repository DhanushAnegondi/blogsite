import { useId } from 'react';
import { alfa, ems, letter, type GlyphTable } from '../../../art/letter';
import { CARD_H, CARD_W, DIE_CUT, PEN_STROKE, PRINT_FILL, RULE_STROKE } from './stock';

/**
 * The article end card art (E05-REQ-12, EXPERIENCE.md#qsl-cards). Everything is a path: printed lettering is Alfa Slab
 * One (filled), fill-in values are the EMS single-stroke hand (stroked), so no text node uses a font (INV-13, AD-10).
 *
 * Anti-average move (antialgorithm, 2026-12-06): the mockup is a form in the left half with a sticker pasted bottom
 * right. Here the call sign is a full-width banner (22% of the height), the sticker is slapped under it and bleeds off
 * two edges over a halftone halo, each blank is a printed rule that the pen rides with its own tilt, and the Ch row
 * counts the series as tick boxes with the pen mark in this article's box.
 */

export interface EndCardData {
  /** Series call letters, e.g. SDE. */
  callLetters: string;
  /** This article's place in the series, 1-based. */
  member: number;
  /** Published articles in the series. */
  of: number;
  /** Publish date, YYYY-MM-DD. */
  date: string;
  /** Read time in whole minutes. */
  minutes: number;
  /** Cleaned sticker URL, e.g. /stickers/hello-280@2x.webp (the sticker component supplies it later, #34). */
  sticker: string;
  /** Series title, printed under the call sign. */
  handle?: string;
  /** Next read title, or END OF SERIES. Blank when not given. */
  remarks?: string;
  /** Who signs the card. */
  qslBy?: string;
}

type Style = GlyphTable['style'];
/** A lettered string placed on the card: `d` is drawn at translate(x, y), baseline at y. */
export interface Placed {
  text: string;
  d: string;
  x: number;
  y: number;
  width: number;
  /** Cap height for the printed face, hand height for the pen. */
  inkHeight: number;
  style: Style;
  rot: number;
}

export interface Row {
  key: 'freq' | 'ch' | 'sig' | 'remarks' | 'qslby';
  label: Placed;
  rule: { x1: number; x2: number; y: number };
  value?: Placed;
}

export interface Tick {
  x: number;
  y: number;
  size: number;
  marked: boolean;
}

export interface HalftoneClass {
  /** Dot diameter, drawn as a round-capped zero-length segment. */
  size: number;
  d: string;
}

export interface EndCardLayout {
  width: number;
  height: number;
  margin: number;
  rightLimit: number;
  callSign: Placed;
  handle?: Placed;
  rows: Row[];
  ticks?: Tick[];
  signOff: Placed;
  credit: Placed;
  halftone: HalftoneClass[];
  sticker: { x: number; y: number; size: number; rot: number; cx: number; cy: number };
}

/** Who signs the card when `qslBy` is not given (EXPERIENCE.md: "QSL BY [DHANUSH] 73"). */
export const DEFAULT_QSL_BY = 'DHANUSH';
const MARGIN = 30;
const RIGHT_LIMIT = CARD_W - MARGIN;
/** Rows stop short of the sticker. */
const ROW_RIGHT = 332;
const CALL_SIGN_CAP = 88; // 22% of 400, inside the 15-25% of taste.md
const CALL_SIGN_MAX_W = 480;
const CAP = 0.78; // Alfa Slab One capital height per em (glyph table: D, E, 1 reach 778)
const HAND = 0.82;
const TICK = 13;
const TICK_GAP = 5;
const MAX_TICKS = 8;
const ROW_YS = [196, 232, 268, 304, 340] as const;

/** letter() keeps two decimals; one is plenty at card sizes and cuts the path text by a fifth (a card sits on every article). */
const oneDecimal = (d: string) => d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(Number(n) * 10) / 10 + 0));

/** Letter `text`, shrinking from `emMax` to `emMin` to fit `maxWidth`, then cutting the end at a word and ending on a middle dot. */
export function place(face: GlyphTable, text: string, x: number, y: number, emMax: number, emMin: number, maxWidth: number, rot = 0): Placed {
  let t = text.toUpperCase();
  let em = emMax;
  let lettering = letter(t, face, em);
  if (lettering.width > maxWidth) {
    em = Math.max(emMin, (emMax * maxWidth) / lettering.width);
    lettering = letter(t, face, em);
  }
  while (lettering.width > maxWidth && t.length > 1) {
    // Cut at the last space so a title never ends mid-word (#169); one long word has no space and is cut by letter.
    const kept = t.replace(/\u00b7$/, '');
    const atWord = kept.replace(/\s+\S*$/, '');
    t = `${(atWord && atWord !== kept ? atWord : kept.slice(0, -1)).trimEnd()}\u00b7`;
    lettering = letter(t, face, em);
  }
  const hand = face.style === 'stroke';
  return { text: t, d: oneDecimal(lettering.d), x, y, width: lettering.width, inkHeight: em * (hand ? HAND : CAP), style: face.style, rot };
}

/** A small fixed spread from the field name: the same card prints the same hand on the server and in the browser. */
export function penTilt(key: string): { rot: number; dy: number } {
  let h = 0;
  for (const c of key) h = (h * 31 + c.charCodeAt(0)) % 997;
  return { rot: ((h % 7) - 3) * 0.55, dy: (Math.floor(h / 7) % 3) - 1 };
}

function validate(p: EndCardData): void {
  const bad = (field: string, why: string): never => {
    throw new Error(`qsl end card: ${field} ${why}`);
  };
  if (!/^[A-Za-z0-9]{1,6}$/.test(p.callLetters ?? '')) bad('callLetters', `must be 1 to 6 letters or digits, got ${JSON.stringify(p.callLetters)}`);
  if (!Number.isInteger(p.of) || p.of < 1) bad('of', `must be a whole number of 1 or more, got ${p.of}`);
  if (!Number.isInteger(p.member) || p.member < 1 || p.member > p.of) bad('member', `must be a whole number from 1 to ${p.of}, got ${p.member}`);
  if (!Number.isInteger(p.minutes) || p.minutes < 1) bad('minutes', `must be a whole number of 1 or more, got ${p.minutes}`);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(p.date ?? '');
  const real = m && new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toISOString().slice(0, 10) === p.date;
  if (!real) bad('date', `must be a real YYYY-MM-DD date, got ${JSON.stringify(p.date)}`);
}

export const endFields = (p: EndCardData) => ({
  callSign: `${p.callLetters.toUpperCase()}-${p.member}`,
  freq: p.date.replaceAll('-', '.'),
  ch: `${p.member} OF ${p.of}`,
  sig: `${p.minutes} MIN`,
});

/** Halftone halo behind the sticker: dot size falls off with distance from a point set low and left of the sticker. */
function halftone(): HalftoneClass[] {
  const [cx, cy, reach, step] = [478, 290, 215, 10];
  const bands: { size: number; min: number; pts: string[] }[] = [
    { size: 4.4, min: 0.55, pts: [] },
    { size: 3, min: 0.3, pts: [] },
    { size: 1.7, min: 0.08, pts: [] },
  ];
  for (let row = 0, y = 124; y < CARD_H - DIE_CUT; row++, y += step) {
    for (let x = 342 + (row % 2) * (step / 2); x < CARD_W - DIE_CUT; x += step) {
      // The fade-in at the left and top edges keeps the halo from reading as a panel of dots.
      const edge = Math.min(1, (x - 342) / 70, (y - 124) / 50);
      const t = (1 - Math.hypot(x - cx, (y - cy) * 0.9) / reach) * edge;
      const band = bands.find((b) => t >= b.min);
      band?.pts.push(`M${x} ${y}h0`);
    }
  }
  return bands.map((b) => ({ size: b.size, d: b.pts.join('') }));
}

export function endCardLayout(p: EndCardData): EndCardLayout {
  validate(p);
  const f = endFields(p);
  const callSign = place(alfa, f.callSign, MARGIN, 30 + CALL_SIGN_CAP, CALL_SIGN_CAP / CAP, 40, CALL_SIGN_MAX_W);
  const handle = p.handle?.trim() ? place(alfa, p.handle.trim(), MARGIN, 146, 17, 11, ROW_RIGHT - MARGIN) : undefined;
  const credit = place(alfa, `PRINTED IN-HOUSE \u00b7 ${f.callSign}`, MARGIN, 378, 9, 9, 300);
  const signOff = place(alfa, '73', 0, ROW_YS[4], 26, 26, 80);
  signOff.x = ROW_RIGHT - signOff.width;

  const nTicks = p.of <= MAX_TICKS ? p.of : 0;
  const ticksWidth = nTicks ? nTicks * TICK + (nTicks - 1) * TICK_GAP : 0;
  const ticks = nTicks
    ? Array.from({ length: nTicks }, (_, i): Tick => ({ x: ROW_RIGHT - ticksWidth + i * (TICK + TICK_GAP), y: ROW_YS[1] - 11, size: TICK, marked: i + 1 === p.member }))
    : undefined;

  const spec: { key: Row['key']; label: string; y: number; value?: string; right: number }[] = [
    { key: 'freq', label: 'CONF. QSO ON FREQ', y: ROW_YS[0], value: f.freq, right: ROW_RIGHT },
    { key: 'ch', label: 'CH', y: ROW_YS[1], value: f.ch, right: ticks ? ROW_RIGHT - ticksWidth - 10 : ROW_RIGHT },
    { key: 'sig', label: 'UR SIG', y: ROW_YS[2], value: f.sig, right: ROW_RIGHT },
    { key: 'remarks', label: 'REMARKS', y: ROW_YS[3], value: p.remarks?.trim(), right: ROW_RIGHT },
    { key: 'qslby', label: 'QSL BY', y: ROW_YS[4], value: (p.qslBy ?? DEFAULT_QSL_BY).trim(), right: signOff.x - 10 },
  ];
  const rows = spec.map((s): Row => {
    const label = place(alfa, s.label, MARGIN, s.y, 14, 14, 200);
    const x1 = label.x + label.width + 8;
    const rule = { x1, x2: s.right, y: s.y + 2 };
    const { rot, dy } = penTilt(s.key);
    const value = s.value ? place(ems, s.value, x1 + 8, s.y - 3 + dy, 26, 16, rule.x2 - x1 - 12, rot) : undefined;
    return { key: s.key, label, rule, value };
  });

  return {
    width: CARD_W,
    height: CARD_H,
    margin: MARGIN,
    rightLimit: RIGHT_LIMIT,
    callSign,
    handle,
    rows,
    ticks,
    signOff,
    credit,
    halftone: halftone(),
    sticker: { x: 345, y: 122, size: 290, rot: -9, cx: 490, cy: 267 },
  };
}

export const at = (p: Placed) => `translate(${p.x} ${p.y})${p.rot ? ` rotate(${p.rot})` : ''}`;

export function Printed({ p, part }: { p: Placed; part: string }) {
  return <path data-qsl={part} className={PRINT_FILL} d={p.d} transform={at(p)} />;
}

/** Everything inside the stock: halftone, sticker, lettering, blanks. The frame draws the die-cut and the stock. */
export default function EndCardArt({ data }: { data: EndCardData }) {
  const clip = useId();
  const l = endCardLayout(data);
  const s = l.sticker;
  return (
    <>
      <defs>
        <clipPath id={clip}>
          <rect x={DIE_CUT} y={DIE_CUT} width={CARD_W - 2 * DIE_CUT} height={CARD_H - 2 * DIE_CUT} rx={7} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        {l.halftone.map((h) => (
          <path key={h.size} data-qsl="halftone" className={`${RULE_STROKE} fill-none`} d={h.d} strokeWidth={h.size} strokeLinecap="round" />
        ))}
        <image data-qsl="sticker" href={data.sticker} x={s.x} y={s.y} width={s.size} height={s.size} transform={`rotate(${s.rot} ${s.cx} ${s.cy})`} />
      </g>
      <Printed p={l.callSign} part="call-sign" />
      {l.handle && <Printed p={l.handle} part="handle" />}
      {l.rows.map((r) => (
        <g key={r.key}>
          <Printed p={r.label} part="label" />
          <line data-qsl="rule" className={RULE_STROKE} x1={r.rule.x1} x2={r.rule.x2} y1={r.rule.y} y2={r.rule.y} strokeWidth={1.2} />
          {r.value && (
            <path data-qsl="pen" className={`${PEN_STROKE} fill-none`} d={r.value.d} transform={at(r.value)} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
          )}
        </g>
      ))}
      {l.ticks?.map((t) => (
        <g key={t.x}>
          <rect data-qsl="box" className={`${RULE_STROKE} fill-none`} x={t.x} y={t.y} width={t.size} height={t.size} strokeWidth={1.2} />
          {t.marked && (
            <path
              data-qsl="mark"
              className={`${PEN_STROKE} fill-none`}
              d={`M${t.x + 1.5} ${t.y + 2.5}L${t.x + t.size - 1.5} ${t.y + t.size - 1}M${t.x + t.size - 2} ${t.y + 1.5}L${t.x + 2.5} ${t.y + t.size + 1}`}
              strokeWidth={1.9}
              strokeLinecap="round"
            />
          )}
        </g>
      ))}
      <Printed p={l.signOff} part="sign-off" />
      <Printed p={l.credit} part="credit" />
    </>
  );
}
