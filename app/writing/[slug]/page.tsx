import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import ArticleLayout from '../../../src/components/article/article-layout';
import { getArticles, getSeries } from '../../../src/content';
import { compileMdx } from '../../../src/content/mdx/compile';

type Props = { params: Promise<{ slug: string }> };

// AD-1: one static page per published Article, built from content/ at build time; any other slug is the 404 page,
// never a request-time render.
export const dynamicParams = false;

export function generateStaticParams(): { slug: string }[] {
  return getArticles().map((a) => ({ slug: a.slug }));
}

const find = (slug: string) => getArticles().find((a) => a.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const article = find((await params).slug);
  return article ? { title: article.title, description: article.summary } : {};
}

export default async function ArticlePage({ params }: Props) {
  const article = find((await params).slug);
  if (!article) notFound();
  // The loader's headings go in, so every h2/h3 id is the one the loader made (AD-4, E02-REQ-17).
  const Content = await compileMdx(article.body, article.headings, article.file);
  return (
    <ArticleLayout article={article} articles={getArticles()} series={getSeries()}>
      <Content />
    </ArticleLayout>
  );
}
