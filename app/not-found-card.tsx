'use client';

// The part of the 404 that needs the requested path. not-found.tsx gets no params and the page is prerendered once for
// every unknown URL, so headers() cannot know the path (and would make it dynamic); usePathname reads the address bar on
// the client. The server HTML is the same card with an empty path, the client fills it in at hydration (no mismatch:
// the server snapshot is empty on purpose).
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import { keyHint } from '../src/components/shell/key-hint';

// The root not-found ships inside every route's first load, so the QSL art (12 KB gzip) is its own chunk, fetched only when a
// 404 renders it (issue 191). Still server-rendered: the card is in the 404's first HTML.
const QslCard = dynamic(() => import('../src/components/art/qsl/qsl-card'));

const noop = () => () => {};
const platform = () => navigator.platform || navigator.userAgent;
// The server cannot know the platform: it prints Ctrl K and a Mac reader's first client render swaps it in place.
const onServer = () => '';
const onLive = () => true;
const notLive = () => false;

// sourcetms.md 9: label left, where it goes right. The index is first: it is the way back.
const ELSEWHERE = [
  { href: '/', label: 'Writing', hint: 'the index, newest first' },
  { href: '/about', label: 'About', hint: 'who writes this' },
  { href: '/design', label: 'Design', hint: 'how this site is set' },
];

export default function NotFoundCard() {
  const hint = keyHint(useSyncExternalStore(noop, platform, onServer));
  const pathname = usePathname();
  const live = useSyncExternalStore(noop, onLive, notLive);
  const path = live ? pathname : '';
  return (
    <>
      <QslCard variant="no-signal" path={path} sticker="/stickers/hello-160@2x.webp" />
      <h1 className="mt-6 text-h1-phone md:text-label md:font-medium">Page not found</h1>
      <p data-not-found-line className="mt-2 max-w-[60ch] text-label text-text-secondary">
        {path ? (
          <>
            Nothing at <code className="rounded-cover bg-gray-3 px-[5.25px] py-[1.75px] font-mono text-[0.92em]">{path}</code>.
          </>
        ) : (
          'Nothing here.'
        )}{' '}
        The index lists everything that is live.
      </p>
      <h2 className="mt-12 text-label font-medium">Elsewhere</h2>
      <ul className="mt-3 list-none p-0">
        {ELSEWHERE.map(({ href, label, hint: what }, i) => (
          <li key={href}>
            <Link
              href={href}
              data-not-found-row
              data-not-found-index={i === 0 ? '' : undefined}
              className="relative isolate -mx-[10.5px] flex min-h-11 items-center justify-between gap-4 rounded-row px-[10.5px] text-ui text-gray-12 before:absolute before:inset-x-0 before:inset-y-1 before:-z-10 before:opacity-0 before:transition-opacity before:dot-plate hover:before:opacity-100 focus-visible:before:opacity-100"
            >
              <span>{label}</span>
              <span className="text-text-secondary">{what} →</span>
            </Link>
          </li>
        ))}
      </ul>
      <p data-not-found-hint className="mt-6 text-label text-text-secondary max-lg:hidden">
        Or press{' '}
        <kbd data-key-hint className="rounded-cover border border-hairline px-1.5 font-sans text-small text-gray-11">
          {hint}
        </kbd>{' '}
        to search.
      </p>
    </>
  );
}
