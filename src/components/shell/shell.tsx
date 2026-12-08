'use client';

// The site shell, mounted once in the root layout: skip link, rail (768px and up, the reference's switch) or top bar (under it), then the page and the footer.
// One tooltip group serves every icon-only control, and the press lens is mounted once (AD-7). Dev harness routes
// bring their own group and lens, so they render bare: a second mount would double every press.
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { PressLens } from '../ui/press-lens';
import { TooltipGroup } from '../ui/tooltip';
import Footer from './footer';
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
      {/* sourcetms.md 4: sidebar | content (1024 max) | aside, centred; the column widths are tokens in globals.css. Pages
          own their <main> and the shell owns the gutters: 20px on a phone, 40px and 112px of air above from 768. */}
      <div
        data-page
        className="md:mx-auto md:grid md:max-w-[calc(1408px+var(--sidebar-w))] md:grid-cols-[var(--sidebar-w)_minmax(0,1024px)_var(--aside-w)] md:justify-center"
      >
        <Rail items={nav} />
        <div className="min-w-0 px-5 pt-6 pb-16 md:px-10 md:pt-[112px] md:pb-[72px] [&>main:focus]:outline-none">{children}</div>
      </div>
      <Footer items={nav} />
      <PressLens />
    </TooltipGroup>
  );
}
