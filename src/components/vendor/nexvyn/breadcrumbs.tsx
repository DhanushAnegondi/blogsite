// Source: https://ui.nexvyn.dev/r/breadcrumbs.json | Licence: free for personal and commercial use, no attribution (nexvyn site terms) | Installed: 2026-12-06 | Local change: modified 2026-12-06 (restyled to site tokens: gray ramp, text-ui, 150ms colour on the site curve, global focus ring, 44px hit area; hover sound, accent colour, count-based collapse, sizes and JSON-LD removed; the last crumb is a link with aria-current; the last label truncates in the middle; imports cn relatively); modified 2026-12-07 (chevron gets 6px each side so a crumb's focus ring, which reaches 4px past its box, never covers it, issue 192).
import Link from 'next/link';
import type { HTMLAttributes } from 'react';
import { cn } from '../../../lib/cn';

export interface BreadcrumbItem {
  label: string;
  href: string;
  title?: string;
}

export interface BreadcrumbsProps extends HTMLAttributes<HTMLElement> {
  /** The whole trail, first to last. The last item is the current page. */
  items: BreadcrumbItem[];
  'aria-label'?: string;
}

/** How much of a label stays visible after the ellipsis when it is cut in the middle. */
const TAIL = 14;

/**
 * Splits a label for middle truncation: `head` shrinks with an ellipsis, `tail` always shows. The tail starts on a
 * word when the label has one near its end, so the cut reads "Moving trades from a... on the way".
 * `head + tail` is always the label; a label that fits in the tail comes back whole.
 */
export function splitMiddle(label: string): { head: string; tail: string } {
  if (label.length <= TAIL) return { head: label, tail: '' };
  const space = label.indexOf(' ', label.length - TAIL);
  const from = space > 0 && space < label.length - 3 ? space : label.length - 8;
  return { head: label.slice(0, from), tail: label.slice(from) };
}

const Chevron = () => (
  <svg
    aria-hidden="true"
    width="12"
    height="12"
    viewBox="0 0 12 12"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    className="mx-1.5 shrink-0 text-gray-9"
  >
    <path d="M4.5 2.5l3 3.5-3 3.5" />
  </svg>
);

/**
 * A trail of working links (E02-REQ-15). Every crumb is a 44px-high link; the last one carries `aria-current="page"`.
 * Under 768px the row stays on one line: a middle crumb is cut at its end, the last crumb in its middle. From 768px
 * it wraps. Pure CSS, so it works before any script. Hover is the site's 150ms colour change (0ms under reduced
 * motion, set on `--dur-colour`); the focus ring is the global one.
 */
export function Breadcrumbs({ items, className, 'aria-label': ariaLabel = 'Breadcrumb', ...props }: BreadcrumbsProps) {
  return (
    <nav aria-label={ariaLabel} className={className} {...props}>
      <ol className="flex items-center max-md:flex-nowrap md:flex-wrap">
        {items.map((item, i) => {
          const last = i === items.length - 1;
          const { head, tail } = splitMiddle(item.label);
          return (
            <li
              key={`${i}-${item.href}`}
              className={cn('flex items-center text-ui', i === 0 && 'shrink-0', last ? 'min-w-0 max-md:flex-1' : i > 0 && 'min-w-0 max-md:max-w-[40%]')}
            >
              <Link
                href={item.href}
                title={item.title ?? item.label}
                aria-current={last ? 'page' : undefined}
                data-press
                className={cn(
                  'flex min-h-11 min-w-11 items-center rounded-sm px-2 transition-colors',
                  last ? 'text-text' : 'text-text-secondary hover:text-text',
                )}
              >
                {last ? (
                  <>
                    <span aria-hidden="true" className="flex min-w-0 md:block">
                      <span className="truncate md:overflow-visible md:whitespace-normal">{head}</span>
                      {tail && <span className="whitespace-pre max-md:shrink-0">{tail}</span>}
                    </span>
                    <span className="sr-only">{item.label}</span>
                  </>
                ) : (
                  <span className="truncate md:overflow-visible md:whitespace-normal">{item.label}</span>
                )}
              </Link>
              {!last && <Chevron />}
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
