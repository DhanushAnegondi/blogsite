import type { ReactNode } from 'react';
import EndCardArt, { DEFAULT_QSL_BY, endFields, type EndCardData } from './end-card-art';
import { CARD_H, CARD_W, DIE_CUT, DIE_CUT_FILL, STOCKS, isStockName, type StockName } from './stock';

/**
 * The QSL card frame (E05-REQ-11/12): cream die-cut, one saturated stock, a role="img" art with the full label, and an
 * Inter 12 caption directly under it that repeats the fields as text. The card has no animation (INV-4); the receipt's
 * 150ms fade is added by the receipt variant (#36), not here.
 */

/** Variants join this union as they land; the end card is the first (#35), receipt and no signal follow (#36). */
export type QslCardProps = { variant: 'end'; stock?: StockName } & EndCardData;

const STOCK_FOR: Record<QslCardProps['variant'], StockName> = { end: 'orange' };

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

function Frame({ stock, label, caption, children }: { stock: StockName; label: string; caption: string; children: ReactNode }) {
  return (
    <figure className="m-0 w-full min-w-[288px] max-w-[620px]">
      <svg viewBox={`0 0 ${CARD_W} ${CARD_H}`} role="img" aria-label={label} className="block h-auto w-full">
        <rect data-qsl="die-cut" className={DIE_CUT_FILL} width={CARD_W} height={CARD_H} rx={12} />
        <rect data-qsl="stock" className={STOCKS[stock].fill} x={DIE_CUT} y={DIE_CUT} width={CARD_W - 2 * DIE_CUT} height={CARD_H - 2 * DIE_CUT} rx={7} />
        {children}
      </svg>
      <figcaption className="mt-2 text-meta tabular-nums text-gray-11">{caption}</figcaption>
    </figure>
  );
}

export default function QslCard(props: QslCardProps) {
  const { variant, stock = STOCK_FOR[variant], ...data } = props;
  if (!isStockName(stock)) throw new Error(`qsl card: stock must be one of ${Object.keys(STOCKS).join(', ')}, got ${JSON.stringify(stock)}`);
  return (
    <Frame stock={stock} label={endLabel(data)} caption={endCaption(data)}>
      <EndCardArt data={data} />
    </Frame>
  );
}
