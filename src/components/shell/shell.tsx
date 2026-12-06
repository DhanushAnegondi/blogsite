'use client';

// The site shell, mounted once in the root layout: skip link, rail (1024px and up) or top bar (under it), then the page.
// One tooltip group serves every icon-only control, and the press lens is mounted once (AD-7). Dev harness routes
// bring their own group and lens, so they render bare: a second mount would double every press.
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { PressLens } from '../ui/press-lens';
import { TooltipGroup } from '../ui/tooltip';
import type { NavItem } from './nav-items';
import Rail from './rail';
import { SkipLink } from './skip-link';
import TopBar from './top-bar';

const HARNESS = ['/lab', '/e2e-tooltip', '/icons-lab'];
const isHarness = (path: string) => HARNESS.some((p) => path === p || path.startsWith(`${p}/`));

export default function Shell({ nav, children }: { nav: NavItem[]; children: ReactNode }) {
  const bare = isHarness(usePathname());
  if (bare) {
    return (
      <>
        <SkipLink />
        {children}
      </>
    );
  }
  return (
    <TooltipGroup>
      <SkipLink />
      <TopBar items={nav} />
      {/* 24px margins; rail 220, gap 40, then the page. A page's own <main> sits at the column's left edge. */}
      <div data-page className="mx-auto lg:grid lg:max-w-[1280px] lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-x-10 lg:px-6">
        <Rail items={nav} />
        <div className="min-w-0 lg:[&>main]:mx-0 [&>main:focus]:outline-none">{children}</div>
      </div>
      <PressLens />
    </TooltipGroup>
  );
}
