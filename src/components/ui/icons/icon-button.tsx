'use client';
// A native button that owns the label; the SVG inside is decoration. Created once, updated in place: a state change
// animates the same nodes and the same button keeps focus (lessons 2026-11-29).
import { useLayoutEffect, useMemo, useRef, type ButtonHTMLAttributes, type ReactNode, type Ref } from 'react';
// clsx, not lib/cn: the shell renders this on every page and tailwind-merge would add 12.6 KB gzip to each first load
// (issue 160). Callers append classes that do not fight the base ones (width, gap, padding, text size).
import { clsx } from 'clsx';
import { mergeRefs } from '../../../lib/merge-refs';
import { ICONS } from './icons';
import { createIconMotion, type IconMotion } from './icon-motion';
import { ICON_SPECS, type IconName } from './poses';

export interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  icon: IconName;
  /** Accessible name: the button owns it, the SVG is aria-hidden. */
  label: string;
  /** Current state (`dark`, `open`, `copied`...). Omit for stateless icons. */
  state?: string;
  /** Visible text after the icon (a labelled button such as Search); the icon stays decorative. */
  children?: ReactNode;
  /** Reaches the `<button>`; merged with the one the icon motion reads, so a tooltip anchor can use it. */
  ref?: Ref<HTMLButtonElement>;
}

export function IconButton({
  icon,
  label,
  state,
  className,
  children,
  ref: outerRef,
  onClick,
  onPointerEnter,
  onPointerLeave,
  onFocus,
  onBlur,
  ...rest
}: IconButtonProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const merged = useMemo(() => mergeRefs(ref, outerRef), [outerRef]);
  const motion = useRef<IconMotion | null>(null);
  const over = useRef(false);
  const focused = useRef(false);
  const spec = ICON_SPECS[icon];
  const current = state ?? spec.states[0];
  const Glyph = ICONS[icon];

  useLayoutEffect(() => {
    const svg = ref.current?.querySelector('svg');
    if (!svg) return;
    const m = createIconMotion(svg, spec, current);
    motion.current = m;
    return () => {
      m.dispose();
      motion.current = null;
    };
    // `current` is the initial state only; later changes go through setState below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [spec]);

  useLayoutEffect(() => {
    motion.current?.setState(current);
  }, [current]);

  const sync = () => (over.current || focused.current ? motion.current?.enter() : motion.current?.leave());

  return (
    <button
      ref={merged}
      type="button"
      aria-label={label}
      className={clsx(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-sm text-gray-11 transition-[color,scale] duration-(--dur-colour) ease-(--ease) hover:text-gray-12 focus-visible:text-gray-12 not-data-press:active:scale-[0.97]',
        className,
      )}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (e.pointerType === 'touch') return;
        over.current = true;
        sync();
      }}
      onPointerLeave={(e) => {
        onPointerLeave?.(e);
        over.current = false;
        sync();
      }}
      onFocus={(e) => {
        onFocus?.(e);
        if (!e.currentTarget.matches(':focus-visible')) return;
        focused.current = true;
        sync();
      }}
      onBlur={(e) => {
        onBlur?.(e);
        focused.current = false;
        sync();
      }}
      onClick={(e) => {
        onClick?.(e);
        if (spec.states.length === 1) motion.current?.press();
      }}
      {...rest}
    >
      <Glyph state={current} />
      {children}
    </button>
  );
}
