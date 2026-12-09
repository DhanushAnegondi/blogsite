import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';

// Dev-only harness pages (error, loader) for tests/e2e: a production build answers 404 unless ENABLE_E2E_ROUTES=1, read per request.
export const dynamic = 'force-dynamic';

export default function LabLayout({ children }: { children: ReactNode }) {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  return children;
}
