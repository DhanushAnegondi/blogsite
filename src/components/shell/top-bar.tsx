// Stub: story 1.17 replaces this with the full top bar and its Menu sheet. Until then, under 1024px the bar holds the
// compact wordmark and Search (last, E01-REQ-40); nav and Theme arrive with the Menu.
import Link from 'next/link';
import { SearchButton } from './search-button';

export default function TopBar() {
  return (
    <header data-top-bar className="flex h-14 items-center justify-between px-4 md:px-6 lg:hidden">
      <Link href="/" data-wordmark className="inline-flex min-h-11 items-center rounded-sm font-display text-wordmark-compact text-gray-12">
        dhanush
      </Link>
      <SearchButton />
    </header>
  );
}
