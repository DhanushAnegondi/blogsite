import { notFound } from 'next/navigation';
import { IconLab } from '../../src/components/ui/icons/icon-lab';

// Dev-only harness for the #19 icon e2e flow and the skiper42 side-by-side. 404 in production unless ENABLE_E2E_ROUTES=1.
// Read per request: a static page would run the guard once at build time, so `ENABLE_E2E_ROUTES=1 next start` alone still gave 404.
export const dynamic = 'force-dynamic';

export default function IconsLabPage() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  return <IconLab />;
}
