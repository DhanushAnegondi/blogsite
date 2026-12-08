// #56: the code morph, loaded on demand by tabs.tsx so Motion and the diff stay out of the article's first load.
// Three beats on the site curve (EXPERIENCE#17): tokens only in the old step blur out in place (0-110ms), tokens in
// both FLIP to their new place (0-400ms), changed lines blur in from 270ms, staggered so the last ends by 440ms.
// Tokens stay in normal flow; moved ones are inline-block only while they move (a transform skips inline boxes).
// Motion's WAAPI-only `animate` (motion/mini): it commits end styles in the finish event itself, so the cleanup below
// runs after them. The full `animate` (load-animate.ts) writes them a frame later, over the cleanup (left opacity 0 on
// tokens that a later step shows).
import type { AnimationPlaybackControlsWithThen } from 'motion';
import { animate } from 'motion/mini';
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from '../../motion/reduced';
import { EASE } from '../../motion/tokens';
import { diffSteps } from './morph';

/** Resolves once the fonts are in, so runMorph measures true token boxes in the click's own task. */
export const ready = () => document.fonts.ready;

// Absolute with no offsets sits at the line's start (its static position); -ml moves it into the block's left padding.
const BAR = 'pointer-events-none absolute -ml-2.5 h-[1lh] w-0.5 bg-gray-12/25';

const tokensOf = (panel: Element) =>
  [...panel.querySelectorAll('[data-line]')].map((line) => [...line.querySelectorAll<HTMLElement>('[data-token]')]);
const text = (lines: HTMLElement[][]) => lines.map((line) => line.map((t) => t.textContent ?? ''));

/**
 * Shows step `next` of the block at `root` (via `swap`, which toggles the panels), morphing from step `prev`, and
 * marks the changed lines with gutter bars. Returns a function that ends the morph at once, at rest.
 */
export function runMorph(root: HTMLElement, prev: number, next: number, swap: () => void): () => void {
  const panels = root.querySelectorAll<HTMLElement>('[data-step]');
  const a = tokensOf(panels[prev]);
  const b = tokensOf(panels[next]);
  const d = diffSteps(text(a), text(b));
  const [fa, fb] = [a.flat(), b.flat()];
  const still = prefersReducedMotion();
  const before = still ? [] : d.shared.map(([i]) => fa[i].getBoundingClientRect());

  root.querySelectorAll('[data-gutter-bar]').forEach((bar) => bar.remove());
  root.querySelector('[data-code-box]')!.scrollLeft = 0;
  swap();
  const lines = panels[next].querySelectorAll('[data-line]');
  const bars = d.changedLines.map((l) => {
    const bar = document.createElement('span');
    bar.dataset.gutterBar = '';
    bar.setAttribute('aria-hidden', 'true');
    bar.className = BAR;
    lines[l].prepend(bar);
    return bar;
  });
  if (still) return () => {};

  const runs: AnimationPlaybackControlsWithThen[] = [];
  const moved = d.shared.map(([, j]) => fb[j]);
  // Measured while still inline, like `before`: an inline-block box is taller by the half-leading, so mixing the two
  // read a 3px move on every token of an unchanged line.
  const deltas = moved.map((t, k) => {
    const r = t.getBoundingClientRect();
    return [before[k].left - r.left, before[k].top - r.top];
  });
  moved.forEach((t) => (t.style.display = 'inline-block'));
  moved.forEach((t, k) => {
    const [dx, dy] = deltas[k];
    if (Math.abs(dx) + Math.abs(dy) > 0.5)
      runs.push(animate(t, { transform: [`translate(${dx}px, ${dy}px)`, 'translate(0px, 0px)'] }, { duration: 0.4, ease: EASE }));
  });

  // The old panel is hidden already; its leaving tokens stay visible (visibility inherits) while they fade.
  // The panel clips its overflow once hidden (issue 244), so it shows its overflow until the morph ends.
  const gone = d.leaving.map((i) => fa[i]);
  if (gone.length) panels[prev].style.overflow = 'visible';
  gone.forEach((t) => (t.style.visibility = 'visible'));
  if (gone.length) runs.push(animate(gone, { opacity: [1, 0], filter: ['blur(0px)', 'blur(3px)'] }, { duration: 0.11, ease: EASE }));

  const lineOf = b.flatMap((line, l) => line.map(() => l));
  const groups = d.changedLines.map((l, k) => [bars[k], ...d.entering.filter((j) => lineOf[j] === l).map((j) => fb[j])]);
  const n = groups.length;
  const s = n > 1 ? Math.min(14, 20 / (n - 1)) : 0; // the last line still ends by 270 + 20 + 150 = 440ms
  groups.forEach((els, k) => {
    els.forEach((e) => (e.style.opacity = '0'));
    runs.push(animate(els, { opacity: [0, 1], filter: ['blur(3px)', 'blur(0px)'] }, { duration: 0.15, delay: (270 + k * s) / 1000, ease: EASE }));
  });

  const touched = [...moved, ...gone, ...groups.flat(), panels[prev]];
  const reduce = window.matchMedia(REDUCED_MOTION_QUERY);
  let done = false;
  const end = () => {
    if (done) return;
    done = true;
    runs.forEach((r) => r.stop());
    touched.forEach((e) => e.removeAttribute('style'));
    window.removeEventListener('resize', end);
    reduce.removeEventListener('change', end);
  };
  // A resize moves every line, and reduced motion switched on mid-morph: both finish at once.
  window.addEventListener('resize', end);
  reduce.addEventListener('change', end);
  Promise.all(runs.map((r) => r.finished)).then(end, end);
  return end;
}
