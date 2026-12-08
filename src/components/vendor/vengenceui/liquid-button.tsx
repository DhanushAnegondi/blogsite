// Source: https://raw.githubusercontent.com/Ashutoshx7/VengeanceUI/main/public/r/liquid-button.json | Licence: MIT (Ashutoshx7/VengeanceUI) | Installed: 2026-12-07 | Local change: restyled in issue 76 per docs/components/liquid-button.md "Changes our design needs": one gray variant on the --g1/--g9/--g12 tokens (no size, colour or noise props); the ink is one 400ms tween on EASE for fill and collapse (the spring, the pointer-speed stretch, the idle breathing, the jitter and the shimmer are gone) via the lazy animate loader; press scales to 0.97 in 150ms and back in 180ms; the press ring is one 400ms gray tween, off on touch and under reduced motion; under reduced motion the ink jumps to its end state; disabled is the attribute with a gray-9 border and label and no ink; min-h-11 (44px), text-ui weight 500; the focus ring is the global :focus-visible; clsx replaces the project cn (no tailwind-merge in a client file)
'use client';

import { clsx } from 'clsx';
import type { AnimationPlaybackControls } from 'motion';
import {
  forwardRef,
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type FocusEvent,
  type MutableRefObject,
  type PointerEvent,
} from 'react';
import { loadedAnimate, preloadMotion } from '../../../motion/load-animate';
import { prefersReducedMotion } from '../../../motion/reduced';
import { DUR, EASE } from '../../../motion/tokens';

// The pointer, press and focus handlers belong to the ink; the caller passes the rest (onClick, aria-*, className).
type OwnHandlers =
  | 'onPointerEnter'
  | 'onPointerMove'
  | 'onPointerLeave'
  | 'onPointerDown'
  | 'onPointerUp'
  | 'onPointerCancel'
  | 'onFocus'
  | 'onBlur';
export type LiquidButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, OwnHandlers>;

const BASE = [
  'relative isolate inline-flex min-h-11 items-center justify-center overflow-hidden px-7',
  'rounded-full border-[1.5px] bg-transparent text-ui font-medium tracking-tight whitespace-nowrap select-none cursor-pointer',
  'border-[color:var(--liquid-border)] text-[color:var(--liquid-text)] transition-[scale]',
  '[--liquid-fill:var(--g12)] [--liquid-text:var(--g12)] [--liquid-active-text:var(--g1)] [--liquid-border:var(--g12)]',
  'disabled:cursor-default disabled:[--liquid-border:var(--g9)] disabled:[--liquid-text:var(--g9)]',
].join(' ');

/**
 * Copy the label into the inverted layer.
 *
 * The copy's text is drawn with `::before { content: attr(data-liquid-text) }`
 * instead of real text nodes, so the label is only in the DOM once. Otherwise
 * textContent, innerText, `getByText` and analytics click tracking would read
 * "SubmitSubmit".
 */
function cloneInvertedContent(source: HTMLElement, dest: HTMLElement) {
  const fragment = document.createDocumentFragment();
  source.childNodes.forEach((node) => {
    const clone = node.cloneNode(true);
    if (clone instanceof Element) {
      clone.removeAttribute('id');
      clone.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
    }
    fragment.append(clone);
  });

  // `Pay {price}` gives React two text nodes next to each other, which the
  // browser lays out as one run. Merge them so they don't become two flex
  // items with a gap between.
  fragment.normalize();
  // SVG <title> and <desc> never render, so drop them instead of copying text.
  fragment.querySelectorAll('svg title, svg desc').forEach((el) => el.remove());

  const walker = document.createTreeWalker(fragment, NodeFilter.SHOW_TEXT);
  const textNodes: Text[] = [];
  while (walker.nextNode()) textNodes.push(walker.currentNode as Text);
  for (const text of textNodes) {
    // Whitespace only affects spacing, and SVG text can't hold an HTML span.
    if (!text.data.trim() || text.parentNode instanceof SVGElement) continue;
    const label = document.createElement('span');
    label.setAttribute('data-liquid-text', text.data);
    text.replaceWith(label);
  }

  dest.replaceChildren(fragment);
}

