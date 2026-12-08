import type { SourceRef } from '../../content/schema/article';

export interface SourceListProps {
  /** The Article's `sources` frontmatter, in its order. */
  sources: readonly SourceRef[];
}

const short = (ref: string) => ref.slice(0, 7);

/**
 * The Article's source refs at the end of the body (E02-REQ-19). Each names the repo, the file when given, and the
 * pinned commit. A public source with a `url` links it; a private repo is named with no link at all (INV-18). Set like the
 * reference "Sources" (sourcetms.md 7): the article h2, 15/20.6 rows 8.75px apart, the title in gray-12 and the ref muted
 * on the same line. Links are 44px at every width (issue 317: list items, not inline text) by padding that the negative margin takes back (`relative` keeps the padding above the wrapped ref text on the next line), so the rows keep the reference 20.6px (round 1 of issue 314). Links open in a new tab like every outside link.
 */
export default function SourceList({ sources }: SourceListProps) {
  if (!sources.length) return null;
  return (
    <section aria-label="Sources" className="text-text-secondary">
      <h2 className="mt-6 mb-3 text-h2-phone text-gray-12 md:text-h2">Sources</h2>
      <ol className="my-[21px] flex flex-col gap-[8.75px] text-[15px] leading-[20.6px]">
        {sources.map((s) => {
          const name = s.path ? `${s.repo}/${s.path}` : s.repo;
          return (
            <li key={s.id} className="flex flex-wrap items-center gap-x-1.5">
              {s.visibility === 'public' && s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="relative break-all text-gray-12 underline underline-offset-4 -my-[11.71px] inline-flex min-w-11 items-center py-[11.71px]">
                  {name}
                </a>
              ) : (
                <span className="break-all text-gray-12">{name}</span>
              )}
              <span>
                at <code className="font-mono">{short(s.ref)}</code>
                {s.visibility === 'private' ? ' (private repo)' : ''}
              </span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
