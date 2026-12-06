import type { Heading } from '../../content/headings';

export interface DockProps {
  /** The Article's h2/h3 list from the loader; "In this post" in the dock lists these. */
  headings: readonly Heading[];
}

/**
 * Stub (#47, AD-17 pattern): the dock under 1200px, holding Top, In this post, Theme and Search (E02-REQ-07/29/30).
 * S9 replaces this file and keeps the props. The layout owns the breakpoint: this renders inside a slot hidden from
 * 1200px up.
 */
const Dock: (props: DockProps) => null = () => null;

export default Dock;
