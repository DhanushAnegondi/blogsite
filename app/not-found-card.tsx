'use client';

// The part of the 404 that needs the requested path. not-found.tsx gets no params and the page is prerendered once for
// every unknown URL, so headers() cannot know the path (and would make it dynamic); usePathname reads the address bar on
// the client. The server HTML is the same card with an empty path, the client fills it in at hydration (no mismatch:
// the server snapshot is empty on purpose).
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useSyncExternalStore } from 'react';
import QslCard from '../src/components/art/qsl/qsl-card';
import { keyHint } from '../src/components/shell/key-hint';

const noop = () => () => {};
const platform = () => navigator.platform || navigator.userAgent;
// The server cannot know the platform: it prints Ctrl K and a Mac reader's first client render swaps it in place.
const onServer = () => '';
const onLive = () => true;
const notLive = () => false;

export default function NotFoundCard() {
  const hint = keyHint(useSyncExternalStore(noop, platform, onServer));
  const pathname = usePathname();
  const live = useSyncExternalStore(noop, onLive, notLive);
  const path = live ? pathname : '';
  return (
    <>
      <QslCard variant="no-signal" path={path} sticker="/stickers/hello-160@2x.webp" />
      <p data-not-found-line className="mt-6 text-body text-text">
        {path ? `Nothing at ${path}.` : 'Nothing here.'} The index lists everything that is live.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-3">
        <Link
          href="/"
          data-not-found-index
          className="inline-flex h-11 items-center rounded-row border border-hairline px-4 text-ui text-text hover:bg-gray-3"
        >
          Go to the index
        </Link>
        <p data-not-found-hint className="text-ui text-gray-11 max-lg:hidden">
          Or press{' '}
          <kbd data-key-hint className="rounded-sm border border-b-2 border-hairline px-1.5 font-sans text-meta text-gray-11">
            {hint}
          </kbd>{' '}
          to search.
        </p>
      </div>
    </>
  );
}
