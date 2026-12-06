'use client';

// The first focusable element on every page (E01-REQ-32). Hidden until it takes focus, then a 44px chip top left that
// wears the site focus ring (globals.css). Activating it moves focus to <main>, not only the scroll position, so the
// next Tab lands on the page's own content. <main> is not focusable by itself, so it gets tabindex=-1 here.
import type { MouseEvent } from 'react';

function toMain(event: MouseEvent<HTMLAnchorElement>) {
  const main = document.getElementById('main');
  if (!main) return;
  event.preventDefault();
  if (!main.hasAttribute('tabindex')) main.setAttribute('tabindex', '-1');
  main.focus();
  main.scrollIntoView({ block: 'start' });
}

export function SkipLink() {
  return (
    <a
      href="#main"
      data-skip-link
      onClick={toMain}
      className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:inline-flex focus:h-11 focus:items-center focus:rounded-row focus:border focus:border-hairline focus:bg-gray-1 focus:px-4 focus:text-ui focus:text-gray-12"
    >
      Skip to content
    </a>
  );
}
