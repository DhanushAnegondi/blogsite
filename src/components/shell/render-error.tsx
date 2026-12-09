'use client';

import { useLayoutEffect } from 'react';
import { applyStoredTheme } from './theme-script';

// E01-REQ-33: the one error block for app/error.tsx and app/global-error.tsx. Never the message or stack: they stay in
// the server log and the dev overlay. The stored theme is applied here because Next serves the error shell without the
// root layout's head script on a hard load.
export default function RenderError() {
  useLayoutEffect(applyStoredTheme, []);
  return (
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
        {/* A full page load on purpose: when the root layout is broken the router cannot be trusted. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a
          href="/"
          data-error-index
          className="inline-flex h-11 items-center rounded-row border border-hairline px-4 text-text hover:bg-gray-3"
        >
          Go to the index
        </a>
      </div>
    </div>
  );
}
