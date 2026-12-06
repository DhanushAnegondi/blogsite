'use client';

// Rebuilt from docs/components/tooltip.md (skiper43 behaviour, measured; no source used). One shared surface per
// group, always mounted. It holds a strip of label cells; a window over the strip slides and resizes to the active
// cell, so moving between controls hands the tooltip over instead of closing and reopening (AD-7, AD-19, INV-3/4/5).
import { animate, motion, useMotionValue, useTransform } from 'motion/react';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ComponentPropsWithoutRef,
  type FocusEvent,
  type PointerEvent,
  type ReactNode,
  type Ref,
} from 'react';
import { flushSync } from 'react-dom';
import { DUR, EASE } from '../../../motion/tokens';
import { prefersReducedMotion } from '../../../motion/reduced';
import { guardScroll, onScrollStart } from '../../../motion/scroll';
import { createTooltipController, inputAllowsTooltip, placeLeft, placeTop } from './logic';

type Item = { id: string; label: string; shortcut?: string };

type Group = {
  surfaceId: string;
  open: string | null;
  register: (item: Item, anchor: HTMLElement | null) => void;
  unregister: (id: string) => void;
  request: (id: string) => void;
  release: (id: string) => void;
};

const GroupContext = createContext<Group | null>(null);

const seconds = (ms: number) => ms / 1000;
const slide = { duration: seconds(DUR.reflow), ease: EASE };
const fadeIn = { duration: seconds(DUR.colour), ease: EASE };
const fadeOut = { duration: seconds(DUR.plate), ease: EASE };

const hoverNone = () => typeof window !== 'undefined' && window.matchMedia('(hover: none), (pointer: coarse)').matches;

export function TooltipGroup({ children }: { children: ReactNode }) {
  const surfaceId = useId();
  const controller = useMemo(() => createTooltipController(), []);
  const [open, setOpen] = useState<string | null>(null);
  const [items, setItems] = useState<Item[]>([]);
  const anchors = useRef(new Map<string, HTMLElement>());
  const cells = useRef(new Map<string, HTMLElement>());
  const placed = useRef(false); // the window has a position to slide from (the demo fades in place on first open only)

  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const width = useMotionValue(0);
  const stripX = useMotionValue(0);
  const opacity = useMotionValue(0);
  const visibility = useTransform(opacity, (o) => (o <= 0.001 ? 'hidden' : 'visible'));

  const moveTo = useCallback(
    (id: string) => {
      const anchor = anchors.current.get(id);
      const cell = cells.current.get(id);
      if (!anchor || !cell) return;
      const box = anchor.getBoundingClientRect();
      const w = cell.offsetWidth;
      const left = placeLeft(box.left + box.width / 2, w, window.innerWidth);
      const { top } = placeTop(box.top, box.bottom, cell.offsetHeight);
      const targets: Array<[typeof x, number]> = [
        [x, left],
        [y, top],
        [width, w],
        [stripX, -cell.offsetLeft],
      ];
      for (const [value, to] of targets) {
        if (placed.current && !prefersReducedMotion()) animate(value, to, slide);
        else value.jump(to);
      }
      placed.current = true;
    },
    [stripX, width, x, y],
  );

  useEffect(() => {
    let disarm = () => {};
    const off = controller.subscribe((id) => {
      // Before the motion runtime loads onScrollStart hears nothing: hold a scroll guard while a tooltip is open.
      disarm();
      disarm = id ? guardScroll(() => controller.close()) : () => {};
      const reduced = prefersReducedMotion();
      // Pointer events render at low priority; flush so the state attribute and aria wiring land in the same frame.
      flushSync(() => setOpen(id));
      if (id) {
        moveTo(id);
        if (reduced) opacity.jump(1);
        else animate(opacity, 1, fadeIn);
      } else if (reduced) opacity.jump(0);
      else animate(opacity, 0, fadeOut);
    });
    return () => {
      off();
      disarm();
    };
  }, [controller, moveTo, opacity]);

  // Esc closes and focus stays where it is (Jakob's law). A scroll or resize moves the control from under the surface.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') controller.dismiss();
    };
    const onMove = () => controller.close();
    document.addEventListener('keydown', onKey);
    const offScroll = onScrollStart(onMove); // AD-19: no scroll listener of our own
    window.addEventListener('resize', onMove);
    return () => {
      document.removeEventListener('keydown', onKey);
      offScroll();
      window.removeEventListener('resize', onMove);
    };
  }, [controller]);

  const register = useCallback((item: Item, anchor: HTMLElement | null) => {
    if (anchor) anchors.current.set(item.id, anchor);
    setItems((prev) => {
      const at = prev.findIndex((p) => p.id === item.id);
      if (at < 0) return [...prev, item];
      const same = prev[at].label === item.label && prev[at].shortcut === item.shortcut;
      return same ? prev : prev.map((p, i) => (i === at ? item : p));
    });
  }, []);

  const unregister = useCallback((id: string) => {
    anchors.current.delete(id);
    setItems((prev) => prev.filter((p) => p.id !== id));
  }, []);

  const group = useMemo<Group>(
    () => ({
      surfaceId,
      open,
      register,
      unregister,
      request: (id) => controller.request(id),
      release: (id) => controller.release(id),
    }),
    [surfaceId, open, register, unregister, controller],
  );

  return (
    <GroupContext.Provider value={group}>
      {children}
      <motion.div
        id={surfaceId}
        role="tooltip"
        data-tooltip-surface
        data-state={open ? 'open' : 'closed'}
        data-active={open ?? ''}
        style={{ x, y, width, opacity, visibility }}
        className="pointer-events-none fixed top-0 left-0 z-50 overflow-hidden rounded-sm bg-gray-12 text-meta text-gray-1"
      >
        <motion.div style={{ x: stripX }} className="flex w-max">
          {items.map((item) => (
            <div
              key={item.id}
              ref={(el) => {
                if (el) cells.current.set(item.id, el);
                else cells.current.delete(item.id);
              }}
              data-tooltip-cell={item.id}
              data-active={item.id === open ? '' : undefined}
              aria-hidden={item.id === open ? undefined : true}
              className="flex h-7 flex-none items-center gap-2 px-2 whitespace-nowrap"
            >
              <span>{item.label}</span>
              {item.shortcut ? (
                <kbd className="rounded-sm border border-gray-8 px-1 font-sans text-gray-8">{item.shortcut}</kbd>
              ) : null}
            </div>
          ))}
        </motion.div>
      </motion.div>
    </GroupContext.Provider>
  );
}

