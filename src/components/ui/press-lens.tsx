'use client';

// The press lens (design-spec "Press lens", EXPERIENCE press lens, E01-REQ-18). One delegated pointerdown listener for
// every `[data-press]` row or button: the element scales to 0.97 and a 128px lens pinches the page under the pointer
// (feDisplacementMap as a backdrop-filter, Chromium only; elsewhere the scale still runs). Mount it once; the lens
// node and the filter are created once and updated in place (lessons 2026-11-29). Motion owns the animation (AD-7),
// on EASE with the shared durations. Reduced motion: no lens, no scale. A text selection starting hides the lens in
// the same frame. Motion loads off the first load (issue 160): a press that lands before it arrives runs once it has.
import type { AnimationPlaybackControls } from 'motion';
import { useEffect, useRef } from 'react';
import { EASE } from '../../motion/tokens';
import { prefersReducedMotion } from '../../motion/reduced';
import { loadedAnimate, loadMotion, preloadMotion, type AnimateFn } from '../../motion/load-animate';
import { guardScroll, onScrollStart } from '../../motion/scroll';
import { PRESS, pressAllowed, step, type PressEffect, type PressEvent, type PressPhase } from './press-lens-logic';

const FILTER_ID = 'press-lens-filter';
const TEXT_FIELD = 'input, textarea, select, [contenteditable]:not([contenteditable="false"])';

/** The displacement map from the design spec: red = x offset, green = y offset, pointing out from the centre. */
function drawMap(n: number): string {
  const canvas = document.createElement('canvas');
  canvas.width = n;
  canvas.height = n;
  const g = canvas.getContext('2d');
  if (!g) return '';
  const img = g.createImageData(n, n);
  for (let y = 0; y < n; y += 1) {
    for (let x = 0; x < n; x += 1) {
      const dx = (x + 0.5 - n / 2) / (n / 2);
      const dy = (y + 0.5 - n / 2) / (n / 2);
      const r = Math.hypot(dx, dy);
      const m = r > 0 && r < 1 ? (r * (1 - r ** 4)) / 0.535 : 0;
      const i = (y * n + x) * 4;
      img.data[i] = 128 + 127 * (r ? dx / r : 0) * m;
      img.data[i + 1] = 128 + 127 * (r ? dy / r : 0) * m;
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

const seconds = (ms: number) => ms / 1000;

export function PressLens() {
  const lensRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<SVGFEImageElement>(null);
  const dispRef = useRef<SVGFEDisplacementMapElement>(null);

  useEffect(() => {
    const lens = lensRef.current;
    const map = mapRef.current;
    const disp = dispRef.current;
    if (!lens || !map || !disp) return;
    map.setAttribute('href', drawMap(PRESS.lens));
    preloadMotion();

    let phase: PressPhase = 'idle';
    let target: HTMLElement | null = null;
    let level = 0;
    let lensAnim: AnimationPlaybackControls | null = null;
    let scaleAnim: AnimationPlaybackControls | null = null;
    let live = true;

    // Runs now when Motion is in; otherwise after the import, in press order (a failed import leaves the page static).
    const withMotion = (fn: (animate: AnimateFn) => void) => {
      const ready = loadedAnimate();
      if (ready) return fn(ready);
      loadMotion().then(
        (animate) => live && fn(animate),
        () => {},
      );
    };

    const setLevel = (v: number) => {
      level = v;
      disp.setAttribute('scale', v.toFixed(2));
    };
    const tweenLens = (to: number, ms: number, done?: () => void) => {
      withMotion((animate) => {
        lensAnim?.stop();
        lensAnim = animate(level, to, { duration: seconds(ms), ease: EASE, onUpdate: setLevel, onComplete: done });
      });
    };
    const tweenScale = (el: HTMLElement, to: number, ms: number) => {
      withMotion((animate) => {
        scaleAnim?.stop();
        scaleAnim = animate(el, { scale: to }, { duration: seconds(ms), ease: EASE });
      });
    };

    const run = (event: PressEvent) => {
      const next = step(phase, event);
      phase = next.phase;
      apply(next.effect);
    };
    const apply = (effect: PressEffect) => {
      if (effect === 'grow' && target) {
        // Shown in the same queue as its tweens: a failed import never leaves an idle lens on the page.
        withMotion(() => {
          lens.hidden = false;
        });
        tweenLens(PRESS.displace, PRESS.growMs);
        tweenScale(target, PRESS.scale, PRESS.growMs);
      } else if (effect === 'shrink') {
        tweenLens(0, PRESS.shrinkMs, () => {
          lens.hidden = true;
          run('done');
        });
        if (target) tweenScale(target, 1, PRESS.shrinkMs);
      } else if (effect === 'hide') {
        // Same frame once Motion is in; before that, queued behind the grow it cancels.
        withMotion(() => {
          lensAnim?.stop();
          setLevel(0);
          lens.hidden = true;
        });
        if (target) tweenScale(target, 1, PRESS.shrinkMs);
      }
    };

    let disarmGuard = () => {};
    const onDown = (e: PointerEvent) => {
      const from = e.target instanceof Element ? e.target : null;
      const el = from?.closest<HTMLElement>('[data-press]');
      if (!from || !el || el.matches(':disabled, [aria-disabled="true"]')) return;
      if (!pressAllowed({ reduced: prefersReducedMotion(), button: e.button, onTextField: Boolean(from.closest(TEXT_FIELD)) })) return;
      const prev = target;
      if (prev && prev !== el) {
        withMotion((animate) => animate(prev, { scale: 1 }, { duration: seconds(PRESS.shrinkMs), ease: EASE }));
      }
      target = el;
      lens.style.transform = `translate3d(${e.clientX - PRESS.lens / 2}px, ${e.clientY - PRESS.lens / 2}px, 0)`;
      run('down');
      disarmGuard();
      disarmGuard = guardScroll(onUp); // before the motion runtime loads onScrollStart hears nothing; held while pressed
    };
    const onUp = () => {
      disarmGuard();
      run('up');
    };
    const onSelection = () => {
      const s = document.getSelection();
      if (s && !s.isCollapsed) run('selection');
    };

    document.addEventListener('pointerdown', onDown);
    document.addEventListener('pointerup', onUp);
    document.addEventListener('pointercancel', onUp);
    const offScroll = onScrollStart(onUp); // a scroll ends the press (AD-19: no listener of our own)
    document.addEventListener('selectionchange', onSelection);
    return () => {
      live = false;
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointercancel', onUp);
      offScroll();
      disarmGuard();
      document.removeEventListener('selectionchange', onSelection);
      lensAnim?.stop();
      scaleAnim?.stop();
      target?.style.removeProperty('transform');
      lens.hidden = true;
    };
  }, []);

  return (
    <>
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <filter id={FILTER_ID} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feImage ref={mapRef} x="0" y="0" width={PRESS.lens} height={PRESS.lens} preserveAspectRatio="none" result="map" />
          <feDisplacementMap ref={dispRef} in="SourceGraphic" in2="map" xChannelSelector="R" yChannelSelector="G" scale="0" />
        </filter>
      </svg>
      <div
        ref={lensRef}
        hidden
        aria-hidden="true"
        data-press-lens
        className="pointer-events-none fixed top-0 left-0 z-50 size-32 rounded-full"
        style={{ backdropFilter: `url(#${FILTER_ID})`, WebkitBackdropFilter: `url(#${FILTER_ID})` }}
      />
    </>
  );
}
