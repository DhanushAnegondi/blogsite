import type { Metadata } from 'next';
import { Inter, JetBrains_Mono, Pirata_One } from 'next/font/google';
import type { ReactNode } from 'react';
import { getSeries } from '../src/content';
import { buildNavItems } from '../src/components/shell/nav-items';
import Shell from '../src/components/shell/shell';
import { suggestionsEnabled } from '../src/lib/flags';
import SmoothScroll from '../src/motion/smooth-scroll';
import './globals.css';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
const pirataOne = Pirata_One({ weight: '400', subsets: ['latin'], display: 'swap', variable: '--font-pirata-one' });
// AD-11: only Inter and Pirata One preload.
const jetbrainsMono = JetBrains_Mono({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-jetbrains-mono',
  preload: false,
});

// AD-14: the only reader of localStorage['theme']. Runs in <head>, before first paint, so there is no flash and no CLS.
// A stored light|dark wins; anything else (empty, junk, blocked storage) follows prefers-color-scheme.
const THEME_SCRIPT =
  'var t;try{t=localStorage.getItem("theme")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t;';

export const metadata: Metadata = {
  title: 'Dhanush Anegondi',
  description: 'Project write-ups, data engineering concepts and notes on research papers.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${pirataOne.variable} ${jetbrainsMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <Shell nav={buildNavItems(getSeries(), suggestionsEnabled())}>{children}</Shell>
        <SmoothScroll />
      </body>
    </html>
  );
}
