'use client';

// The Image trail on the one page that carries it, /design (issue 177, user order 2026-12-06): zero props, never in the root
// layout. It owns the sticker list
// and the switch: fine pointer, wide tier, no reduced motion. Those are live (a media query change mounts or removes the
// trail at once). The trail code is a dynamic import (AD-11), fetched only when the switch turns on, so touch and
// reduced-motion visitors never download it.
import { useEffect, useState, useSyncExternalStore, type ComponentType } from 'react';
import { REDUCED_MOTION_QUERY } from '../../motion/reduced';
import type { ImageTrailProps } from '../vendor/vengenceui/image-trail';
import type { StickerId } from './sticker';

// Fixed order: the trail cycles through all ten.
const STICKERS: readonly StickerId[] = ['bloom', 'click-go', 'gogo', 'hello', 'move-it', 'nice', 'sweet', 'wow', 'yay', 'zoom'];

// Wide tier = 1200px and up (EXPERIENCE.md, the same breakpoint as the preview pane).
const FINE = '(pointer: fine)';
const WIDE = '(min-width: 1200px)';

function subscribe(onChange: () => void) {
  const lists = [FINE, WIDE, REDUCED_MOTION_QUERY].map((q) => window.matchMedia(q));
  lists.forEach((m) => m.addEventListener('change', onChange));
  return () => lists.forEach((m) => m.removeEventListener('change', onChange));
}
const wanted = () => window.matchMedia(FINE).matches && window.matchMedia(WIDE).matches && !window.matchMedia(REDUCED_MOTION_QUERY).matches;

export default function ImageTrailMount() {
  const on = useSyncExternalStore(subscribe, wanted, () => false);
  const [Trail, setTrail] = useState<ComponentType<ImageTrailProps> | null>(null);

  useEffect(() => {
    if (!on || Trail) return;
    let live = true;
    import('../vendor/vengenceui/image-trail').then((m) => {
      if (live) setTrail(() => m.default);
    });
    return () => {
      live = false;
    };
  }, [on, Trail]);

  return on && Trail ? <Trail stickers={STICKERS} /> : null;
}
