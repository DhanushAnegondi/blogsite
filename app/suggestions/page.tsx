import { notFound } from 'next/navigation';
import SuggestionsClient from '../../src/components/suggestions/suggestions-client';
import { suggestionsEnabled } from '../../src/lib/flags';

// Issue 74, AD-15: proxy.ts already 404s this page unless the flag is on and the request is local; the page repeats the
// flag check in case the proxy is skipped. Read per request (AD-1), so the flag is never baked in at build time.
export const dynamic = 'force-dynamic';
export const metadata = { title: 'Suggestions' };

export default function SuggestionsPage() {
  if (!suggestionsEnabled()) notFound();
  return (
    <main id="main" className="w-full">
      <h1 className="text-h1-phone md:text-label md:font-medium">Suggestions</h1>
      <p className="mt-2 max-w-[60ch] text-label-phone text-text-secondary md:text-label">
        Notes to myself about this site. Each one lands in suggestions/suggestions.md.
      </p>
      <SuggestionsClient />
    </main>
  );
}
