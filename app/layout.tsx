import type { Metadata } from 'next';
import { Inter, JetBrains_Mono, Pirata_One } from 'next/font/google';
import type { ReactNode } from 'react';

const inter = Inter({ subsets: ['latin'], display: 'swap', variable: '--font-inter' });
const pirataOne = Pirata_One({ weight: '400', subsets: ['latin'], display: 'swap', variable: '--font-pirata-one' });
// AD-11: only Inter and Pirata One preload.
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
    <html lang="en" className={`${inter.variable} ${pirataOne.variable} ${jetbrainsMono.variable}`}>
      <body className={inter.className}>
        <a href="#main">Skip to content</a>
        {children}
      </body>
    </html>
  );
}
