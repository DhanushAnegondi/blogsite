'use client';

// The motion runtime (AD-19), mounted once in the root layout. gsap, ScrollTrigger, CustomEase and Lenis load by
// import() after hydration, so nothing in the first paint waits on them (AD-11); a failed load leaves native scroll.
// Lenis smooths the wheel only (touch and keys stay native) and does not exist under reduced motion (INV-4, INV-5).
import 'lenis/dist/lenis.css';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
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

// Mouse clicks on same-page hash links go through Lenis. Keyboard activation (detail 0) stays native; modified clicks,
// other targets and unknown ids stay native too. preventDefault drops the native focus move, so the target takes focus
// itself: the next Tab continues after it.
function onAnchorClick(event: MouseEvent) {
  if (event.defaultPrevented || event.button !== 0 || event.detail === 0) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
  if (!(link instanceof HTMLAnchorElement) || link.hasAttribute('download')) return;
  if (link.target && link.target !== '_self') return;
  const url = new URL(link.href);
  if (url.origin !== location.origin || url.pathname !== location.pathname || url.search !== location.search) return;
  const id = hashId(url.hash);
  const target = id ? document.getElementById(id) : null;
  if (!target) return;
  event.preventDefault();
  scrollToId(id);
  if (target.tabIndex < 0 && !target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
  target.focus({ preventScroll: true });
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
      .catch((error: unknown) => {
        // INV-11: the page is static and scrolls natively without the runtime; say why in development only.
        if (process.env.NODE_ENV !== 'production') console.error('[motion] runtime failed to load', error);
      });
    return () => {
      cancelled = true;
      mm?.revert();
    };
  }, []);

  // New route: measure again. Next lands push navigations on the hash, Back/Forward keep the native position, and
  // Lenis adopts it.
  useEffect(() => {
    if (!runtime) return;
    getLenis()?.resize();
    runtime.ScrollTrigger.refresh();
  }, [pathname, runtime]);

  return null;
}
