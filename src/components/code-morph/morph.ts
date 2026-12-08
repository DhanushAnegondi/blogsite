// #56: the diff behind the code morph. Pure, text only; indices are token positions in document order (flattened).
// Lines are matched first (LCS on their visible tokens), then tokens inside each run of unmatched lines, so an inserted
// line never borrows a `.` or `(` from the line below it. Whitespace-only tokens are invisible: they never match and
// are left out of every list, so re-indented or blank lines are never "changed".
export type StepDiff = { shared: [number, number][]; leaving: number[]; entering: number[]; changedLines: number[] };

type Token = { i: number; line: number; text: string };

/** Longest common subsequence as index pairs; equal items match first to first. */
function lcs(a: string[], b: string[]): [number, number][] {
  const w = b.length + 1;
  const L = new Uint32Array((a.length + 1) * w);
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      L[i * w + j] = a[i] === b[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
  const pairs: [number, number][] = [];
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) pairs.push([i++, j++]);
    else if (L[(i + 1) * w + j] >= L[i * w + j + 1]) i++;
    else j++;
  }
  return pairs;
}

const visibleTokens = (step: string[][]): Token[][] => {
  let i = 0;
  return step.map((line, l) => line.map((text) => ({ i: i++, line: l, text })).filter((t) => t.text.trim()));
};
const lineKey = (line: Token[]) => line.map((t) => t.text).join('\0');

export function diffSteps(a: string[][], b: string[][]): StepDiff {
  const A = visibleTokens(a);
  const B = visibleTokens(b);
  const shared: [number, number][] = [];
  let pa = 0;
  let pb = 0;
  for (const [la, lb] of [...lcs(A.map(lineKey), B.map(lineKey)), [A.length, B.length]]) {
    const ga = A.slice(pa, la).flat();
    const gb = B.slice(pb, lb).flat();
    for (const [x, y] of lcs(ga.map((t) => t.text), gb.map((t) => t.text))) shared.push([ga[x].i, gb[y].i]);
    if (la < A.length) A[la].forEach((t, k) => shared.push([t.i, B[lb][k].i]));
    pa = la + 1;
    pb = lb + 1;
  }
  const inA = new Set(shared.map(([x]) => x));
  const inB = new Set(shared.map(([, y]) => y));
  const entering = B.flat().filter((t) => !inB.has(t.i));
  return {
    shared,
    leaving: A.flat().filter((t) => !inA.has(t.i)).map((t) => t.i),
    entering: entering.map((t) => t.i),
    changedLines: [...new Set(entering.map((t) => t.line))],
  };
}
