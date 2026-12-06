import ImageTrailMount from '../src/components/art/image-trail-mount';
import IndexList from '../src/components/shell/index-list';
import { buildIndexRows } from '../src/components/shell/index-row';
import { getArticles, getSeries } from '../src/content';

// Static: the index is built from content/ at build time (AD-1). CONTENT_DIR points dev and e2e at fixtures.
export default function Home() {
  const rows = buildIndexRows(getArticles(), getSeries());
  return (
    <main id="main" className="mx-auto w-full max-w-[560px] px-4 py-12 md:px-3">
      <h1 className="sr-only">Writing</h1>
      <IndexList rows={rows} />
      <ImageTrailMount />
    </main>
  );
}
