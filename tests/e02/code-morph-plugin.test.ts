import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { compileMdx } from '../../src/content/mdx/compile';
import type { CodeMorphStep } from '../../src/content/mdx/remark-code-morph';
import { grayscaleTheme, roleOf, TOKEN_ROLES } from '../../src/content/mdx/shiki-theme';

const FILE = 'content/writing/fixture.mdx';
const fence = (lang: string, meta: string, code: string, ticks = '```') => `${ticks}${lang}${meta ? ` ${meta}` : ''}\n${code}\n${ticks}`;
const src = (n = 1) => `source="demo:src/file${n}.ts#L1-L9"`;

/** Compiles MDX through the real pipeline and renders it with a probe CodeMorph that records its props. */
async function compile(body: string, file = FILE) {
  const morphs: CodeMorphStep[][] = [];
  const Probe = ({ steps }: { steps: CodeMorphStep[] }) => {
    morphs.push(steps);
    return createElement('div', { 'data-code-morph': steps.length });
  };
  const Content = await compileMdx(body, undefined, file);
  const html = renderToStaticMarkup(createElement(Content, { components: { CodeMorph: Probe } }));
  // The default render (no override) must not leak a <pre> either, whatever CodeMorph the map holds.
  const defaultHtml = renderToStaticMarkup(createElement(Content));
  return { html, defaultHtml, morphs };
}

const text = (line: CodeMorphStep['lines'][number]) => line.map((t) => t.v).join('');
const roundTrip = (step: CodeMorphStep) => step.lines.map(text).join('\n');
const nLines = (n: number) => Array.from({ length: n }, (_, i) => `const v${i} = ${i};`).join('\n');

const THREE_FENCES = [
  '## Setup',
  '',
  'Read `inline` code stays inline.',
  '',
  fence('ts', src(1), 'const answer: number = 42;\n// the answer'),
  '',
  'Between.',
  '',
  fence('python', src(2), 'def f(x):\n    return "x"'),
  '',
  fence('bash', src(3), 'npm run build'),
].join('\n');

