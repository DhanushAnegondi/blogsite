import type { ReactNode } from 'react';
import EndCardArt, { DEFAULT_QSL_BY, endFields, type EndCardData } from './end-card-art';
import NoSignalArt, { noSignalCaption, noSignalLabel, type NoSignalData } from './no-signal';
import ReceiptArt, { RECEIPT_H, RECEIPT_NARROW, receiptCaption, receiptHoles, receiptLabel, type ReceiptData } from './receipt';
import { CARD_H, CARD_W, DIE_CUT, DIE_CUT_FILL, STOCKS, isStockName, type StockName } from './stock';

/**
 * The QSL card frame (E05-REQ-11/12): cream die-cut, one saturated stock, a role="img" art with the full label, and an
 * Inter 12 caption directly under it that repeats the fields as text. The frame has no animation (INV-4); the only
 * motion on any card is the receipt's pen values fading in over 150ms (receipt.tsx). All three variants are server
 * components: nothing here pulls a client runtime into a page (lessons 2026-12-06, #160).
 */

export type QslCardProps =
  | ({ variant: 'end'; stock?: StockName } & EndCardData)
  | ({ variant: 'receipt'; stock?: StockName } & ReceiptData)
  | ({ variant: 'no-signal'; stock?: StockName } & NoSignalData);

const STOCK_FOR: Record<QslCardProps['variant'], StockName> = { end: 'orange', receipt: 'pink', 'no-signal': 'lilac' };

export function endLabel(p: EndCardData): string {
  const f = endFields(p);
  const handle = p.handle?.trim();
  const remarks = p.remarks?.trim();
  return [
    `QSL end card. Call sign ${f.callSign}${handle ? `, ${handle}` : ''}.`,
    `Freq ${f.freq}, Ch ${f.ch}, Ur Sig ${f.sig}.`,
    remarks ? `Remarks: ${remarks.toUpperCase()}.` : '',
    `QSL by ${(p.qslBy ?? DEFAULT_QSL_BY).trim().toUpperCase()}, 73.`,
  ]
    .filter(Boolean)
    .join(' ');
}

export function endCaption(p: EndCardData): string {
  const f = endFields(p);
  const remarks = p.remarks?.trim();
  return [f.callSign, `Freq ${f.freq}`, `Ch ${f.ch}`, `Ur Sig ${f.sig}`, remarks ? `Remarks ${remarks.toUpperCase()}` : ''].filter(Boolean).join(' \u00b7 ');
}

/** A rounded rectangle as a path, so punched holes can share it under fill-rule evenodd. */
const rrect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}H${x + w - r}A${r} ${r} 0 0 1 ${x + w} ${y + r}V${y + h - r}A${r} ${r} 0 0 1 ${x + w - r} ${y + h}H${x + r}A${r} ${r} 0 0 1 ${x} ${y + h - r}V${y + r}A${r} ${r} 0 0 1 ${x + r} ${y}Z`;
const punch = ({ cx, cy, r }: { cx: number; cy: number; r: number }) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;

type Hole = { cx: number; cy: number; r: number };
interface Sheet {
  width: number;
  height: number;
  holes?: Hole[];
  children: ReactNode;
}

/** One drawn card: die-cut, stock, then the art. `className` is how the Frame shows or hides it. */
function Drawing({ stock, label, className, width, height, holes, children }: Sheet & { stock: StockName; label: string; className: string }) {
  const inner = { x: DIE_CUT, y: DIE_CUT, w: width - 2 * DIE_CUT, h: height - 2 * DIE_CUT };
  const cut = holes?.map(punch).join('') ?? '';
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className={className}>
      {holes ? (
        <>
          <path data-qsl="die-cut" className={DIE_CUT_FILL} fillRule="evenodd" d={rrect(0, 0, width, height, 12) + cut} />
          <path data-qsl="stock" className={STOCKS[stock].fill} fillRule="evenodd" d={rrect(inner.x, inner.y, inner.w, inner.h, 7) + cut} />
        </>
      ) : (
        <>
          <rect data-qsl="die-cut" className={DIE_CUT_FILL} width={width} height={height} rx={12} />
          <rect data-qsl="stock" className={STOCKS[stock].fill} x={inner.x} y={inner.y} width={inner.w} height={inner.h} rx={7} />
        </>
      )}
      {children}
    </svg>
  );
}

/**
 * `narrow` is a second, taller drawing of the same card (the receipt, #172): the card is a size container, and under
 * NARROW_BELOW px of its own width (508, written out in the class names below because Tailwind reads them as text; a test
 * pins the two together) the wide drawing is hidden and this one shown. The hidden one is display:none, so
 * only one role="img" is exposed and only one is measured.
 */
function Frame({ stock, label, caption, height = CARD_H, maxW = 'max-w-[620px]', holes, narrow, children }: { stock: StockName; label: string; caption: string; height?: number; maxW?: string; holes?: Hole[]; narrow?: Sheet; children: ReactNode }) {
  const base = 'h-auto w-full';
  return (
    <figure className={`m-0 w-full min-w-[288px] ${maxW}${narrow ? ' @container' : ''}`}>
      <Drawing stock={stock} label={label} width={CARD_W} height={height} holes={holes} className={narrow ? `block ${base} @max-[508px]:hidden` : `block ${base}`}>
        {children}
      </Drawing>
      {narrow && (
        <Drawing stock={stock} label={label} width={narrow.width} height={narrow.height} holes={narrow.holes} className={`hidden ${base} @max-[508px]:block`}>
          {narrow.children}
        </Drawing>
      )}
      <figcaption className="mt-[10.5px] text-small leading-[16.5px] tabular-nums text-gray-11 [overflow-wrap:anywhere]">{caption}</figcaption>
    </figure>
  );
}

export default function QslCard(props: QslCardProps) {
  const stock = props.stock ?? STOCK_FOR[props.variant];
  if (!isStockName(stock)) throw new Error(`qsl card: stock must be one of ${Object.keys(STOCKS).join(', ')}, got ${JSON.stringify(stock)}`);
  switch (props.variant) {
    case 'receipt': {
      return (
        <Frame stock={stock} label={receiptLabel(props)} caption={receiptCaption(props)} height={RECEIPT_H} maxW="max-w-[560px]" holes={receiptHoles()} narrow={{ ...RECEIPT_NARROW, holes: receiptHoles(RECEIPT_NARROW.height), children: <ReceiptArt data={props} narrow /> }}>
          <ReceiptArt data={props} />
        </Frame>
      );
    }
    case 'no-signal': {
      return (
        <Frame stock={stock} label={noSignalLabel(props)} caption={noSignalCaption(props)} maxW="max-w-[560px]">
          <NoSignalArt data={props} />
        </Frame>
      );
    }
    default: {
      return (
        <Frame stock={stock} label={endLabel(props)} caption={endCaption(props)}>
          <EndCardArt data={props} />
        </Frame>
      );
    }
  }
}
