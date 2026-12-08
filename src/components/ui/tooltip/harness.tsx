'use client';

// Test harness for tests/e2e/e01-tooltip.sh: the six controls of the skiper43 demo on our dock chrome, 44px targets.
// Mounted only by the dev-only route app/e2e-tooltip. Icons are plain inline SVG; the real set is #19's.
import type { ReactNode } from 'react';
import { TooltipButton, TooltipGroup } from './tooltip';

const Icon = ({ children }: { children: ReactNode }) => (
  <svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
    {children}
  </svg>
);

const CONTROLS: Array<{ label: string; shortcut?: string; icon: ReactNode }> = [
  { label: 'Comment', shortcut: 'C', icon: <path d="M2.5 3.5h11v7h-6l-3 2.5v-2.5h-2z" /> },
  { label: 'Inbox', icon: <path d="M2.5 9.5l1.5-6h8l1.5 6v3h-11zM2.5 9.5h3.5l1 1.5h2l1-1.5h3.5" /> },
  { label: 'Feature Flags', icon: <path d="M4 14V2.5M4 3h8l-2 2.5 2 2.5H4" /> },
  { label: 'Draft Mode', icon: <path d="M3 13l.7-3L11 2.7 13.3 5 6 12.3zM9.5 4.2l2.3 2.3" /> },
  { label: 'Share', icon: <path d="M8 10V2.5M5 5l3-3 3 3M3 8.5v5h10v-5" /> },
  { label: 'Menu', shortcut: 'Ctrl K', icon: <path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11" /> },
];

export function TooltipHarness() {
  return (
    <TooltipGroup>
      <div
        role="toolbar"
        aria-label="Tooltip test controls"
        className="flex w-fit items-center rounded-tray border border-dock-line bg-dock p-1"
      >
        {CONTROLS.map((c) => (
          <TooltipButton key={c.label} label={c.label} shortcut={c.shortcut}>
            <Icon>{c.icon}</Icon>
          </TooltipButton>
        ))}
      </div>
    </TooltipGroup>
  );
}
