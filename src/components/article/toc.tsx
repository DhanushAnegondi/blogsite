import type { Heading } from '../../content/headings';

export interface TocProps {
  /** The Article's h2/h3 list from the loader, in document order; `id` is the anchor in the page (AD-4). */
  headings: readonly Heading[];
}

/**
 * Stub (#47, AD-17 pattern): the sticky "In this post" list from 1200px (E02-REQ-05/06). S8 (#48) replaces this file and
 * keeps the props. The layout owns the breakpoint: this renders inside a slot that is only shown at 1200px and up, and
 * that slot stretches the full article height so the list's own root can be `position: sticky`.
 */
const Toc: (props: TocProps) => null = () => null;

export default Toc;
