'use client';

// The motion runtime (AD-19), mounted once in the root layout. gsap, ScrollTrigger, CustomEase and Lenis load by
// import() after hydration, so nothing in the first paint waits on them (AD-11); a failed load leaves native scroll.
// Lenis smooths the wheel only (touch and keys stay native) and does not exist under reduced motion (INV-4, INV-5).
import 'lenis/dist/lenis.css';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { registerSiteEase, SITE_EASE } from './ease';
import {
  getLenis,
  hashId,
  lockScroll,
  MOTION_OK_QUERY,
  scrollToId,
  setLenis,
  setScrollRuntime,
  unlockScroll,
  whenScrollMotion,
  type ScrollRuntime,
} from './scroll';
import { DUR } from './tokens';

declare global {
  interface Window {
    /** Dev-only handle for tests/e2e/e01-scroll.sh. */
    __motion?: {
      lockScroll: typeof lockScroll;
      unlockScroll: typeof unlockScroll;
      scrollToId: typeof scrollToId;
      whenScrollMotion: typeof whenScrollMotion;
      getLenis: typeof getLenis;
    };
  }
}

let loading: ReturnType<typeof loadRuntime> | null = null;

// Memoised, so the plugins and the `site` ease register once however often the provider mounts.
async function loadRuntime() {
  const [{ gsap }, { ScrollTrigger }, { CustomEase }, { default: Lenis }] = await Promise.all([
    import('gsap'),
    import('gsap/ScrollTrigger'),
    import('gsap/CustomEase'),
    import('lenis'),
  ]);
  gsap.registerPlugin(ScrollTrigger);
  registerSiteEase(gsap, CustomEase);
  return { gsap, ScrollTrigger, Lenis };
}

// Mouse clicks on same-page hash links go through Lenis. Keyboard activation (detail 0) stays native, so the skip link
// still moves the focus start point; modified clicks, other targets and unknown ids stay native too.
function onAnchorClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.detail === 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download')) return;
  if (link.target && link.target !== '_self') return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
  const id = hashId(url.hash);
  if (!id || !document.getElementById(id)) return;
  event.preventDefault();
  scrollToId(id);
}

export default function SmoothScroll() {
  const pathname = usePathname();
  const [runtime, setRuntime] = useState<ScrollRuntime | null>(null);

  useEffect(() => {
    let cancelled = false;
    let mm: ReturnType<ScrollRuntime['gsap']['matchMedia']> | undefined;
    loading ??= loadRuntime();
    loading
      .then(({ gsap, ScrollTrigger, Lenis }) => {
        if (cancelled) return;
        mm = gsap.matchMedia();
        // Created when motion is allowed, destroyed when reduced motion is switched on (and back again).
        mm.add(MOTION_OK_QUERY, () => {
          const lenis = new Lenis({
            autoRaf: false,
            syncTouch: false,
            stopInertiaOnNavigate: true,
            duration: DUR.reflow / 1000,
            easing: gsap.parseEase(SITE_EASE),
          });
          lenis.on('scroll', ScrollTrigger.update);
          const tick = (time: number) => lenis.raf(time * 1000);
          gsap.ticker.add(tick);
          gsap.ticker.lagSmoothing(0);
          document.addEventListener('click', onAnchorClick);
          setLenis(lenis);
          return () => {
            document.removeEventListener('click', onAnchorClick);
            gsap.ticker.remove(tick);
            gsap.ticker.lagSmoothing(500, 33);
            setLenis(null);
            lenis.destroy();
          };
        });
        setScrollRuntime({ gsap, ScrollTrigger });
        setRuntime({ gsap, ScrollTrigger });
        if (process.env.NODE_ENV !== 'production') {
          window.__motion = { lockScroll, unlockScroll, scrollToId, whenScrollMotion, getLenis };
        }
      })
      .catch(() => {
        // INV-11: the page is static and scrolls natively without the runtime.
      });
    return () => {
      cancelled = true;
      mm?.revert();
    };
  }, []);

  // New route: measure again, and land on the hash if there is one (no second history entry: the hash is current).
  // Not on the first load: the browser already placed a hash load or a reload, and its native position wins.
  const firstPath = useRef(pathname);
  useEffect(() => {
    if (!runtime) return;
    getLenis()?.resize();
    runtime.ScrollTrigger.refresh();
    if (pathname === firstPath.current) return;
    firstPath.current = '';
    const id = hashId();
    if (id && document.getElementById(id)) scrollToId(id, { immediate: true });
  }, [pathname, runtime]);

  return null;
}