/** Props and ref for any control that owns a tooltip. Icon-only controls get their `aria-label` from `label`. */
export function useTooltip({ label, shortcut }: { label: string; shortcut?: string }) {
  const group = useContext(GroupContext);
  if (!group) throw new Error('useTooltip needs a <TooltipGroup> above it');
  const { register, unregister, request, release, open, surfaceId } = group;
  const id = useId();
  const anchor = useRef<HTMLElement | null>(null);

  useEffect(() => {
    register({ id, label, shortcut }, anchor.current);
  }, [register, id, label, shortcut]);
  useEffect(() => () => unregister(id), [unregister, id]);

  const ref = useCallback((el: HTMLElement | null) => {
    anchor.current = el;
  }, []);

  return {
    ref: ref as Ref<never>,
    'aria-label': label,
    'aria-describedby': open === id ? surfaceId : undefined,
    onPointerEnter: (e: PointerEvent) => {
      if (inputAllowsTooltip({ pointerType: e.pointerType, hoverNone: hoverNone() })) request(id);
    },
    onPointerLeave: () => release(id),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      // Keyboard focus opens it in the same frame; a click or tap focus is not a request.
      let keyboard = false;
      try {
        keyboard = e.currentTarget.matches(':focus-visible');
      } catch {}
      if (keyboard && inputAllowsTooltip({ pointerType: 'keyboard', hoverNone: hoverNone() })) request(id);
    },
    onBlur: () => release(id),
  };
}

/** A 44px icon-only button with a tooltip. The icon goes in as children and is decorative. */
export function TooltipButton({
  label,
  shortcut,
  className,
  children,
  ...rest
}: { label: string; shortcut?: string; children: ReactNode } & Omit<ComponentPropsWithoutRef<'button'>, 'aria-label'>) {
  const props = useTooltip({ label, shortcut });
  return (
    <button
      type="button"
      {...rest}
      {...props}
      data-tooltip-trigger={label}
      className={`grid size-11 place-items-center rounded-dock-item text-dock-ink transition-colors hover:bg-dock-line hover:text-dock-ink-hover focus-visible:text-dock-ink-hover focus-visible:outline-dock-ink-hover ${className ?? ''}`}
    >
      {children}
    </button>
  );
}

