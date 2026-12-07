import { describe, expect, it } from 'vitest';

// #56 AC-1/AC-2: the pure token diff behind the code morph. Indices are flattened token positions in document order.
// Whitespace-only tokens are invisible: they never match, never appear in any list and never mark a line changed.
// Imported lazily so a missing module fails these tests (RED), not the suite.
const load = () => import('../../src/components/code-morph/morph');

const step = (...lines: string[]) => lines.map((l) => l.split(/(\s+|[().,])/).filter(Boolean));

describe('diffSteps', () => {
  it('identical steps: every visible token shared in place, nothing leaving or entering, no changed lines', async () => {
    const { diffSteps } = await load();
    const a = step('bars = (', '  load()', ')');
    const d = diffSteps(a, a);
    expect(d.shared).toEqual(a.flat().flatMap((t, i) => (t.trim() ? [[i, i]] : [])));
    expect(d.leaving).toEqual([]);
    expect(d.entering).toEqual([]);
    expect(d.changedLines).toEqual([]);
  });

  it('one inserted line: its tokens enter, its line is the only changed line, the rest are shared', async () => {
    const { diffSteps } = await load();
    const a = step('x = (', 'load', ')');
    const b = step('x = (', 'load', 'select', ')');
    const d = diffSteps(a, b);
    const selectAt = b.slice(0, 2).flat().length;
    expect(d.entering).toEqual([selectAt]);
    expect(d.changedLines).toEqual([2]);
    expect(d.leaving).toEqual([]);
    expect(d.shared.length).toBe(a.flat().filter((t) => t.trim()).length);
  });

  it('a line inserted above an indented block: the indented lines below are shared and not changed', async () => {
    const { diffSteps } = await load();
    const a = step('q = (', '    .load()', '    .start()', ')');
    const b = step('q = (', '    .read()', '    .load()', '    .start()', ')');
    const d = diffSteps(a, b);
    expect(d.changedLines).toEqual([1]);
    expect(d.leaving).toEqual([]);
    // every non-whitespace token of a is shared
    const solid = a.flat().flatMap((t, i) => (t.trim() ? [i] : []));
    expect(solid.every((i) => d.shared.some(([ai]) => ai === i))).toBe(true);
  });

  it('whitespace tokens never match on their own and never mark a line changed', async () => {
    const { diffSteps } = await load();
    const a = [['a', ' ', 'b']];
    const b = [['a', '  ', 'b'], ['    ']];
    const d = diffSteps(a, b);
    expect(d.shared).toEqual([
      [0, 0],
      [2, 2],
    ]);
    expect([d.leaving, d.entering, d.changedLines]).toEqual([[], [], []]);
  });

  it('a renamed identifier: the old token leaves, the new one enters, on the same changed line', async () => {
    const { diffSteps } = await load();
    const a = step('const total = 1', 'return total');
    const b = step('const total = 1', 'return sum');
    const d = diffSteps(a, b);
    const at = a.flat().lastIndexOf('total');
    const bt = b.flat().indexOf('sum');
    expect(d.leaving).toEqual([at]);
    expect(d.entering).toEqual([bt]);
    expect(d.changedLines).toEqual([1]);
  });

  it('a repeated word matches in order, first to first', async () => {
    const { diffSteps } = await load();
    const d = diffSteps([['x']], [['x'], ['x']]);
    expect(d.shared).toEqual([[0, 0]]);
    expect(d.entering).toEqual([1]);
    expect(d.changedLines).toEqual([1]);
  });

  it('an empty next step: every token leaves', async () => {
    const { diffSteps } = await load();
    const a = step('a b', 'c');
    const d = diffSteps(a, []);
    expect(d.leaving).toEqual([0, 2, 3]); // a, b, c; the space between a and b is whitespace
    expect(d.shared).toEqual([]);
    expect(d.entering).toEqual([]);
    expect(d.changedLines).toEqual([]);
  });
});
