'use client';

// The rail's nav (E01-REQ-30, E01-REQ-31; issue 177 sourcetms.md 10.3). Links are built once on the server; this only marks
// the current one, which is darker and nothing else (weight stays 400). Hover and keyboard focus fade in the dot plate,
// a ::before that is always there, on --dur-colour and --ease (0ms under reduced motion), so nothing comes and goes.
// The plate is the reference's 28px; the link around it keeps the 44px target (Fitts wins over the 28px pitch).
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
              className="relative isolate -mx-2 flex min-h-11 items-center rounded-row px-2 text-ui text-text-secondary transition-colors hover:text-gray-12 focus-visible:text-gray-12 aria-[current=page]:text-gray-12 before:absolute before:inset-x-0 before:inset-y-2 before:-z-10 before:opacity-0 before:transition-opacity before:dot-plate hover:before:opacity-100 focus-visible:before:opacity-100"
            >
              <span className="truncate">{label}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
