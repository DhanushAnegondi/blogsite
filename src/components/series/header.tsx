import { Breadcrumbs } from '../vendor/nexvyn/breadcrumbs';
import StaggerText from '../vendor/vengenceui/stagger-text';

/**
 * Home / {Series}, then the staggered title and the description (E04-REQ-01). `-ml-2` cancels the crumb's link padding so
 * its text lines up with the h1. An unfinished series says so in words (Zeigarnik); the dashed dot is never the only signal.
 */
export default function SeriesHeader({
  series,
  inProgress,
}: {
  series: { slug: string; title: string; description: string };
  inProgress: boolean;
}) {
  return (
    <>
      <Breadcrumbs
        className="-ml-2"
        items={[
          { label: 'Home', href: '/' },
          { label: series.title, href: `/series/${series.slug}` },
        ]}
      />
      <h1 className="text-h1-phone md:text-label md:font-medium">
        <StaggerText>{series.title}</StaggerText>
      </h1>
      <p className="mt-2 max-w-[60ch] text-label-phone text-text-secondary md:text-label">{series.description}</p>
      {inProgress && (
        <p className="mt-2 flex items-center gap-2 text-ui text-gray-11">
          <span data-status aria-hidden="true" className="block size-2 rounded-full border border-dashed border-in-progress" />
          in progress
        </p>
      )}
    </>
  );
}
