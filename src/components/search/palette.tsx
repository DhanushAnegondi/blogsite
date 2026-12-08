'use client';

// The command palette shell (E03-REQ-02/03/07/08/18), loaded by import() from palette-root.tsx (AD-11). A native modal
// dialog: the browser puts it in the top layer and makes the page behind it inert; we add `aria-modal`, keep Tab inside
// (Chrome would let it leave to the browser UI), close on Esc, the Esc chip or a click on the scrim, and send focus back
// to the opener. While open: `data-palette="open"` on html (the E02 dock reads it) and the page scroll is locked
// (lockScroll: Lenis stopped, no sideways shift); the result box scrolls natively (`data-lenis-prevent`).
// Motion, after the skiper92 demo (docs/components/command-search.md): the panel grows out of the visible Search button
// (FLIP on transform, AD-7) in 400ms while its content and the scrim fade in over 180ms; closing runs back in 180ms.
// Reduced motion, or no visible Search button: no motion. Created once; later opens reuse the same nodes.
import { animate } from 'motion/mini';
import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { prefersReducedMotion } from '../../motion/reduced';
import { lockScroll, unlockScroll } from '../../motion/scroll';
import { DUR, EASE } from '../../motion/tokens';
import { wrapTab } from '../shell/menu-sheet-logic';
import { ICONS } from '../ui/icons';
import Results from './results';

export type PaletteProps = {
  open: boolean;
  /** Bumped on every open request; an open while already open puts focus back in the input. */
  request: number;
  /** Hands over (once) the element focused before the palette opened, or null when nothing was. Focus goes back there. */
  takeOpener: () => HTMLElement | null;
  onClose: () => void;
};

const FOCUSABLE = 'input, button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';
const SearchGlyph = ICONS.search;

/** The Search control the reader can see now: the rail's (1024px and up) or the top bar's; never one in a closed sheet. */
function visibleSearch(): HTMLElement | null {
  return [...document.querySelectorAll<HTMLElement>('[data-search]')].find((el) => el.getClientRects().length > 0 && !el.closest('[inert]')) ?? null;
}

/** The transform that lays the panel (untransformed layout box) over `el`, scaling from its top-left corner. */
function poseOver(panel: HTMLElement, el: HTMLElement | null): string | null {
  const to = el?.getBoundingClientRect();
  if (!to || to.width === 0 || panel.offsetWidth === 0) return null;
  const origin = (panel.offsetParent ?? document.documentElement).getBoundingClientRect();
  const dx = to.left - origin.left - panel.offsetLeft;
  const dy = to.top - origin.top - panel.offsetTop;
  return `translate(${dx}px, ${dy}px) scale(${to.width / panel.offsetWidth}, ${to.height / panel.offsetHeight})`;
}

type Run = ReturnType<typeof animate>;

