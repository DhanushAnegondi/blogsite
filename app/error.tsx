'use client';

import Link from 'next/link';
import { useLayoutEffect } from 'react';
import { applyStoredTheme } from '../src/components/shell/theme-script';

// E01-REQ-33: a route threw while rendering. The content area says so once, kindly, with two ways back. No sticker (a
// crash is not a surprise to celebrate) and never the message or stack: they stay in the server log and the dev overlay.
// On a hard load Next serves this shell without the root layout's head script, so the stored theme is applied here.
export default function RouteError() {
  useLayoutEffect(applyStoredTheme, []);
  return (
    <main id="main" className="mx-auto w-full max-w-[644px] px-4 py-12 md:px-3">
      <div data-render-error role="alert">
        <p className="text-body text-text">This page broke while loading.</p>
        <div className="mt-4 flex flex-wrap gap-3 text-ui">
          <button
            type="button"
            data-error-reload
            onClick={() => window.location.reload()}
            className="inline-flex h-11 cursor-pointer items-center rounded-row border border-hairline px-4 text-text hover:bg-gray-3"
          >
            Reload
          </button>
          <Link
            href="/"
            data-error-index
            className="inline-flex h-11 items-center rounded-row border border-hairline px-4 text-text hover:bg-gray-3"
          >
            Go to the index
          </Link>
        </div>
      </div>
    </main>
  );
}
