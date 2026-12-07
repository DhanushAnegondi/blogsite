// Source: https://raw.githubusercontent.com/Ashutoshx7/VengeanceUI/main/public/r/stagger-text.json | Licence: MIT (Ashutoshx7/VengeanceUI) | Installed: 2026-12-06 | modified 2026-12-06: server component, CSS keyframes instead of framer-motion/Motion, 8px rise on the site curve, no clip mask, static under reduced motion
import { Fragment, type CSSProperties } from 'react';

const RISE = 8; // px
const OFFSET = 20; // ms per word
const MAX_OFFSETS = 10; // words past the tenth start with the tenth

/*
 * Transform only: the words are in the server HTML at their final size and opacity, so the line is visible at first
 * paint with or without JavaScript and nothing shifts. 400ms is the site's --dur-reflow token.
 * A no-break space stays inside its word.
 * `backwards` fill holds each word 8px low until its offset.
 */
const CSS = `@keyframes stagger-rise{from{transform:translateY(${RISE}px)}to{transform:translateY(0)}}
[data-stagger]>span{display:inline-block;animation:stagger-rise var(--dur-reflow) var(--ease) backwards;animation-delay:calc(var(--i)*${OFFSET}ms)}
@media (prefers-reduced-motion:reduce){[data-stagger]>span{animation:none}}`;

export default function StaggerText({ children }: { children: string }) {
  const words = children.split(/[ \t\n\r\f]+/).filter(Boolean);
  return (
    <>
      <style href="stagger-text" precedence="default">
        {CSS}
      </style>
      <span data-stagger>
        {words.map((word, i) => (
          <Fragment key={i}>
            {i > 0 && ' '}
            <span style={{ '--i': Math.min(i, MAX_OFFSETS - 1) } as CSSProperties}>{word}</span>
          </Fragment>
        ))}
      </span>
    </>
  );
}
