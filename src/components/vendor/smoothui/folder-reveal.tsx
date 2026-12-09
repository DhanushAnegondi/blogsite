// Source: https://smoothui.dev/r/folder-reveal.json | Licence: MIT (educlopez/smoothui) | Installed: 2026-12-06 | Local change: imports clsx (the project cn helper is gone: no tailwind-merge) (was @/lib/utils; the vitest suite has no @ alias); #66 restyle: click/tap/Enter/Space only (hover trigger, hover media query, focus/blur open, the five oklch skins, gradients, contact shadow and flap tilt removed); one `stock` painted flat with the object tokens; the series title on the tab in `text-ui`; `m` + `LazyMotion` (AD-7); a 400ms tween on EASE replaces the spring, 35ms start offsets kept and every card ends at DUR.reflow; Esc closes; the flap is a real button with the global focus ring; cards are 160x200 covers and the fan headroom is reserved inside the box (closed height = open height); under reduced motion the open fan shows at its final transforms at once (the demo hid it behind the flap).
"use client";

import type { Stock } from "../../../content/schema/series";
import { clsx } from "clsx";
import { DUR, EASE } from "../../../motion/tokens";
import { domAnimation, LazyMotion, m, useReducedMotion } from "motion/react";
import type { KeyboardEvent, ReactNode } from "react";
import { useId, useState } from "react";

export interface FolderRevealItem {
  content: ReactNode;
  id: string;
}

export interface FolderRevealProps {
  className?: string;
  items: FolderRevealItem[];
  /** Printed on the tab and the button's name. */
  label: string;
  stock: Stock;
}

// Literal record so Tailwind sees every class (INV-2).
const FILL: Record<Stock, string> = {
  orange: "bg-object-orange",
  lime: "bg-object-lime",
  cyan: "bg-object-cyan",
  mustard: "bg-object-mustard",
};

const CARD_W = 160;
const CARD_H = 200;
const FLAP_H = 188; // closed, the top cover (200 tall, resting on the box bottom) peeks 12px above it
const LIFT = 96; // how far the fan rises; the headroom is part of the box so nothing around it moves
const BOX_H = CARD_H + LIFT + 12;
const SPREAD = 56;
const ROTATION = 5;
const CLOSED_SCALE = 0.97;
const STAGGER = 0.035;
const DURATION = DUR.reflow / 1000;

const FolderReveal = ({ className, items, label, stock }: FolderRevealProps) => {
  const shouldReduceMotion = useReducedMotion();
  const [open, setOpen] = useState(false);
  const regionId = useId();
  const center = (items.length - 1) / 2;

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
    }
  };

  return (
    <LazyMotion features={domAnimation}>
      <div className={clsx("relative w-full max-w-[320px]", className)} style={{ height: BOX_H }}>
        <div
          aria-hidden="true"
          className={clsx("absolute inset-x-0 bottom-0 rounded-t-[4px] border-2 border-object-ink", FILL[stock])}
          data-folder-back
          style={{ height: FLAP_H + 16 }}
        />

        {/* Cards rest on the box bottom behind the flap; the first member is on top. */}
        <div
          aria-hidden={!open}
          className="pointer-events-none absolute inset-0 z-10"
          id={regionId}
        >
          {items.map((item, index) => {
            const offset = index - center;
            const delay = open ? index * STAGGER : 0;
            const pose = open
              ? { opacity: 1, rotate: offset * ROTATION, scale: 1, x: offset * SPREAD, y: -LIFT }
              : { opacity: index === 0 ? 1 : 0, rotate: 0, scale: CLOSED_SCALE, x: 0, y: 0 };
            const box = { height: CARD_H, marginLeft: -CARD_W / 2, width: CARD_W, zIndex: items.length - index };
            return (
              <m.div
                className="absolute bottom-0 left-1/2 origin-bottom"
                data-fan-card
                key={item.id}
                // Reduced motion paints the pose in the render itself: no tween, so the fan is there on the next frame.
                {...(shouldReduceMotion
                  ? { style: { ...box, ...pose } }
                  : { animate: pose, initial: false, style: box, transition: { delay, duration: DURATION - delay, ease: EASE } })}
              >
                {item.content}
              </m.div>
            );
          })}
        </div>

        <button
          aria-controls={regionId}
          aria-expanded={open}
          className={clsx(
            "absolute inset-x-0 bottom-0 z-20 cursor-pointer rounded-b-[4px] border-2 border-object-ink",
            FILL[stock]
          )}
          onClick={() => setOpen(!open)}
          onKeyDown={handleKeyDown}
          style={{ height: FLAP_H }}
          type="button"
        >
          <span
            className={clsx(
              "absolute -top-[26px] -left-[2px] block h-6 max-w-[60%] truncate rounded-t-[4px] border-2 border-b-0 border-object-ink px-3 text-left text-ui text-object-ink leading-5",
              FILL[stock]
            )}
          >
            {label}
          </span>
        </button>
      </div>
    </LazyMotion>
  );
};

export default FolderReveal;
