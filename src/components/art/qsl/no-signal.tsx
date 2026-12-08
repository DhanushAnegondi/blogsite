import { alfa, ems } from '../../../art/letter';
import { at, penTilt, place, Printed, type Placed, type Tick } from './end-card-art';
import { foldPath } from './fold-path';
import { CARD_H, CARD_W, PEN_STROKE, RULE_STROKE } from './stock';

/**
 * The 404 card (E05-REQ-11/18, EXPERIENCE.md#qsl-cards): lilac stock, call sign NO SIGNAL, Ch 404, Ur Sig 0, the
 * requested path folded into Remarks, the other blanks left empty, the "hello" sticker waving at 160px. It ends
 * kindly (peak-end rule): the sticker greets instead of scolding and the card still signs off "73".
 *
 * Anti-average move (antialgorithm, 2026-12-06): the mockup shows "Ur Sig 0" as one pen digit. Here the Ur Sig row is
 * the S-meter of a real radio: nine tick boxes, none crossed, with the pen 0 on the rule before them. It is the end
 * card's channel boxes (series position) turned into a dead signal strength, so one drawing language reads as "you
 * are reading article 3 of 8" on a good page and "0 of 9" on a missing one. Why: the 404 is the same station, tuned
 * to nothing; the card should show the dial, not just say the word.
 */

export interface NoSignalData {
  /** The requested path, raw. The art folds it; the caption under the card prints it unchanged. */
  path: string;
  /** Cleaned "hello" sticker URL, e.g. /stickers/hello-280@2x.webp. */
  sticker: string;
}

const MARGIN = 30;
const RIGHT_LIMIT = CARD_W - MARGIN;
/** The four short rows stop short of the sticker; Remarks runs the full width under both, so a 40 character path stays legible. */
const ROW_RIGHT = 380;
const CALL_SIGN_CAP = 80;
const CAP = 0.78;
const TICK = 13;
const TICK_GAP = 5;
const METER = 9;
const ROW_YS = [176, 210, 244, 278] as const;
const REMARKS_Y = 332;
/** The spec's 160px "hello" on a 560px card, in viewBox units (616 wide). */
const STICKER = (160 * CARD_W) / 560;

type Key = 'conf' | 'ch' | 'sig' | 'remarks' | 'qslby';
export interface NoSignalRow {
  key: Key;
  label: Placed;
  rule: { x1: number; x2: number; y: number };
  value?: Placed;
}

export interface NoSignalLayout {
  width: number;
  height: number;
  margin: number;
  rightLimit: number;
  callSign: Placed;
  rows: NoSignalRow[];
  ticks: Tick[];
  signOff: Placed;
  credit: Placed;
  sticker: { href: string; x: number; y: number; size: number; rot: number; cx: number; cy: number };
}

function validate(d: NoSignalData): void {
  if (typeof d.path !== 'string') throw new Error(`qsl no signal: path must be a string, got ${JSON.stringify(d.path)}`);
}

export function noSignalLabel(d: NoSignalData): string {
  validate(d);
  const folded = foldPath(d.path);
  return ['No signal card. Call sign NO SIGNAL.', 'Ch 404, Ur Sig 0.', folded ? `Remarks: ${folded}.` : '', 'Other fields empty. QSL by blank, 73.'].filter(Boolean).join(' ');
}

/** The exact path stays readable here, in Inter (EXPERIENCE.md: the 404 caption prints the path unchanged). */
export function noSignalCaption(d: NoSignalData): string {
  validate(d);
  return ['No signal', 'Ch 404', 'Ur Sig 0', d.path ? `Remarks ${d.path}` : ''].filter(Boolean).join(' \u00b7 ');
}

export function noSignalLayout(d: NoSignalData): NoSignalLayout {
  validate(d);
  const callSign = place(alfa, 'NO SIGNAL', MARGIN, 30 + CALL_SIGN_CAP, CALL_SIGN_CAP / CAP, 40, 520);
  const credit = place(alfa, 'NO CONTACT MADE \u00b7 PRINTED IN-HOUSE', MARGIN, 378, 9, 9, 300);
  const signOff = place(alfa, '73', 0, ROW_YS[3], 26, 26, 80);
  signOff.x = ROW_RIGHT - signOff.width;

  const meterWidth = METER * TICK + (METER - 1) * TICK_GAP;
  const ticks = Array.from({ length: METER }, (_, i): Tick => ({ x: ROW_RIGHT - meterWidth + i * (TICK + TICK_GAP), y: ROW_YS[2] - 11, size: TICK, marked: false }));

  const spec: { key: Key; label: string; y: number; value?: string; right: number }[] = [
    { key: 'conf', label: 'CONF. QSO OF', y: ROW_YS[0], right: ROW_RIGHT },
    { key: 'ch', label: 'ON CH', y: ROW_YS[1], value: '404', right: ROW_RIGHT },
    { key: 'sig', label: 'UR SIG', y: ROW_YS[2], value: '0', right: ROW_RIGHT - meterWidth - 10 },
    { key: 'qslby', label: 'QSL BY', y: ROW_YS[3], right: signOff.x - 10 },
    { key: 'remarks', label: 'REMARKS', y: REMARKS_Y, value: foldPath(d.path) || undefined, right: RIGHT_LIMIT },
  ];
  const rows = spec.map((s): NoSignalRow => {
    const label = place(alfa, s.label, MARGIN, s.y, 14, 14, 200);
    const x1 = label.x + label.width + 8;
    const rule = { x1, x2: s.right, y: s.y + 2 };
    const { rot, dy } = penTilt(s.key);
    const value = s.value ? place(ems, s.value, x1 + 8, s.y - 3 + dy, 26, 14, rule.x2 - x1 - 12, rot) : undefined;
    return { key: s.key, label, rule, value };
  });

  const sticker = { href: d.sticker, x: 402, y: 130, size: STICKER, rot: 7, cx: 402 + STICKER / 2, cy: 130 + STICKER / 2 };
  return { width: CARD_W, height: CARD_H, margin: MARGIN, rightLimit: RIGHT_LIMIT, callSign, rows, ticks, signOff, credit, sticker };
}

export default function NoSignalArt({ data }: { data: NoSignalData }) {
  const l = noSignalLayout(data);
  const s = l.sticker;
  return (
    <>
      <image data-qsl="sticker" href={s.href} x={s.x} y={s.y} width={s.size} height={s.size} transform={`rotate(${s.rot} ${s.cx} ${s.cy})`} />
      <Printed p={l.callSign} part="call-sign" />
      {l.rows.map((r) => (
        <g key={r.key}>
          <Printed p={r.label} part="label" />
          <line data-qsl="rule" className={RULE_STROKE} x1={r.rule.x1} x2={r.rule.x2} y1={r.rule.y} y2={r.rule.y} strokeWidth={1.2} />
          {r.value && (
            <path data-qsl="pen" className={`${PEN_STROKE} fill-none`} d={r.value.d} transform={at(r.value)} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />
          )}
        </g>
      ))}
      {l.ticks.map((t) => (
        <rect key={t.x} data-qsl="box" className={`${RULE_STROKE} fill-none`} x={t.x} y={t.y} width={t.size} height={t.size} strokeWidth={1.2} />
      ))}
      <Printed p={l.signOff} part="sign-off" />
      <Printed p={l.credit} part="credit" />
    </>
  );
}
