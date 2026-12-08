'use client';
// D1, AD-11: the code-morph controls load after the page (next/dynamic, ssr: false), so the article's first-load
// scripts carry only this wrapper. Until they arrive the same row renders as plain spans: nothing shifts, nothing is
// focusable, and step 1 already reads in the server HTML.
import dynamic from 'next/dynamic';
import { createContext, use } from 'react';

export type IslandProps = { id: string; labels: string[] };

export const ROW = 'flex items-start gap-2 p-1'; // p-1 keeps the 2px focus ring + 2px offset inside the block's clip
export const PILL = 'group inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center px-0.5 font-sans text-ui text-gray-11';
// One row that scrolls sideways at phone width (issue 200). p-1 with -m-1 keeps the 4px focus ring inside the scroll clip.
// While it can scroll right, tabs.tsx sets data-more and the last 24px fade out (issue 227); scroll-pr keeps a focused tab clear of it.
export const TABLIST =
  '-m-1 flex min-w-0 flex-1 scroll-pl-1 scroll-pr-[28px] overflow-x-auto p-1 data-[more=true]:[mask-image:linear-gradient(to_right,#000_calc(100%_-_24px),transparent)]';
export const PILL_FACE = 'rounded-full px-3 py-1 group-hover:text-gray-12 group-data-selected:bg-gray-3 group-data-selected:text-gray-12';

// `loading` gets no props from next/dynamic; the labels reach it through context.
const Props = createContext<IslandProps>({ id: '', labels: [] });

function StaticRow() {
  const { labels } = use(Props);
  return (
    <div className={ROW} aria-hidden="true">
      {labels.length > 1 && (
        <div className={TABLIST}>
          {labels.map((label, i) => (
            <span key={i} className={PILL} data-selected={i === 0 || undefined}>
              <span className={PILL_FACE}>{label}</span>
            </span>
          ))}
        </div>
      )}
      <span className="ml-auto size-11 shrink-0" />
    </div>
  );
}

const Tabs = dynamic(() => import('./tabs'), { ssr: false, loading: StaticRow });

export function CodeMorphIsland(props: IslandProps) {
  return (
    <Props value={props}>
      <Tabs {...props} />
    </Props>
  );
}
