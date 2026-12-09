'use client';

import { Inter } from 'next/font/google';
import RenderError from '../src/components/shell/render-error';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });

// E01-REQ-33: the root layout itself threw, so it is gone. This file brings its own <html> and <body>, the same tokens
// and Inter, and the same two ways back as error.tsx. The OS decides the theme until the stored one is applied.
export default function GlobalError() {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body>
        <main id="main" className="mx-auto w-full max-w-[644px] px-4 py-12 md:px-3">
          <RenderError />
        </main>
      </body>
    </html>
  );
}
