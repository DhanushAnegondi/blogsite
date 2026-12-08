// The site footer (sourcetms.md 5, footer row), rendered once by shell.tsx. Measured on the reference: no background of
// its own, `pt 84 pb 35` from 1024 (49 / 28 under), a 1px top rule, three columns from 1024 (identity | Pages | Elsewhere)
// on the page grid's left edge, one row under it (name left, copyright right). Links are 44px tall (the release floor).
// Elsewhere lists only links already in source.md; no new outward link joins it without a row there first.
import Link from 'next/link';
import { Mark } from './identity';
import type { NavItem } from './nav-items';

const ELSEWHERE = [
  { href: 'https://github.com/DhanushAnegondi/System-Design-DE', label: 'System Design DE' },
  { href: 'https://github.com/DhanushAnegondi/design_rules', label: 'design_rules' },
];

const LINK = 'flex min-h-11 min-w-11 items-center text-ui text-gray-12 hover:underline hover:underline-offset-4';
const LABEL = 'text-ui text-text-secondary';

export default function Footer({ items }: { items: NavItem[] }) {
  return (
    <footer data-footer className="pt-[49px] pb-7 lg:pt-[84px] lg:pb-[35px]">
      {/* The shell's page grid again, so the rule and the identity start where the rail's name does; the gutters are the reference footer's (17.5px phone, 35px right from md), not the page's 20 and 40. */}
      <div className="px-[17.5px] md:mx-auto md:grid md:max-w-[calc(1408px+var(--sidebar-w))] md:grid-cols-[var(--sidebar-w)_minmax(0,1024px)_var(--aside-w)] md:justify-center md:px-0">
        <div className="md:col-span-2 md:col-start-1 md:pr-[35px] md:pl-(--rail-pad)">
          <div className="border-t border-gray-4 pt-7 sm:pt-[42px]">
            <div className="hidden gap-y-[42px] lg:grid lg:grid-cols-[calc(var(--sidebar-w)-var(--rail-pad))_minmax(0,1fr)]">
              <div data-footer-identity className="flex flex-col gap-3.5 pr-7">
                <Mark />
                <div>
                  <p data-footer-name className="text-ident font-medium text-gray-12">
                    Dhanush Anegondi
                  </p>
                  <p className="text-ident text-text-secondary">Data engineering write-ups</p>
                </div>
              </div>
              <div className="grid grid-cols-[264.5px_264.5px] gap-x-7 px-[35px]">
                <div data-footer-pages className="flex flex-col">
                  <p data-footer-label className={`${LABEL} mb-[3.5px]`}>
                    Pages
                  </p>
                  {items.map((i) => (
                    <Link key={i.href} href={i.href} className={LINK}>
                      {i.label}
                    </Link>
                  ))}
                </div>
                <div data-footer-elsewhere className="flex flex-col">
                  <p className={`${LABEL} mb-[3.5px]`}>Elsewhere</p>
                  {ELSEWHERE.map((e) => (
                    <a key={e.href} href={e.href} target="_blank" rel="noopener noreferrer" className={LINK}>
                      {e.label}
                    </a>
                  ))}
                </div>
              </div>
            </div>
            <div data-footer-copy-row className="flex items-center justify-between gap-3.5 text-ui text-text-secondary lg:mt-14">
              <span className="lg:hidden">Dhanush Anegondi</span>
              <span className="lg:hidden">© 2026</span>
              <span data-footer-copy className="hidden text-meta lg:block">
                © 2026 Dhanush Anegondi
              </span>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}
