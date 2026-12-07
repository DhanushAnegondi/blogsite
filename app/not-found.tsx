import NotFoundCard from './not-found-card';

// E05-REQ-07: any route that matches no page answers HTTP 404 (Next sets the status for not-found) with the lilac
// "no signal" QSL card, then the reference's 404 text (sourcetms.md 9, issue 177): a 14px h1, one muted line with the path, an
// "Elsewhere" list and the search hint. No image trail: it lives on /design only (user order 2026-12-06).
export const metadata = { title: 'No signal' };

export default function NotFound() {
  return (
    <main id="main" className="w-full">
      <NotFoundCard />
    </main>
  );
}
