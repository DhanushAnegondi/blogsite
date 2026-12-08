import { NextResponse, type NextRequest } from 'next/server';
import { suggestionsEnabled } from './src/lib/flags';

// AD-15 gate (issue 74): the suggestions page and API exist only with ENABLE_SUGGESTIONS=1 and a loopback Host/Origin.
// Root file, not src/proxy.ts: Next 16 looks for the proxy next to app/, and app/ sits at the repo root here.
const LOOPBACK = new Set(['localhost', '127.0.0.1', '[::1]']);

function loopback(url: string): boolean {
  try {
    return LOOPBACK.has(new URL(url).hostname);
  } catch {
    return false; // no header, or `Origin: null`
  }
}

export function proxy(request: NextRequest) {
  const host = request.headers.get('host');
  const origin = request.headers.get('origin');
  const allowed = suggestionsEnabled() && host !== null && loopback('http://' + host) && (origin === null || loopback(origin));
  if (allowed) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith('/api/')) return new NextResponse(null, { status: 404 });
  // A path no route matches: Next renders app/not-found.tsx (the no-signal card) with HTTP 404.
  return NextResponse.rewrite(new URL('/suggestions-off', request.url));
}

export const config = {
  matcher: ['/suggestions', '/suggestions/:path*', '/api/suggestions', '/api/suggestions/:path*'],
};
