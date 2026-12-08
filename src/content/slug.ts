// The one place heading ids are made (AD-4). GitHub's slug rules via github-slugger: lower-case, punctuation dropped,
// spaces to hyphens, non-ASCII letters kept, repeats numbered `-1`, `-2` in document order.
import GithubSlugger, { slug } from 'github-slugger';

/** A heading with no letters or digits slugs to ''; it still needs an id the anchor and the index can share. */
const EMPTY = 'section';

/** One id per heading text, unique within the list. Same input gives the same output. */
export function slugifyHeadings(texts: readonly string[]): string[] {
  const slugger = new GithubSlugger();
  return texts.map((text) => slugger.slug(slug(text) ? text : EMPTY)); // test emptiness statelessly: slugger.slug('') would still be counted
}
