import { notFound } from 'next/navigation';
import { TooltipHarness } from '../../src/components/ui/tooltip/harness';

// Dev-only harness for tests/e2e/e01-tooltip.sh. A production build answers 404 unless ENABLE_E2E_ROUTES=1.
export default function TooltipE2E() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  return (
    <main id="main" className="grid min-h-dvh place-items-center">
      <TooltipHarness />
    </main>
  );
}
