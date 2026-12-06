import { notFound } from 'next/navigation';
import { ThemeToggle } from '../../../src/components/shell/theme-toggle';
import { PressLens } from '../../../src/components/ui/press-lens';
import { TooltipGroup } from '../../../src/components/ui/tooltip';

// Dev-only harness for tests/e2e/e01-theme.sh (#21): the theme control, the press lens and a few rows, until the rail
// exists. A production build answers 404 unless ENABLE_E2E_ROUTES=1.
// Read per request: a static page would run the guard once at build time, so `ENABLE_E2E_ROUTES=1 next start` alone still gave 404.
export const dynamic = 'force-dynamic';

export default function ThemeLab() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  return (
    <TooltipGroup>
      <main id="main" className="mx-auto flex min-h-dvh max-w-xl flex-col justify-center gap-3 px-4">
        <div className="flex items-center justify-between">
          <h1 className="text-title">Theme and press lab</h1>
          <ThemeToggle />
        </div>
        <ul className="flex flex-col gap-1">
          {['Spectral gaps and what they say about a graph', 'Why my index scan beat the sequential one', 'Notes on a paper about learned indexes'].map((t) => (
            <li key={t}>
              <div data-press data-row className="flex h-11 items-center rounded-row px-3 hover:bg-gray-3">
                {t}
              </div>
            </li>
          ))}
        </ul>
        <button type="button" data-press data-lab-button className="h-11 self-start rounded-row border border-hairline px-4">
          A plain button
        </button>
        <label className="flex flex-col gap-1 text-meta text-text-secondary">
          A text field (no lens inside it)
          <input data-press className="h-11 rounded-row border border-hairline bg-transparent px-3 text-ui text-text" defaultValue="type here" />
        </label>
      </main>
      <PressLens />
    </TooltipGroup>
  );
}
