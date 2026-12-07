import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import EmptyState from '../../../src/components/art/empty-state';
import Folder from '../../../src/components/series/folder';
import SeriesHeader from '../../../src/components/series/header';
import MemberList, { type MemberRow } from '../../../src/components/series/member-list';
import { getArticles, getSeries } from '../../../src/content';

type Props = { params: Promise<{ series: string }> };

// AD-1: one static page per Series, built from content/ at build time; any other slug is the 404 page, never a
// request-time render.
export const dynamicParams = false;

export function generateStaticParams(): { series: string }[] {
  return getSeries().map((s) => ({ series: s.slug }));
}

const find = (slug: string) => getSeries().find((s) => s.slug === slug);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const series = find((await params).series);
  return series ? { title: series.title, description: series.description } : {};
}

export default async function SeriesPage({ params }: Props) {
  const series = find((await params).series);
  if (!series) notFound();
  const published = new Map(getArticles().map((a) => [a.slug, a]));
  // INV-15: a `slug` member whose Article is a draft or not humanized is not public. It shows as "Not published yet",
  // never by its file title, and still counts in `total` so positions do not shift when it ships.
  const rows: MemberRow[] = series.members.map((m, i) => {
    const article = 'slug' in m ? published.get(m.slug) : undefined;
    return {
      key: `${i}`,
      title: article ? article.title : 'planned' in m ? m.planned : 'Not published yet',
      href: article ? `/writing/${article.slug}` : null,
      position: i + 1,
      total: series.members.length,
      sticker: article ? article.sticker : null,
      planned: !article,
    };
  });
  const planned = rows.filter((r) => r.planned).length;
  return (
    <main id="main" className="w-full">
      <SeriesHeader series={series} inProgress={planned > 0} />
      <Folder
        title={series.title}
        stock={series.stock}
        covers={rows.map((r, i) => {
          const m = series.members[i];
          return { slug: 'slug' in m && !r.planned ? m.slug : null, title: r.title };
        })}
      />
      <div className="mt-[42px]">
        {planned === rows.length && <EmptyState kind="series" planned={planned} />}
        <MemberList rows={rows} />
      </div>
    </main>
  );
}
