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
 * on the same line. Under 768 each row is a 44px hit row and the link fills it. From 768 the link pads 4.375px each way under a negative margin, so its hit box ends at the middle of the 8.75px row gap (29.35px, the reference row pitch, above the WCAG 2.5.8 24px floor) and neighbours never overlap (lead ruling L3, issues 351 and 347); the rows keep the reference 20.6px. `relative` keeps the pad above the wrapped ref text. Links open in a new tab like every outside link.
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
            <li key={s.id} className="flex flex-wrap items-center gap-x-1.5 max-md:min-h-11">
              {s.visibility === 'public' && s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" data-source-link className="relative -my-[4.375px] inline-flex items-center py-[4.375px] break-all text-gray-12 underline underline-offset-4 max-md:my-0 max-md:min-h-11 max-md:py-0">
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
