// AD-3, E02-REQ-14: every `<Concept id="...">text</Concept>` must name a file in `content/concepts/`, or the build
// fails. A known concept gets its term, summary, source and `more` as props, so the card needs no second lookup.
// Errors read "<file>: body line <l>: ..." with lines counted from the end of the frontmatter, like code-morph's.
import type { Root } from 'mdast';
import { toString } from 'mdast-util-to-string';
import type { MdxJsxAttribute } from 'mdast-util-mdx-jsx';
import { visit } from 'unist-util-visit';
import type { VFile } from 'vfile';
import { getConcepts, type Concept } from '../concepts';

const CARRIED = ['term', 'summary', 'source', 'more'] as const;
const LISTED_IDS = 8;

export default function remarkConcepts() {
  return (tree: Root, file: VFile): void => {
    // Read the concept files once per body, and only when the body uses one: a page with no concept needs none.
    let concepts: Map<string, Concept> | undefined;

    visit(tree, (node) => {
      if ((node.type !== 'mdxJsxFlowElement' && node.type !== 'mdxJsxTextElement') || node.name !== 'Concept') return;
      const fail = (detail: string): never => {
        throw new Error(`${file.path ?? '<mdx>'}: body line ${node.position?.start.line ?? '?'}: ${detail}`);
      };

      if (node.attributes.some((a) => a.type === 'mdxJsxExpressionAttribute')) fail('<Concept> takes id="..." only: remove the {...} spread');
      const idAttr = node.attributes.find((a): a is MdxJsxAttribute => a.type === 'mdxJsxAttribute' && a.name === 'id');
      if (!idAttr) return fail('<Concept> needs an id: write <Concept id="watermark">link text</Concept>');
      if (idAttr.value == null) return fail('<Concept id> needs a value: write id="watermark"');
      if (typeof idAttr.value !== 'string') return fail('<Concept id> must be a plain string: write id="watermark", not id={...}');
      const id = idAttr.value;
      if (id.trim() === '') return fail('<Concept id=""> is blank: name a file in content/concepts/');
      if (id !== id.trim()) return fail(`<Concept id="${id}"> has spaces around the id: remove the spaces, write id="${id.trim()}"`);
      if (toString(node).trim() === '') return fail(`<Concept id="${id}"> has no link text: put the words the reader sees between the tags`);

      concepts ??= new Map(getConcepts().map((c) => [c.id, c]));
      const found = concepts.get(id);
      if (!found) {
        const known = [...concepts.keys()];
        const list = known.length === 0 ? 'content/concepts/ holds no concept files' : `known ids: ${known.slice(0, LISTED_IDS).join(', ')}${known.length > LISTED_IDS ? ', ...' : ''}`;
        return fail(`<Concept id="${id}"> names no concept: create content/concepts/${id}.md with term, summary and source, or fix the id (${list})`);
      }

      // The concept file is the one source of truth: an author-written term, summary, source or more is replaced.
      node.attributes = node.attributes.filter((a) => !(a.type === 'mdxJsxAttribute' && (CARRIED as readonly string[]).includes(a.name)));
      for (const key of CARRIED) {
        const value = found[key];
        if (value !== undefined) node.attributes.push({ type: 'mdxJsxAttribute', name: key, value });
      }
    });
  };
}
