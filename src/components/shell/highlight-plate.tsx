import type { Ref } from 'react';

/** Which element the plate sits on: the input that moved last wins, the other one is the fallback. */
export function plateTarget<T>(hover: T | null, focus: T | null, last: 'hover' | 'focus' | null): T | null {
  return last === 'focus' ? (focus ?? hover) : (hover ?? focus);
}

/**
 * The one plate (issue 177: the sourcetms dot grid with an inset hairline, 6px radius, bleeding 10.5px past the column like
 * the rows). Created once by the list and only ever moved (transform) and resized (height, for the phone rows
 * that grow); never re-created. Slide time and curve come from --dur-plate and --ease, so reduced motion (which zeroes
 * --dur-plate) makes it jump. It sits behind the rows: the list wrapper is `isolate`, the plate is `-z-10`.
 * `selected` is the palette's variant: a fill and a 3:1 outline, because there the plate marks the row Enter will open.
 */
export function HighlightPlate({ ref, selected = false }: { ref: Ref<HTMLDivElement>; selected?: boolean }) {
  return (
    <div
      ref={ref}
      data-plate
      aria-hidden="true"
      className={`pointer-events-none absolute -inset-x-[10.5px] top-0 -z-10 h-11 rounded-row ${selected ? 'selected-plate' : 'dot-plate'} opacity-0 transition-[transform,height,opacity] duration-(--dur-plate) ease-(--ease) data-shown:opacity-100`}
    />
  );
}

/**
 * Slide the plate onto `row`. From hidden it appears in place (opacity only), so it never flies in from a stale row.
 * A row that is not laid out (a closed dialog: display none, offsetHeight 0) hides the plate instead, so no 0px box is
 * written for the next reveal to grow from (issue 207).
 */
export function movePlate(plate: HTMLElement, row: HTMLElement) {
  if (!row.offsetHeight) return hidePlate(plate);
  const reveal = !plate.hasAttribute('data-shown');
  if (reveal) plate.style.transitionProperty = 'opacity';
  plate.style.transform = `translateY(${row.offsetTop}px)`;
  plate.style.height = `${row.offsetHeight}px`;
  if (reveal) {
    void plate.offsetHeight; // commit the position before the fade starts
    plate.style.transitionProperty = '';
    plate.setAttribute('data-shown', '');
  }
}

export function hidePlate(plate: HTMLElement) {
  plate.removeAttribute('data-shown');
}
