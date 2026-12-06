// AD-4, INV-16: every fenced code block becomes a <CodeMorph steps={...}> node, so no `pre` reaches the page.
// Consecutive sibling fences that carry `step` meta become one node with one step each. Code is tokenised here with
// shiki and the grayscale theme; the component gets tokens with a role, never colours or a highlighter (INV-2).
// Build errors (E02-REQ-26) name the file and the fence: "<file>: code fence <n> (body line <l>): <what to fix>"; lines count from the end of the frontmatter.
import type { Expression, Program } from 'estree';
import type { Code, Parent, Root } from 'mdast';
import type { MdxJsxFlowElement } from 'mdast-util-mdx-jsx';
import { bundledLanguages, bundledLanguagesAlias, createHighlighter, type BundledLanguage, type Highlighter } from 'shiki';
import { visit } from 'unist-util-visit';
import type { VFile } from 'vfile';
import { grayscaleTheme, roleOf, type TokenRole } from './shiki-theme';

export type CodeToken = { v: string; r: TokenRole };

/** One step of a CodeMorph node. A lone fence is a node with one step. */
export type CodeMorphStep = {
  /** Tab text: `title`, else `Step <n>` inside a step group, else the source file name. */
  label: string;
  title?: string;
  /** The fence language as written (lower case), `text` when the fence names none. */
  lang: string;
  /** Parsed `source="<id>:<path>#Lx-Ly"`. */
  source: { id: string; path: string; lines?: [number, number] };
  /** The code with LF line ends: what copy puts on the clipboard. */
  code: string;
  /** One token list per line; joining every `v` of a line gives that line of `code`. */
  lines: CodeToken[][];
};

export const MAX_STEP_LINES = 25; // Miller's law, AD-4
const META_KEYS = ['source', 'step', 'title'] as const;
const PLAIN_LANGS = new Set(['text', 'txt', 'plain', 'plaintext']);
const UNIT = /\s+|[\p{L}\p{N}_$]+|[^\s\p{L}\p{N}_$]+/gu; // a run of space, a word, or a run of punctuation

type Fence = { node: Code; parent: Parent; index: number; n: number };
type Meta = Partial<Record<(typeof META_KEYS)[number], string | true>>;

let highlighter: Promise<Highlighter> | undefined;
const getHighlighter = () => (highlighter ??= createHighlighter({ themes: [grayscaleTheme], langs: [] }));

export default function remarkCodeMorph() {
  return async (tree: Root, file: VFile): Promise<void> => {
    const where = (f: Fence) => `${file.path ?? '<mdx>'}: code fence ${f.n} (body line ${f.node.position?.start.line ?? '?'})`;
    const fail = (f: Fence, detail: string): never => {
      throw new Error(`${where(f)}: ${detail}`);
    };

    const fences: Fence[] = [];
    visit(tree, (node, index, parent) => {
      if (node.type === 'code' && parent && index !== undefined) fences.push({ node, parent, index, n: fences.length + 1 });
      if ((node.type === 'mdxJsxFlowElement' || node.type === 'mdxJsxTextElement') && node.name === 'pre') {
        throw new Error(`${file.path ?? '<mdx>'}: body line ${node.position?.start.line ?? '?'}: a raw <pre> escapes code-morph (INV-16); write a fenced code block instead`);
      }
    });
    if (fences.length === 0) return;

    // Groups: a fence with `step` joins the previous group when that group is steps and the fences are adjacent.
    const metas = new Map(fences.map((f) => [f, parseMeta(fenceInfo(f.node).meta, (d) => fail(f, d))]));
    const groups: Fence[][] = [];
    for (const f of fences) {
      const last = groups.at(-1)?.at(-1);
      const joins = last && metas.get(f)!.step && metas.get(last)!.step && last.parent === f.parent && last.index + 1 === f.index;
      if (joins) groups.at(-1)!.push(f);
      else groups.push([f]);
    }

    // Meta syntax was checked for every fence above (grouping needs it); the other checks run in document order.
    const hl = await getHighlighter();
    const nodes: { group: Fence[]; steps: CodeMorphStep[] }[] = [];
    for (const group of groups) {
      const steps: CodeMorphStep[] = [];
      for (const [i, f] of group.entries()) steps.push(await toStep(f, metas.get(f)!, i + 1, hl, (d) => fail(f, d)));
      nodes.push({ group, steps });
    }

    // Replace from the back so earlier indices in the same parent stay valid.
    for (const { group, steps } of nodes.reverse()) {
      group[0].parent.children.splice(group[0].index, group.length, codeMorphNode(steps));
    }
  };
}