describe('code morph plugin', () => {
  it('no pre escapes', async () => {
    const { html, defaultHtml, morphs } = await compile(THREE_FENCES);
    expect(morphs).toHaveLength(3); // compiled node count for the fixture: 3 CodeMorph, 1 step each
    expect(morphs.map((m) => m.length)).toEqual([1, 1, 1]);
    expect(html).not.toMatch(/<pre[\s>]/);
    expect(defaultHtml).not.toMatch(/<pre[\s>]/);
    expect(html.match(/data-code-morph=/g)).toHaveLength(3);
    expect(html).toContain('<code>inline</code>'); // inline code is not a fence
    expect(morphs.map((m) => m[0].lang)).toEqual(['ts', 'python', 'bash']);
    expect(morphs[0][0].code).toBe('const answer: number = 42;\n// the answer');
  });

  it('groups steps', async () => {
    const body = [
      fence('ts', `${src(1)} step="1" title="Read the file"`, 'const a = read();'),
      fence('ts', `${src(2)} step="2"`, 'const a = read();\nconst b = parse(a);'),
      fence('ts', `${src(3)} step`, 'const b = parse(read());'),
    ].join('\n\n');
    const { morphs, html } = await compile(body);
    expect(morphs).toHaveLength(1);
    const [steps] = morphs;
    expect(steps).toHaveLength(3);
    expect(steps.map((s) => s.label)).toEqual(['Read the file', 'Step 2', 'Step 3']);
    expect(steps.map((s) => s.code)).toEqual(['const a = read();', 'const a = read();\nconst b = parse(a);', 'const b = parse(read());']);
    expect(steps.map((s) => s.source.path)).toEqual(['src/file1.ts', 'src/file2.ts', 'src/file3.ts']);
    expect(html).not.toMatch(/<pre[\s>]/);
  });

  it('a paragraph between step fences starts a new group; fences without step never group', async () => {
    const body = [
      fence('ts', `${src()} step`, 'a();'),
      fence('ts', `${src()} step`, 'b();'),
      'A paragraph.',
      fence('ts', `${src()} step`, 'c();'),
      fence('ts', src(), 'd();'),
      fence('ts', src(), 'e();'),
    ].join('\n\n');
    const { morphs } = await compile(body);
    expect(morphs.map((m) => m.map((s) => s.code))).toEqual([['a();', 'b();'], ['c();'], ['d();'], ['e();']]);
  });

  it('a numbered step out of order fails the build', async () => {
    const body = [fence('ts', `${src()} step="1"`, 'a();'), 'Gap.', fence('ts', `${src()} step="2"`, 'b();')].join('\n\n');
    await expect(compileMdx(body, undefined, FILE)).rejects.toThrow(/content\/writing\/fixture\.mdx.*fence 2.*step="2".*position 1/s);
  });

  it('rejects long step and missing source', async () => {
    // 25 lines is the cap (Miller): it compiles.
    await expect(compile(fence('ts', src(), nLines(25)))).resolves.toBeTruthy();
    // 26 lines fails, naming the file, the fence and the cap.
    const long = ['Intro.', fence('ts', src(), 'ok();'), fence('ts', `${src()} step`, nLines(26))].join('\n\n');
    await expect(compileMdx(long, undefined, FILE)).rejects.toThrow(/content\/writing\/fixture\.mdx: code fence 2 \(body line \d+\).*26 lines.*25/s);
    // No source meta fails, naming the file and the fence.
    const noSource = [fence('ts', src(), 'ok();'), fence('python', '', 'print(1)')].join('\n\n');
    await expect(compileMdx(noSource, undefined, FILE)).rejects.toThrow(/content\/writing\/fixture\.mdx: code fence 2 \(body line \d+\).*source/s);
    // A blank or malformed source fails the same way.
    await expect(compileMdx(fence('ts', 'source=""', 'x();'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*source/s);
    await expect(compileMdx(fence('ts', 'source="no-colon-here"', 'x();'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*source/s);
    await expect(compileMdx(fence('ts', 'source="demo:a.ts#L9-L3"', 'x();'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*source/s);
  });

  it('tokens are grayscale', async () => {
    // The theme itself: every colour it can hand out is a gray (R = G = B).
    const colours = [
      ...Object.values(grayscaleTheme.colors ?? {}),
      ...(grayscaleTheme.tokenColors ?? []).map((t) => t.settings.foreground).filter(Boolean),
    ] as string[];
    expect(colours.length).toBeGreaterThan(0);
    for (const c of colours) {
      const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
      expect(m, c).not.toBeNull();
      expect(m![1], c).toBe(m![2]);
      expect(m![2], c).toBe(m![3]);
    }
    // The roles the component receives: gray steps 11/12 and weights 400/500 only (DESIGN.md code-morph).
    for (const role of Object.values(TOKEN_ROLES)) {
      expect([11, 12]).toContain(role.gray);
      expect([400, 500]).toContain(role.weight);
    }
    // Real code: every token carries a known role, and the roles do the job (keyword strong, string/comment muted).
    const { morphs } = await compile(THREE_FENCES);
    const tokens = morphs.flat().flatMap((s) => s.lines.flat());
    for (const t of tokens) expect(Object.keys(TOKEN_ROLES), JSON.stringify(t)).toContain(t.r);
    const ts = morphs[0][0].lines;
    expect(ts[0].find((t) => t.v === 'const')?.r).toBe('strong');
    expect(ts[0].find((t) => t.v.trim() === 'answer')?.r).toBe('plain');
    expect(ts[1].find((t) => t.v === 'answer')?.r).toBe('muted'); // in the comment
    expect(morphs[1][0].lines[1].find((t) => t.v.includes('x'))?.r).toBe('muted'); // "x" string
    expect(new Set(tokens.map((t) => t.r))).toEqual(new Set(['plain', 'strong', 'muted']));
    // A colour or weight the theme does not define fails the build instead of passing as a role (the INV-2 leak guard).
    expect(() => roleOf('#ff0000', 0)).toThrow(/grayscale theme/);
    expect(() => roleOf('#646464', 2)).toThrow(/grayscale theme/); // muted never bold
    expect(roleOf(undefined, -1)).toBe('plain'); // shiki's default foreground, FontStyle.NotSet
    // Tokens only: no colour value or highlighter output reaches the component.
    expect(JSON.stringify(morphs)).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|style/i);
  });

  it('every step round-trips: its tokens join back to its code', async () => {
    const { morphs } = await compile(THREE_FENCES);
    expect(morphs.flat()).toHaveLength(3);
    for (const step of morphs.flat()) expect(roundTrip(step)).toBe(step.code);
  });
});

describe('code morph plugin boundaries', () => {
  it('an empty fence fails the build', async () => {
    await expect(compileMdx(fence('ts', src(), ''), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*empty/s);
    await expect(compileMdx('```ts ' + src() + '\n```', undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*empty/s);
  });

  it('a fence with no language compiles as plain text', async () => {
    const { morphs } = await compile(fence('', src(), 'just some words\nconst x = 1'));
    const [step] = morphs[0];
    expect(step.lang).toBe('text');
    expect(step.lines.flat().every((t) => t.r === 'plain')).toBe(true);
    expect(roundTrip(step)).toBe('just some words\nconst x = 1');
    // A step group without a language: the bare `step` word is meta, not a language.
    const { morphs: steps } = await compile([fence('', `step ${src(1)}`, 'one'), fence('', `step ${src(2)}`, 'two')].join('\n\n'));
    expect(steps).toHaveLength(1);
    expect(steps[0].map((s) => [s.lang, s.label, s.code])).toEqual([['text', 'Step 1', 'one'], ['text', 'Step 2', 'two']]);
  });

  it('an unknown language fails the build and names it', async () => {
    await expect(compileMdx(fence('pyhton', src(), 'print(1)'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*"pyhton"/s);
    // Names inherited from Object.prototype are not languages either.
    await expect(compileMdx(fence('constructor', src(), 'x'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*unknown language "constructor"/s);
    await expect(compileMdx(fence('__proto__', src(), 'x'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*unknown language/s);
  });

  it('a language alias resolves (js, sh, py)', async () => {
    const body = [fence('js', src(), 'let a = 1'), fence('sh', src(), 'echo hi'), fence('py', src(), 'x = 1')].join('\n\n');
    const { morphs } = await compile(body);
    expect(morphs.map((m) => m[0].lang)).toEqual(['js', 'sh', 'py']);
    expect(morphs[0][0].lines[0][0]).toEqual({ v: 'let', r: 'strong' });
  });

  it('meta strings: title with spaces, single quotes, line range, unknown and duplicate keys', async () => {
    const { morphs } = await compile(fence('ts', `source='demo:src/a b/c.ts#L3-L12' title="Load the CSV, then parse"`, 'x();'));
    const [step] = morphs[0];
    expect(step.title).toBe('Load the CSV, then parse');
    expect(step.label).toBe('Load the CSV, then parse');
    expect(step.source).toEqual({ id: 'demo', path: 'src/a b/c.ts', lines: [3, 12] });
    const { morphs: plain } = await compile(fence('ts', 'source=demo:src/a.ts', 'x();'));
    expect(plain[0][0].source).toEqual({ id: 'demo', path: 'src/a.ts' });
    expect(plain[0][0].label).toBe('a.ts'); // a lone fence without title is labelled by its source file name
    await expect(compileMdx(fence('ts', `${src()} sorce="x"`, 'x();'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*sorce/s);
    await expect(compileMdx(fence('ts', `${src()} ${src(2)}`, 'x();'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1.*twice/s);
    await expect(compileMdx(fence('ts', `${src()} title="unclosed`, 'x();'), undefined, FILE)).rejects.toThrow(/fixture\.mdx: code fence 1/s);
  });

  it('CRLF input compiles to LF code with the right line count', async () => {
    const body = THREE_FENCES.replace(/\n/g, '\r\n');
    const { morphs } = await compile(body);
    expect(morphs).toHaveLength(3);
    expect(morphs[0][0].code).toBe('const answer: number = 42;\n// the answer');
    expect(morphs[0][0].lines).toHaveLength(2);
    expect(JSON.stringify(morphs)).not.toContain('\\r');
  });

  it('a CRLF 26-line step still fails (CR does not hide a line)', async () => {
    await expect(compileMdx(fence('ts', src(), nLines(26)).replace(/\n/g, '\r\n'), undefined, FILE)).rejects.toThrow(/26 lines/);
  });

  it('a very long line tokenises whole', async () => {
    const line = `const s = "${'x'.repeat(4000)}"; ${'call(); '.repeat(200)}`.trimEnd();
    const { morphs } = await compile(fence('ts', src(), line));
    const [step] = morphs[0];
    expect(step.lines).toHaveLength(1);
    expect(roundTrip(step)).toBe(line);
    expect(step.lines[0][0]).toEqual({ v: 'const', r: 'strong' });
  });

  it('nested fences: inside a component, a list and a quote, and a 4-backtick fence holding a 3-backtick one', async () => {
    const inner = '```ts\nconst a = 1;\n```';
    const body = [
      '<Inspect title="More">',
      '',
      fence('ts', src(1), 'inside();'),
      '',
      '</Inspect>',
      '',
      '- item',
      '',
      '  ' + fence('ts', src(2), 'listed();').replace(/\n/g, '\n  '),
      '',
      '> ' + fence('ts', src(3), 'quoted();').replace(/\n/g, '\n> '),
      '',
      fence('md', src(4), inner, '````'),
    ].join('\n');
    const { morphs, html, defaultHtml } = await compile(body);
    expect(morphs.map((m) => m[0].code)).toEqual(['inside();', 'listed();', 'quoted();', inner]);
    expect(html).not.toMatch(/<pre[\s>]/);
    expect(defaultHtml).not.toMatch(/<pre[\s>]/);
  });

  it('a raw <pre> in MDX fails the build (INV-16)', async () => {
    await expect(compileMdx('<pre>hand made</pre>', undefined, FILE)).rejects.toThrow(/fixture\.mdx.*<pre>/s);
  });

  it('heading ids still match the loader when fences sit between headings', async () => {
    const { html } = await compile(['## One', fence('ts', src(), '## not a heading'), '## Two'].join('\n\n'));
    expect([...html.matchAll(/<h2 id="([^"]*)"/g)].map((m) => m[1])).toEqual(['one', 'two']);
  });
});