export const LiquidButton = forwardRef<HTMLButtonElement, LiquidButtonProps>(
  ({ children, className, disabled, style, ...rest }, forwardedRef) => {
    const ids = useId().replace(/[^a-zA-Z0-9-_]/g, '');
    const filterId = `liquid-ink-${ids}-filter`;
    const clipPathId = `liquid-ink-${ids}-clip`;

    const buttonRef = useRef<HTMLButtonElement | null>(null);
    const blobRef = useRef<SVGEllipseElement | null>(null);
    const clipRef = useRef<SVGEllipseElement | null>(null);
    const ringRef = useRef<SVGCircleElement | null>(null);
    const contentRef = useRef<HTMLSpanElement | null>(null);
    const invertedRef = useRef<HTMLSpanElement | null>(null);
    const [isPressed, setIsPressed] = useState(false);

    // Everything the ink needs between frames. Plain mutable state: React never renders from it.
    const ink = useRef({
      x: 0,
      y: 0,
      radius: 0,
      target: 0,
      hover: false,
      focus: false,
      fill: null as AnimationPlaybackControls | null,
      ring: null as AnimationPlaybackControls | null,
    });

    const paint = useCallback(() => {
      const { x, y, radius } = ink.current;
      for (const el of [blobRef.current, clipRef.current]) {
        el?.setAttribute('cx', String(x));
        el?.setAttribute('cy', String(y));
        el?.setAttribute('rx', String(radius));
        el?.setAttribute('ry', String(radius));
      }
    }, []);

    // Fill or collapse to `to` (0, or the radius that covers the button from any centre): one tween on the site curve.
    // Reduced motion, and a hover before the lazy animate has loaded, jump to the end state.
    const fillTo = useCallback(
      (to: number) => {
        const s = ink.current;
        if (to === s.target) return;
        s.target = to;
        s.fill?.stop();
        const animate = loadedAnimate();
        if (!animate || prefersReducedMotion()) {
          s.radius = to;
          paint();
          return;
        }
        s.fill = animate(s.radius, to, {
          duration: DUR.reflow / 1000,
          ease: EASE,
          onUpdate: (value) => {
            s.radius = value;
            paint();
          },
        });
      },
      [paint]
    );

    const sync = useCallback(() => {
      const button = buttonRef.current;
      if (!button) return;
      const s = ink.current;
      const on = (s.hover || s.focus) && !button.disabled;
      fillTo(on ? Math.hypot(button.clientWidth, button.clientHeight) * 1.1 : 0);
    }, [fillTo]);

    // The pointer position in the button's own CSS pixels (the press scale shrinks the rect, not the SVG space).
    const moveTo = (event: PointerEvent<HTMLButtonElement>) => {
      const button = event.currentTarget;
      const rect = button.getBoundingClientRect();
      const s = ink.current;
      s.x = ((event.clientX - rect.left) * button.clientWidth) / rect.width;
      s.y = ((event.clientY - rect.top) * button.clientHeight) / rect.height;
      paint();
    };

    const ringFrom = (button: HTMLButtonElement) => {
      const circle = ringRef.current;
      const animate = loadedAnimate();
      if (!circle || !animate || prefersReducedMotion()) return;
      const s = ink.current;
      s.ring?.stop();
      circle.setAttribute('cx', String(s.x));
      circle.setAttribute('cy', String(s.y));
      circle.style.display = 'block';
      const reach = Math.max(button.clientWidth, button.clientHeight);
      s.ring = animate(0, 1, {
        duration: DUR.reflow / 1000,
        ease: EASE,
        onUpdate: (p) => {
          circle.setAttribute('r', String(p * reach));
          circle.style.opacity = String(1 - p);
        },
        onComplete: () => {
          circle.style.display = 'none';
        },
      });
    };

    useEffect(() => {
      preloadMotion();
      const s = ink.current;
      return () => {
        s.fill?.stop();
        s.ring?.stop();
      };
    }, []);

    // A button that turns disabled under the pointer gets no pointerleave: drop the hover and collapse.
    useEffect(() => {
      if (disabled) {
        ink.current.hover = false;
        ink.current.focus = false;
      }
      sync();
    }, [disabled, sync]);

    useLayoutEffect(() => {
      const source = contentRef.current;
      const dest = invertedRef.current;
      if (!source || !dest) return;
      cloneInvertedContent(source, dest);
      const observer = new MutationObserver(() => cloneInvertedContent(source, dest));
      observer.observe(source, { subtree: true, childList: true, characterData: true, attributes: true });
      return () => observer.disconnect();
    }, []);

    const assignRef = useCallback(
      (element: HTMLButtonElement | null) => {
        buttonRef.current = element;
        if (typeof forwardedRef === 'function') forwardedRef(element);
        else if (forwardedRef) (forwardedRef as MutableRefObject<HTMLButtonElement | null>).current = element;
      },
      [forwardedRef]
    );

    const onPointerEnter = (event: PointerEvent<HTMLButtonElement>) => {
      if (disabled || event.pointerType === 'touch') return;
      ink.current.hover = true;
      moveTo(event);
      sync();
    };
    const onPointerMove = (event: PointerEvent<HTMLButtonElement>) => {
      if (!disabled && event.pointerType !== 'touch') moveTo(event);
    };
    const onPointerLeave = (event: PointerEvent<HTMLButtonElement>) => {
      if (event.pointerType !== 'touch') moveTo(event);
      ink.current.hover = false;
      setIsPressed(false);
      sync();
    };
    const onPointerDown = (event: PointerEvent<HTMLButtonElement>) => {
      if (disabled) return;
      setIsPressed(true);
      if (event.pointerType === 'touch') return;
      moveTo(event);
      ringFrom(event.currentTarget);
    };
    const release = () => setIsPressed(false);
    const onFocus = (event: FocusEvent<HTMLButtonElement>) => {
      const s = ink.current;
      s.focus = event.currentTarget.matches(':focus-visible') && !disabled;
      s.x = event.currentTarget.clientWidth / 2;
      s.y = event.currentTarget.clientHeight / 2;
      sync();
    };
    const onBlur = () => {
      ink.current.focus = false;
      sync();
    };

    return (
      <button
        {...rest}
        ref={assignRef}
        type={rest.type ?? 'button'}
        data-liquid-button
        className={clsx(BASE, isPressed && 'scale-[0.97]', className)}
        style={{
          transitionDuration: isPressed ? 'var(--dur-colour)' : 'var(--dur-plate)',
          ['--liquid-clip' as string]: `url(#${clipPathId})`,
          ...style,
        }}
        disabled={disabled}
        onPointerEnter={onPointerEnter}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onPointerDown={onPointerDown}
        onPointerUp={release}
        onPointerCancel={release}
        onFocus={onFocus}
        onBlur={onBlur}
      >
        {/* No viewBox: one SVG unit is one CSS pixel of the button, the same
            space the inverted label's clip path uses. */}
        <svg
          className="pointer-events-none absolute inset-0 z-0 h-full w-full overflow-visible"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <filter id={filterId} x="-35%" y="-45%" width="170%" height="190%" colorInterpolationFilters="sRGB">
              <feTurbulence type="fractalNoise" baseFrequency="0.035 0.08" numOctaves={2} seed={8} result="liquid-noise" />
              <feDisplacementMap in="SourceGraphic" in2="liquid-noise" scale={4.6} xChannelSelector="R" yChannelSelector="G" />
            </filter>
            <clipPath id={clipPathId} clipPathUnits="userSpaceOnUse">
              <ellipse ref={clipRef} cx={0} cy={0} rx={0} ry={0} />
            </clipPath>
          </defs>
          <ellipse
            ref={blobRef}
            filter={`url(#${filterId})`}
            className="fill-[color:var(--liquid-fill)]"
            cx={0}
            cy={0}
            rx={0}
            ry={0}
          />
          <circle
            ref={ringRef}
            cx={0}
            cy={0}
            r={0}
            className="fill-none"
            style={{ stroke: 'var(--g9)', strokeWidth: '2px', display: 'none' }}
          />
        </svg>

        <span
          ref={contentRef}
          data-liquid-content
          className="pointer-events-none relative z-10 inline-flex items-center justify-center gap-2 text-[color:var(--liquid-text)]"
        >
          {children}
        </span>

        <span
          ref={invertedRef}
          data-liquid-inverted
          className="pointer-events-none absolute inset-0 z-20 inline-flex items-center justify-center gap-2 px-[inherit] text-[color:var(--liquid-active-text)] [&_[data-liquid-text]]:before:content-[attr(data-liquid-text)]"
          style={{ clipPath: 'var(--liquid-clip)', WebkitClipPath: 'var(--liquid-clip)' }}
          aria-hidden="true"
        />
      </button>
    );
  }
);

LiquidButton.displayName = 'LiquidButton';
export default LiquidButton;
