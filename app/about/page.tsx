import { notFound } from 'next/navigation';
import { readCollection } from '../../src/content';
import { compileMdx } from '../../src/content/mdx/compile';

export const metadata = { title: 'About' };

// E01-REQ-14: /about is content/about.mdx in the article column. The loader's own reader finds it at the content
// root (AD-2); the one MDX compile renders it (AD-4). No drop cap, no end card and no motion: it is a reading page.
export default async function About() {
  const entry = readCollection('.').find((e) => e.slug === 'about');
  if (!entry) notFound();
  const Content = await compileMdx(entry.body, undefined, entry.file);
  return (
    <main id="main" className="mx-auto w-full max-w-[644px] px-4 py-12 md:px-3">
      <article
        data-about
        className="text-body text-text [&_a]:underline [&_a]:underline-offset-4 [&_h1]:mb-6 [&_h1]:text-title [&_h1]:font-medium [&_h2]:mt-10 [&_h2]:mb-3 [&_h2]:font-medium [&_p]:my-4"
      >
        <Content />
      </article>
    </main>
  );
}
