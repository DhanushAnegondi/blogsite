'use client';
// The code-morph island: step tabs (APG tabs, automatic activation, roving tabindex), copy, and the sideways-wheel
// guard. It reads panels from the server HTML (D5). Every step change goes through select(), which hands it to the morph.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PILL, PILL_FACE, ROW, TABLIST, type IslandProps } from './code-morph-island';
import { CopyButton } from './copy-button';

// #56: the morph runner (Motion + the diff) loads on the first hover or focus of the tabs; until it is in, a step
// change swaps at once.
let runner: typeof import('./morph-runner') | null = null;
let loading: Promise<void> | null = null;
const loadRunner = () => {
  loading ??= import('./morph-runner')
    .then(async (m) => {
      await m.ready();
      runner = m;
    })
    .catch(() => {
      loading = null; // offline or a failed chunk: the next hover tries again
    });
};

export default function Tabs({ id, labels }: IslandProps) {
  const ref = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
  const stopMorph = useRef(() => {});
  const block = () => ref.current!.closest<HTMLElement>('[data-code-morph]')!;

  useEffect(() => {
    const box = block().querySelector<HTMLElement>('[data-code-box]')!;
    // AC-90: Lenis listens on window and turns any wheel with a vertical part into page scroll. A sideways wheel over
    // a block that overflows stops here, so the browser scrolls the block natively; a vertical wheel passes through.
    const onWheel = (e: WheelEvent) => {
      if ((e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) && box.scrollWidth > box.clientWidth) e.stopPropagation();
    };
    box.addEventListener('wheel', onWheel, { passive: true });
    return () => box.removeEventListener('wheel', onWheel);
  }, []);

  // Issue 227: the right-edge fade (TABLIST data-more) shows only while the row can still scroll right. Set on the node, not in
  // state, as results.tsx does; a resize or a tab changing width (font swap) re-measures.
  useEffect(() => {
    const el = list.current;
    if (!el) return;
    const sync = () => {
      el.dataset.more = String(el.scrollLeft + el.clientWidth < el.scrollWidth - 1);
    };
    const ro = new ResizeObserver(sync);
    for (const node of [el, ...el.children]) ro.observe(node);
    el.addEventListener('scroll', sync, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener('scroll', sync);
    };
  }, []);

  function select(next: number) {
    if (next === selected) return;
    const root = block();
    const swap = () =>
      root.querySelectorAll<HTMLElement>('[data-step]').forEach((panel, i) => {
        panel.classList.toggle('invisible', i !== next);
        panel.setAttribute('aria-hidden', String(i !== next));
      });
    stopMorph.current(); // a change mid-morph ends the running one at rest, then morphs from there
    if (runner) stopMorph.current = runner.runMorph(root, selected, next, swap);
    else swap();
    setSelected(next);
  }

  function onKeyDown(e: KeyboardEvent) {
    const last = labels.length - 1;
    const next = { ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(next);
    const tab = ref.current!.querySelectorAll<HTMLElement>('[role=tab]')[next];
    tab.focus();
    tab.scrollIntoView({ block: 'nearest', inline: 'nearest' }); // issue 275: focus() leaves a part-visible tab under the fade; this honours scroll-pr
  }

  return (
    <div ref={ref} className={ROW}>
      {labels.length > 1 && (
        <div ref={list} role="tablist" aria-label="Code steps" className={TABLIST} onKeyDown={onKeyDown} onPointerOver={loadRunner} onFocus={loadRunner}>
          {labels.map((label, i) => (
            <button
              key={i}
              type="button"
              role="tab"
              id={`${id}-tab-${i}`}
              aria-controls={`${id}-panel-${i}`}
              aria-selected={i === selected}
              data-selected={i === selected || undefined}
              tabIndex={i === selected ? 0 : -1}
              className={PILL}
              onClick={() => select(i)}
            >
              <span className={PILL_FACE}>{label}</span>
            </button>
          ))}
        </div>
      )}
      <CopyButton selected={selected} />
    </div>
  );
}
