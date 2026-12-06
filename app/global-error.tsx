'use client';

import { Inter } from 'next/font/google';
import { useLayoutEffect } from 'react';
import { applyStoredTheme } from '../src/components/shell/theme-script';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });

// E01-REQ-33: the root layout itself threw, so it is gone. This file brings its own <html> and <body>, the same tokens
// and Inter, and the same two ways back as error.tsx. The stored theme is applied by applyStoredTheme, else the OS
// decides (color-scheme: light dark).
export default function GlobalError() {
  useLayoutEffect(applyStoredTheme, []);
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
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
              {/* A full page load on purpose: the root layout is broken, so the router cannot be trusted. */}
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
        </main>
      </body>
    </html>
  );
}
