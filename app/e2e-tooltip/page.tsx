import { notFound } from 'next/navigation';
import { TooltipHarness } from '../../src/components/ui/tooltip/harness';

// Dev-only harness for tests/e2e/e01-tooltip.sh. A production build answers 404 unless ENABLE_E2E_ROUTES=1.
// Read per request: a static page would run the guard once at build time, so `ENABLE_E2E_ROUTES=1 next start` alone still gave 404.
export const dynamic = 'force-dynamic';

export default function TooltipE2E() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  return (
    <main id="main" className="grid min-h-dvh place-items-center">
      <TooltipHarness />
    </main>
  );
}
