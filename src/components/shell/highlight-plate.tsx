import type { Ref } from 'react';

/** Which element the plate sits on: the input that moved last wins, the other one is the fallback. */
export function plateTarget<T>(hover: T | null, focus: T | null, last: 'hover' | 'focus' | null): T | null {
  return last === 'focus' ? (focus ?? hover) : (hover ?? focus);
}

/**
 * The one plate. Created once by the list and only ever moved (transform) and resized (height, for the phone rows
 * that grow); never re-created. Slide time and curve come from --dur-plate and --ease, so reduced motion (which zeroes
 * --dur-plate) makes it jump. It sits behind the rows: the list wrapper is `isolate`, the plate is `-z-10`.
 */
export function HighlightPlate({ ref }: { ref: Ref<HTMLDivElement> }) {
  return (
    <div
      ref={ref}
      data-plate
      aria-hidden="true"
      className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-11 rounded-row border border-b-2 border-hairline bg-tile opacity-0 transition-[transform,height,opacity] duration-(--dur-plate) ease-(--ease) data-shown:opacity-100"
    />
  );
}

/** Slide the plate onto `row`. From hidden it appears in place (opacity only), so it never flies in from a stale row. */
export function movePlate(plate: HTMLElement, row: HTMLElement) {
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
