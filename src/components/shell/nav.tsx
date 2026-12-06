'use client';

// The rail's nav (E01-REQ-30, E01-REQ-31). Links are built once on the server; this only marks the current one.
// The bar is a ::before that is always there and fades in with `aria-current` (and the link colour fades with it, on
// --dur-colour and --ease, which are 0ms under reduced motion), so a route change updates the same
// nodes in place and nothing shifts. The bar sits left of the text, in the rail's margin.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { activeHref, type NavItem } from './nav-items';

export function Nav({ items }: { items: NavItem[] }) {
  const current = activeHref(usePathname(), items);
  return (
    <nav aria-label="Site">
      <ul className="m-0 list-none p-0">
        {items.map(({ href, label }) => (
          <li key={href}>
            <Link
              href={href}
              data-nav-link
              aria-current={href === current ? 'page' : undefined}
              className="relative flex h-11 items-center rounded-sm text-ui text-text-secondary transition-colors hover:text-gray-12 aria-[current=page]:text-gray-12 before:absolute before:top-3.25 before:-left-3 before:h-[18px] before:w-0.5 before:bg-gray-12 before:opacity-0 before:transition-opacity aria-[current=page]:before:opacity-100"
            >
              <span className="truncate">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
