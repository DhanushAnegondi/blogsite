export interface BreadcrumbsProps {
  /** The Article's series: the middle crumb, `/series/<slug>`. */
  series: { slug: string; title: string };
  /** The Article itself: the last crumb, `/writing/<slug>`, `aria-current="page"`. */
  article: { slug: string; title: string };
}

/**
 * Stub (#47, AD-17 pattern): Home / {Series} / {Article} as plain text in a 44px row, so the header keeps its final
 * height. S16 replaces this file with working links (E02-REQ-15) and keeps the props.
 */
export default function Breadcrumbs({ series, article }: BreadcrumbsProps) {
  return (
    <nav aria-label="Breadcrumbs" className="flex min-h-11 items-center text-meta text-text-secondary">
      <p className="min-w-0 truncate">{`Home / ${series.title} / ${article.title}`}</p>
    </nav>
  );
}
