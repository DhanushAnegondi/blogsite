import { Breadcrumbs } from '../vendor/nexvyn/breadcrumbs';

export interface BreadcrumbsProps {
  /** The Article's series: the middle crumb, `/series/<slug>`. */
  series: { slug: string; title: string };
  /** The Article itself: the last crumb, `/writing/<slug>`, `aria-current="page"`. */
  article: { slug: string; title: string };
}

/**
 * Home / {Series} / {Article} (E02-REQ-15, EXPERIENCE.md#9). The row is 44px high, the same footprint the plain-text
 * stub had, so the header does not move. `-ml-2` cancels the link padding so the text lines up with the column edge.
 */
export default function ArticleBreadcrumbs({ series, article }: BreadcrumbsProps) {
  return (
    <Breadcrumbs
      className="-ml-2"
      items={[
        { label: 'Home', href: '/' },
        { label: series.title, href: `/series/${series.slug}` },
        { label: article.title, href: `/writing/${article.slug}` },
      ]}
    />
  );
}
