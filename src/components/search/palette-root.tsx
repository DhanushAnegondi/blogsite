'use client';

// The palette root (E03, AD-17), mounted once in the root layout. It stays small because it is in every page's first
// load: it listens for Cmd+K (Apple) or Ctrl+K (elsewhere), and "/" outside a text field, and sends both through the
// palette bus, so a key and a Search button click take one path (and the menu sheet, subscribed to the same bus, closes:
// one overlay). The palette itself (palette.tsx) arrives by import() when the browser is idle or on the first open
// (AD-11); until then this renders nothing. Once loaded it stays mounted and only `open` changes.
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';
import { onPaletteOpen, openPalette } from '../../lib/palette-bus';
import { keyHint } from '../shell/key-hint';
import type { PaletteProps } from './palette';

export type PaletteRootProps = Record<string, never>;

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey' | 'isComposing'>;

/** True when this keydown opens the palette. `apple`: Cmd is the modifier (Ctrl+K stays "kill line" in macOS fields). */
export function paletteKey(e: KeyLike, apple: boolean, inTextField: boolean): boolean {
  if (e.isComposing || e.altKey) return false;
  // Shift is allowed here: "/" is a shifted key on many layouts.
  if (e.key === '/') return !e.ctrlKey && !e.metaKey && !inTextField;
  if (e.shiftKey || e.key.toLowerCase() !== 'k') return false;
  return apple ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}

const NOT_TEXT = new Set(['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image', 'hidden']);

/** Where "/" is a character the reader is typing, not a shortcut. */
export function isTextField(el: Element | null): boolean {
  if (!el) return false;
  if ((el as HTMLElement).isContentEditable) return true;
  if (el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true;
  return el.tagName === 'INPUT' && !NOT_TEXT.has(((el as HTMLInputElement).type ?? '').toLowerCase());
}

type Palette = ComponentType<PaletteProps>;
let loading: Promise<Palette> | null = null;
// Cached; a failed chunk is forgotten so the next open tries again.
const loadPalette = () =>
  (loading ??= import('./palette').then(
    (m) => m.default,
    (error: unknown) => {
      loading = null;
      throw error;
    },
  ));

export default function PaletteRoot(props: PaletteRootProps) {
  void props;
  const [Palette, setPalette] = useState<Palette | null>(null);
  // `request` counts opens, so an open while already open refocuses the input.
  const [state, setState] = useState({ open: false, request: 0 });
  const opener = useRef<HTMLElement | null>(null);
  const isOpen = useRef(false);

  useEffect(() => {
    let alive = true;
    const load = () =>
      loadPalette().then(
        (component) => alive && setPalette(() => component),
        (error: unknown) => {
          if (process.env.NODE_ENV !== 'production') console.error('[palette] failed to load', error);
        },
      );
    const apple = keyHint(navigator.platform || navigator.userAgent) !== 'Ctrl K';
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (!paletteKey(e, apple, isTextField(e.target instanceof Element ? e.target : null))) return;
      e.preventDefault(); // Ctrl+K would focus the browser's search bar
      openPalette();
    };
    const offBus = onPaletteOpen(() => {
      if (!isOpen.current) {
        const active = document.activeElement;
        // Reopened while the close still runs: focus is still in the palette, and the opener from before still holds.
        if (!active?.closest('[data-palette-dialog]')) {
          opener.current = active instanceof HTMLElement && active !== document.body ? active : null;
        }
        isOpen.current = true;
      }
      setState((s) => ({ open: true, request: s.request + 1 }));
      void load();
    });
    document.addEventListener('keydown', onKey);
    // Preload when idle, so the first open does not wait on the network. Safari has no requestIdleCallback.
    let cancelIdle: () => void;
    if ('requestIdleCallback' in window) {
      const id = window.requestIdleCallback(() => void load(), { timeout: 3000 });
      cancelIdle = () => window.cancelIdleCallback(id);
    } else {
      const id = setTimeout(() => void load(), 1500);
      cancelIdle = () => clearTimeout(id);
    }
    return () => {
      alive = false;
      offBus();
      document.removeEventListener('keydown', onKey);
      cancelIdle();
    };
  }, []);

  const takeOpener = useCallback(() => {
    const el = opener.current;
    opener.current = null;
    return el;
  }, []);

  const onClose = useCallback(() => {
    isOpen.current = false;
    setState((s) => (s.open ? { ...s, open: false } : s));
  }, []);

  if (!Palette) return null;
  return <Palette open={state.open} request={state.request} takeOpener={takeOpener} onClose={onClose} />;
}