async function toStep(f: Fence, meta: Meta, position: number, hl: Highlighter, fail: (d: string) => never): Promise<CodeMorphStep> {
  const info = fenceInfo(f.node);
  if (typeof meta.step === 'string' && meta.step !== String(position)) {
    fail(`step="${meta.step}" but it is at position ${position} of its step group; consecutive \`step\` fences number 1, 2, 3 (any block between them starts a new group)`);
  }
  if (typeof meta.source !== 'string' || meta.source === '') {
    fail('no `source` meta; add source="<source id>:<path>#Lx-Ly" naming where this code lives');
  }
  const source = parseSource(meta.source as string, fail);
  const title = typeof meta.title === 'string' && meta.title !== '' ? meta.title : undefined;

  const code = f.node.value.replace(/\r\n?/g, '\n');
  if (code.trim() === '') fail('the fence is empty; remove it or put the code in it');
  const lineCount = code.split('\n').length;
  if (lineCount > MAX_STEP_LINES) fail(`${lineCount} lines; a code-morph step holds at most ${MAX_STEP_LINES} (split it into \`step\` fences)`);

  const lang = (info.lang ?? 'text').toLowerCase();
  const plain = PLAIN_LANGS.has(lang);
  if (!plain && !Object.hasOwn(bundledLanguages, lang) && !Object.hasOwn(bundledLanguagesAlias, lang)) {
    fail(`unknown language "${info.lang}"; use a shiki language id, or \`text\``);
  }
  // Shiki merges neighbours of one colour (` answer: number = 42;` comes back as one plain token). The morph moves
  // words, brackets and operators as units (docs/components/code-morph.md), so tokens are split down to those.
  let lines: CodeToken[][] = [];
  try {
    if (!plain) await hl.loadLanguage(lang as BundledLanguage);
    lines = hl
      .codeToTokensBase(code, { lang: plain ? 'text' : (lang as BundledLanguage), theme: grayscaleTheme })
      .map((line) => line.flatMap((t) => (t.content.match(UNIT) ?? []).map((v) => ({ v, r: roleOf(t.color, t.fontStyle) }))));
  } catch (e) {
    fail(`could not tokenise: ${e instanceof Error ? e.message : String(e)}`);
  }

  const grouped = meta.step !== undefined;
  const label = title ?? (grouped ? `Step ${position}` : source.path.split('/').at(-1)!);
  return { label, ...(title ? { title } : {}), lang, source, code, lines };
}

/** A fence with meta but no language (```` ``` source="..." ```` or ```` ``` step ... ````) parses its first meta
 *  word as the language; such a word is meta, and the fence is plain text. */
function fenceInfo(node: Code): { lang?: string; meta?: string } {
  const lang = node.lang ?? '';
  if (lang.includes('=') || (META_KEYS as readonly string[]).includes(lang)) return { meta: [lang, node.meta].filter(Boolean).join(' ') };
  return { lang: node.lang ?? undefined, meta: node.meta ?? undefined };
}

/** `key="value"`, `key='value'`, `key=value` or a bare `key`, separated by spaces. Unknown or repeated keys fail. */
function parseMeta(raw: string | null | undefined, fail: (d: string) => never): Meta {
  const meta: Meta = {};
  const re = /\s*([A-Za-z][\w-]*)(?:=(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?\s*/y;
  const text = raw ?? '';
  let at = 0;
  while (at < text.length) {
    re.lastIndex = at;
    const m = re.exec(text);
    if (!m || m[0] === '') fail(`cannot read the meta string at "${text.slice(at)}"; write key="value" pairs`);
    const key = m![1];
    if (!(META_KEYS as readonly string[]).includes(key)) fail(`unknown meta key "${key}"; allowed: ${META_KEYS.join(', ')}`);
    if (key in meta) fail(`meta key "${key}" given twice`);
    meta[key as keyof Meta] = m![2] ?? m![3] ?? m![4] ?? true;
    at = re.lastIndex;
  }
  return meta;
}

function parseSource(raw: string, fail: (d: string) => never): CodeMorphStep['source'] {
  const m = /^([A-Za-z0-9][\w.-]*):([^#]+?)(?:#L(\d+)(?:-L(\d+))?)?$/.exec(raw);
  if (!m) fail(`source="${raw}" is not "<source id>:<path>#Lx-Ly"`);
  const [, id, path, from, to] = m!;
  if (from === undefined) return { id, path };
  const lines: [number, number] = [Number(from), Number(to ?? from)];
  if (lines[0] < 1 || lines[1] < lines[0]) fail(`source="${raw}" has an empty line range`);
  return { id, path, lines };
}

/** `<CodeMorph steps={[...]} />` with the steps as a real JS expression (estree), not a JSON string. */
function codeMorphNode(steps: CodeMorphStep[]): MdxJsxFlowElement {
  const program: Program = { type: 'Program', sourceType: 'module', body: [{ type: 'ExpressionStatement', expression: toEstree(steps) }] };
  return {
    type: 'mdxJsxFlowElement',
    name: 'CodeMorph',
    attributes: [{ type: 'mdxJsxAttribute', name: 'steps', value: { type: 'mdxJsxAttributeValueExpression', value: JSON.stringify(steps), data: { estree: program } } }],
    children: [],
  };
}

function toEstree(value: unknown): Expression {
  if (Array.isArray(value)) return { type: 'ArrayExpression', elements: value.map(toEstree) };
  if (value !== null && typeof value === 'object') {
    return {
      type: 'ObjectExpression',
      properties: Object.entries(value)
        .filter(([, v]) => v !== undefined)
        .map(([k, v]) => ({ type: 'Property', kind: 'init', key: { type: 'Literal', value: k }, value: toEstree(v), computed: false, method: false, shorthand: false })),
    };
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean' || value === null) return { type: 'Literal', value };
  throw new Error(`cannot write ${typeof value} into a CodeMorph node`);
}
