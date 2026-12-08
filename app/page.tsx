import IndexList from '../src/components/shell/index-list';
import { buildIndexRows } from '../src/components/shell/index-row';
import { DESCRIPTION } from '../src/components/shell/nav-items';
import { getArticles } from '../src/content';

// Static: the index is built from content/ at build time (AD-1). CONTENT_DIR points dev and e2e at fixtures. The head
// follows the sourcetms.md /notes page: a 14px label h1, one muted line, the list 42px below (issue 177).
export default function Home() {
  const rows = buildIndexRows(getArticles());
  return (
    <main id="main" className="w-full">
      <h1 className="text-h1-phone md:text-label md:font-medium">Writing</h1>
      <p className="mt-2 max-w-[60ch] text-label-phone text-text-secondary md:text-label">{DESCRIPTION}</p>
      <div className="mt-[42px]">
        <IndexList rows={rows} />
      </div>
    </main>
  );
}
