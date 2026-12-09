import type { Metadata } from 'next';
import { Inter, JetBrains_Mono } from 'next/font/google';
import type { ReactNode } from 'react';
import { getSeries } from '../src/content';
import RouteLoader from '../src/components/art/route-loader';
import PaletteRoot from '../src/components/search/palette-root';
import { buildNavItems } from '../src/components/shell/nav-items';
import Shell from '../src/components/shell/shell';
import { THEME_SCRIPT } from '../src/components/shell/theme-script';
import { suggestionsEnabled } from '../src/lib/flags';
import SmoothScroll from '../src/motion/smooth-scroll';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
// AD-11 (amended by issue 177): Inter is the one face and the only preload; the mono loads when code is on the page.
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
  preload: false,
});

export const metadata: Metadata = {
  title: 'Dhanush Anegondi',
  description: 'Project write-ups, data engineering concepts and notes on research papers.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        {/* shortcut: the nav reads ENABLE_SUGGESTIONS at build time; rebuild after flipping it */}
        <Shell nav={buildNavItems(getSeries(), suggestionsEnabled())}>{children}</Shell>
        <SmoothScroll />
        <RouteLoader />
        <PaletteRoot />
      </body>
    </html>
  );
}
