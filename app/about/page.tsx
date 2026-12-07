import { notFound } from 'next/navigation';
import { PROSE } from '../../src/components/prose';
import { readCollection } from '../../src/content';
import { compileMdx } from '../../src/content/mdx/compile';

export const metadata = { title: 'About' };

// E01-REQ-14: /about is content/about.mdx in the article column. The loader's own reader finds it at the content
// root (AD-2); the one MDX compile renders it (AD-4). No drop cap, no end card and no motion: it is a reading page,
// set on the article type of sourcetms.md 7 (issue 177).
export default async function About() {
  const entry = readCollection('.').find((e) => e.slug === 'about');
  if (!entry) notFound();
  const Content = await compileMdx(entry.body, undefined, entry.file);
  return (
    <main id="main" className="w-full">
      <article data-about className={`${PROSE} [&_h1]:mb-9`}>
        <Content />
      </article>
    </main>
  );
}
