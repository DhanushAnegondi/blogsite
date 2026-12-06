import { notFound } from 'next/navigation';

// Dev-only harness for tests/e2e/e01-about.sh (#23): a route that throws while rendering, so app/error.tsx shows.
// A production build answers 404 unless ENABLE_E2E_ROUTES=1.
export const dynamic = 'force-dynamic';

export default function ErrorLab() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  throw new Error('forced render error (e01-about)');
}
