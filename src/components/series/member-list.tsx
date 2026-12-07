'use client';

import Link from 'next/link';
import { useRiseOnEnter } from '../../motion/rise';
import type { StickerId } from '../art/sticker';

/** One series member as plain data, so the server page builds it once and the client list only renders it. */
export type MemberRow = {
  key: string;
  title: string;
  /** null for a planned member: no link. */
  href: string | null;
  position: number;
  total: number;
  sticker: StickerId | null;
  planned: boolean;
};

// Same row as the index (shell/index-row.tsx): 14px glyph | title | "x of n". `min-h-11` keeps it a 44px target at every
// width. A planned row is a plain div: not a link, not focusable, so the dashed square and the word carry the state.
const ROW =
  '-mx-[10.5px] grid min-h-11 grid-cols-[14px_minmax(0,1fr)_auto] items-center gap-x-[14px] rounded-row px-[10.5px] py-[7px] text-row-phone md:text-ui';

// The rise transforms each row element itself, never its <li>: same rule as shell/index-row.tsx.
export default function MemberList({ rows }: { rows: MemberRow[] }) {
  const rise = useRiseOnEnter();
  if (rows.length === 0) return null;
  return (
    <ol>
      {rows.map((row) => {
        const of = (
          <span className="flex items-center gap-2 text-right text-gray-11 tabular-nums">
            {row.planned && <span>planned</span>}
            <span>
              {row.position} of {row.total}
            </span>
          </span>
        );
        return (
          <li key={row.key}>
            {row.href ? (
              <Link ref={rise} href={row.href} data-series-member data-press className={`${ROW} text-text`}>
                <img
                  src={`/stickers/${row.sticker}-56@1x.webp`}
                  width={14}
                  height={14}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  draggable={false}
                  className="block size-[14px] max-w-none select-none"
                />
                <span className="truncate">{row.title}</span>
                {of}
              </Link>
            ) : (
              <div ref={rise} data-series-member data-planned className={`${ROW} text-gray-11`}>
                <span data-status aria-hidden="true" className="block size-[14px] rounded-[3px] border border-dashed border-in-progress" />
                <span className="truncate">{row.title}</span>
                {of}
              </div>
            )}
          </li>
        );
      })}
    </ol>
  );
}
