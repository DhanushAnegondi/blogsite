import { buildSearchIndex, serializeIndex } from '../../src/search/build-index';

// Written once at build time (AD-6); the palette fetches it after first paint.
export const dynamic = 'force-static';

export function GET(): Response {
  return new Response(serializeIndex(buildSearchIndex()), { headers: { 'content-type': 'application/json; charset=utf-8' } });
}