export default function Palette({ open, request, takeOpener, onClose }: PaletteProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const runs = useRef<Run[]>([]);
  const [query, setQuery] = useState('');
  const [session, setSession] = useState(0); // bumped when a close finishes: the next open starts on row 1 (issue 221)
  const resultsId = useId();

  // Show and hide, with the morph. Layout effect: the dialog is in the top layer before the browser paints.
  useLayoutEffect(() => {
    const d = dialog.current;
    const p = panel.current;
    const c = content.current;
    const s = scrim.current;
    if (!d || !p || !c || !s) return;
    const fades = [c, s];
    // Stop a run mid-flight; stop() keeps the element where it is, so the next run starts from there.
    const stopRuns = () => {
      for (const run of runs.current) run.stop();
      runs.current = [];
    };
    const rest = () => {
      p.style.transform = '';
      for (const el of fades) el.style.opacity = '';
    };
    const tween = (ms: number) => ({ duration: ms / 1000, ease: EASE });
    const opacityNow = (el: HTMLElement) => Number(getComputedStyle(el).opacity);
    const transformNow = () => getComputedStyle(p).transform;

    if (open) {
      const midClose = d.open; // reopened while the close was still running
      stopRuns();
      if (!d.open) d.showModal();
      input.current?.focus({ preventScroll: true });
      const from = midClose ? transformNow() : poseOver(p, visibleSearch());
      if (prefersReducedMotion() || !from) return rest();
      runs.current = [
        animate(p, { transform: [from, 'none'] }, tween(DUR.reflow)),
        ...fades.map((el) => animate(el, { opacity: [midClose ? opacityNow(el) : 0, 1] }, tween(DUR.plate))),
      ];
      return;
    }

    // Closed (or closed from outside, such as a close watcher): finish at once when nothing is showing.
    const finish = () => {
      if (d.open) d.close();
      rest();
      setQuery('');
      setSession((n) => n + 1);
      const el = takeOpener();
      if (!el?.isConnected) return; // a route change removed it: leave focus where the new page put it
      el.focus({ preventScroll: true });
      // The opener cannot take focus (it sat in the menu sheet, now closed and inert): use the Search control in view.
      if (document.activeElement !== el) visibleSearch()?.focus({ preventScroll: true });
    };
    stopRuns();
    const to = d.open && !prefersReducedMotion() ? poseOver(p, visibleSearch()) : null;
    if (!to) return finish();
    const close = [
      animate(p, { transform: [transformNow(), to] }, tween(DUR.plate)),
      ...fades.map((el) => animate(el, { opacity: [opacityNow(el), 0] }, tween(DUR.plate))),
    ];
    runs.current = close;
    void Promise.all(close.map((run) => run.finished)).then(() => {
      if (runs.current === close) finish();
    });
  }, [open, takeOpener]);

  // A second open request while open (Ctrl+K again, a Search click) focuses the input again.
  useEffect(() => {
    if (open) input.current?.focus({ preventScroll: true });
  }, [open, request]);

  // While open: the html flag, the scroll lock, and Back/Forward (or a page restored from the back-forward cache)
  // close it, so history never shows a palette the reader did not just open (bug 155).
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    html.setAttribute('data-palette', 'open');
    lockScroll();
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) onClose();
    };
    window.addEventListener('popstate', onClose);
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('popstate', onClose);
      window.removeEventListener('pageshow', onPageShow);
      html.removeAttribute('data-palette');
      unlockScroll();
    };
  }, [open, onClose]);

  const onKeyDown = (e: KeyboardEvent<HTMLDialogElement>) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Escape') {
      e.preventDefault(); // no native cancel: our close animates and returns focus
      onClose();
    } else if (e.key === 'Tab') {
      const loop = [...e.currentTarget.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getClientRects().length > 0);
      const to = wrapTab(loop.indexOf(document.activeElement as HTMLElement), loop.length, e.shiftKey);
      if (to !== null) {
        e.preventDefault();
        loop[to].focus();
      }
    }
  };

  return (
    <dialog
      ref={dialog}
      aria-modal="true"
      aria-label="Search"
      data-palette-dialog
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={() => open && onClose()}
      className="fixed inset-0 m-0 size-full max-h-none max-w-none touch-pinch-zoom overflow-hidden overscroll-contain border-0 bg-transparent p-0 text-text backdrop:bg-transparent"
    >
      <div ref={scrim} aria-hidden="true" data-palette-scrim onClick={onClose} className="absolute inset-0 bg-gray-1/80" />
      <div
        ref={panel}
        data-palette-panel
        className="relative mx-auto mt-[12vh] w-[560px] max-w-[calc(100%-32px)] origin-top-left overflow-hidden rounded-palette border border-gray-5 bg-tile shadow-palette max-md:mt-[max(16px,env(safe-area-inset-top))]"
      >
        <div ref={content} data-palette-content>
          <div className="flex h-[52px] items-center gap-3 rounded-t-palette border-b border-hairline pr-1 pl-4 has-[input:focus-visible]:outline-2 has-[input:focus-visible]:-outline-offset-2 has-[input:focus-visible]:outline-focus-ring">
            <span aria-hidden="true" className="flex shrink-0 text-gray-11 [&>svg]:size-5">
              <SearchGlyph />
            </span>
            <input
              ref={input}
              data-palette-input
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={resultsId}
              aria-autocomplete="list"
              aria-label="Search articles, headings and series"
              placeholder="Search articles and series"
              autoComplete="off"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-11 min-w-0 flex-1 bg-transparent text-field-phone text-text md:text-ui placeholder:text-text-secondary focus-visible:outline-none"
            />
            <button
              type="button"
              data-palette-esc
              aria-label="Close search"
              aria-keyshortcuts="Escape"
              onClick={onClose}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-sm focus-visible:-outline-offset-2"
            >
              <kbd className="rounded-sm border border-b-2 border-hairline px-1.5 font-sans text-meta text-gray-11">Esc</kbd>
            </button>
          </div>
          <Results id={resultsId} query={query} session={session} input={input} onClose={onClose} />
        </div>
      </div>
    </dialog>
  );
}
