// The rail's links as plain data (E01-REQ-30): Writing first, the series in metadata order, About, then Suggestions
// WHERE the flag is on. The loader gives the series; the flag comes from flags.ts (AD-15). Pure, so it is unit-tested.
import type { Series } from '../../content';

export type NavItem = { href: string; label: string };

/** The one-line description the rail and the menu sheet both print. */
export const DESCRIPTION = 'Write-ups of things I built and measured, and notes on papers I rebuilt.';

/** Hick's law: never more than 7 links in the rail. */
export const MAX_NAV = 7;

export function buildNavItems(series: Array<Pick<Series, 'slug' | 'title'>>, suggestions: boolean): NavItem[] {
  const tail: NavItem[] = [{ href: '/about', label: 'About' }, ...(suggestions ? [{ href: '/suggestions', label: 'Suggestions' }] : [])];
  const individual = series.map((s) => ({ href: `/series/${s.slug}`, label: s.title }));
  // Too many series: one "Series" link stands for all of them (EXPERIENCE.md#information-architecture).
  const middle = 1 + individual.length + tail.length > MAX_NAV ? [{ href: '/series', label: 'Series' }] : individual;
  return [{ href: '/', label: 'Writing' }, ...middle, ...tail];
}

/** The href of the link that marks the current route: `/` only on `/`, every other link on its own path or below it. */
export function activeHref(pathname: string, items: NavItem[]): string | null {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname;
  let best: string | null = null;
  for (const { href } of items) {
    const hit = href === '/' ? path === '/' : path === href || path.startsWith(`${href}/`);
    if (hit && (best === null || href.length > best.length)) best = href;
  }
  return best;
}
