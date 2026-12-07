'use client';
// The code-morph island: step tabs (APG tabs, automatic activation, roving tabindex), copy, and the sideways-wheel
// guard. It reads panels from the server HTML (D5). Every step change goes through select(); #56 adds the morph there.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { PILL, PILL_FACE, ROW, TABLIST, type IslandProps } from './code-morph-island';
import { CopyButton } from './copy-button';

export default function Tabs({ id, labels }: IslandProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [selected, setSelected] = useState(0);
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

  function select(next: number) {
    block()
      .querySelectorAll<HTMLElement>('[data-step]')
      .forEach((panel, i) => {
        panel.classList.toggle('invisible', i !== next);
        panel.setAttribute('aria-hidden', String(i !== next));
      });
    setSelected(next);
  }

  function onKeyDown(e: KeyboardEvent) {
    const last = labels.length - 1;
    const next = { ArrowRight: selected === last ? 0 : selected + 1, ArrowLeft: selected === 0 ? last : selected - 1, Home: 0, End: last }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    select(next);
    ref.current!.querySelectorAll<HTMLElement>('[role=tab]')[next].focus();
  }

  return (
    <div ref={ref} className={ROW}>
      {labels.length > 1 && (
        <div role="tablist" aria-label="Code steps" className={TABLIST} onKeyDown={onKeyDown}>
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
