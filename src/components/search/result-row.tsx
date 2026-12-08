import type { Row } from '../../search/groups';

export type ResultRowProps = { id: string; row: Row; hint?: string; selected: boolean; onRun: () => void; onSelect: () => void };

// Where the last mouse move was: rows reflowing or scrolling under a still pointer fire moves too, and must not select.
let last = '';

/**
 * One palette result (E03-REQ-16, INV-6): 44px on every width, one style for every group (law of similarity). The rows
 * bleed 10.5px like index-row.tsx, so the sliding plate (HighlightPlate) lands exactly on the row.
 */
export default function ResultRow({ id, row, hint, selected, onRun, onSelect }: ResultRowProps) {
  return (
    <div
      id={id}
      role="option"
      aria-selected={selected}
      data-result-row
      onClick={onRun}
      onPointerMove={(e) => {
        const at = `${e.clientX},${e.clientY}`;
        if (e.pointerType !== 'mouse' || at === last) return; // touch has no hover; a tap opens the row (#62)
        last = at;
        onSelect();
      }}
      className="-mx-[10.5px] flex h-11 cursor-pointer items-center gap-3 rounded-row px-[10.5px] text-ui"
    >
      <span data-result-title className="min-w-0 flex-1 truncate text-gray-12">
        {row.title}
      </span>
      {hint && <span className="min-w-0 max-w-1/2 shrink-0 truncate text-meta text-gray-11">{hint}</span>}
    </div>
  );
}
