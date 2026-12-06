import type { SourceRef } from '../../content/schema/article';

export interface SourceListProps {
  /** The Article's `sources` frontmatter, in its order. */
  sources: readonly SourceRef[];
}

const short = (ref: string) => ref.slice(0, 7);

/**
 * The Article's source refs at the end of the body (E02-REQ-19). Each names the repo, the file when given, and the
 * pinned commit. A public source with a `url` links it; a private repo is named with no link at all (INV-18). Links are
 * 44px tall (INV-6) and open in a new tab like every outside link in the body.
 */
export default function SourceList({ sources }: SourceListProps) {
  if (!sources.length) return null;
  return (
    <section aria-label="Sources" className="mt-10 text-meta text-text-secondary">
      <h2 className="font-medium text-text">Sources</h2>
      <ol className="mt-1">
        {sources.map((s) => {
          const name = s.path ? `${s.repo}/${s.path}` : s.repo;
          return (
            <li key={s.id} className="flex min-h-11 flex-wrap items-center gap-x-1.5">
              {s.visibility === 'public' && s.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center break-all underline underline-offset-4">
                  {name}
                </a>
              ) : (
                <span className="break-all">{name}</span>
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
