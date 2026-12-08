// Source: https://raw.githubusercontent.com/Ashutoshx7/VengeanceUI/main/public/r/image-trail.json | Licence: MIT (Ashutoshx7/VengeanceUI) | Installed: 2026-12-06 | modified 2026-12-06: restyled to site tokens (cleaned Sticker at 96px, the one --ease curve, 180/400/400ms), no motion runtime (one Web Animation per sticker), listens on the window so the overlay can sit below text, spawn rules and stop zones live in art/image-trail-logic, at most 3 alive, no random rotation (the Sticker owns its fixed tilt), no photos, no tuning props.
"use client";

import * as React from "react";
import { EASE_CSS } from "@/motion/tokens";
import { isEmptyArea, keepNewest, shouldSpawn, TRAIL, type Point } from "../../art/image-trail-logic";
import Sticker, { type StickerId } from "../../art/sticker";

export interface ImageTrailProps {
  /** Cycled in order, one per spawn. */
  stickers: readonly StickerId[];
  /** Stops spawning and removes what is on screen. */
  disabled?: boolean;
}

interface TrailItem {
  id: number;
  x: number;
  y: number;
  sticker: StickerId;
}

const LIFE = TRAIL.holdMs + TRAIL.fadeMs;

// One animation per sticker, on the site curve: fade in over the plate duration, held until holdMs, fade out over fadeMs.
const KEYFRAMES: Keyframe[] = [
  { opacity: 0, scale: 0.9, offset: 0, easing: EASE_CSS },
  { opacity: 1, scale: 1, offset: TRAIL.enterMs / LIFE, easing: "linear" },
  { opacity: 1, scale: 1, offset: TRAIL.holdMs / LIFE, easing: EASE_CSS },
  { opacity: 0, scale: 0.9, offset: 1 },
];

function Item({ item, onDone }: { item: TrailItem; onDone: (id: number) => void }) {
  const play = React.useCallback(
    (node: HTMLDivElement | null) => {
      if (!node) return;
      const animation = node.animate(KEYFRAMES, { duration: LIFE, fill: "both" });
      animation.onfinish = () => onDone(item.id);
      return () => animation.cancel();
    },
    [item.id, onDone],
  );
  return (
    <div ref={play} data-trail-item className="absolute -translate-1/2 opacity-0" style={{ left: item.x, top: item.y }}>
      <Sticker id={item.sticker} size={96} />
    </div>
  );
}

export function ImageTrail({ stickers, disabled = false }: ImageTrailProps) {
  const [trail, setTrail] = React.useState<TrailItem[]>([]);
  const done = React.useCallback((id: number) => setTrail((current) => current.filter((item) => item.id !== id)), []);
  const off = disabled || stickers.length === 0;

  React.useEffect(() => {
    if (off) return;
    let anchor: Point | null = null;
    let lastSpawnAt = 0;
    let next = 0;

    const onMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return;
      const at = { x: event.clientX, y: event.clientY };
      // Hit-test: the overlay takes no pointer events, so this is the page under it. Over text, a row, the rail or any
      // control the anchor is dropped, so the 80px count starts again on the next empty area.
      if (!isEmptyArea(document.elementFromPoint(at.x, at.y))) {
        anchor = null;
        return;
      }
      const now = window.performance.now();
      if (!anchor) {
        anchor = at;
        return;
      }
      if (!shouldSpawn(anchor, at, lastSpawnAt, now)) return;
      anchor = at;
      lastSpawnAt = now;
      const item = { id: next, x: at.x, y: at.y, sticker: stickers[next % stickers.length] };
      next += 1;
      setTrail((current) => keepNewest([...current, item]));
    };
    const onLeave = () => {
      anchor = null;
    };

    window.addEventListener("pointermove", onMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onLeave);
    return () => {
      window.removeEventListener("pointermove", onMove);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [off, stickers]);

  return (
    <div data-trail-overlay aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {/* The overlay sits behind every layer of the page. <body> paints its own background above a negative z-index, so
          while the trail is mounted the body's (the same colour as <html>'s) steps aside. */}
      <style>{"body:has([data-trail-overlay]){background-color:transparent}"}</style>
      {off ? null : trail.map((item) => <Item key={item.id} item={item} onDone={done} />)}
    </div>
  );
}

export default ImageTrail;
