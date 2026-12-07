// Stub (#62 replaces it): the palette's result box. The contract #62 builds on, since palette.tsx is not in its file
// list: `id` is the listbox the input's `aria-controls` names; `query` is the input's text; `input` is the combobox, for
// key handling and `aria-activedescendant`; `onClose` closes the palette (focus returns to the opener). The box is
// at most 8 rows of 44px (352px) and scrolls natively under the page's scroll lock (`data-lenis-prevent`, AD-19).
import type { RefObject } from 'react';

export type ResultsProps = {
  id: string;
  query: string;
  input: RefObject<HTMLInputElement | null>;
  onClose: () => void;
};

export default function Results({ id }: ResultsProps) {
  return (
    <div data-results data-lenis-prevent className="max-h-[352px] touch-pan-y overflow-y-auto overscroll-contain">
      <div id={id} role="listbox" aria-label="Results" />
      <p className="px-4 py-3 text-ui text-text-secondary">Type a word from a title, a heading or a series.</p>
    </div>
  );
}
