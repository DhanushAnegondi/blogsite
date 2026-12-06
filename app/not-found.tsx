import ImageTrailMount from '../src/components/art/image-trail-mount';
import NotFoundCard from './not-found-card';

// E05-REQ-07: any route that matches no page answers HTTP 404 (Next sets the status for not-found) with the lilac
// "no signal" QSL card, one line, a way back and the search hint. The card is the whole message, so the h1 is for
// screen readers only. The trail runs here as on the index (EXPERIENCE.md Image trail: `/` and 404, fine pointer).
export const metadata = { title: 'No signal' };

export default function NotFound() {
  return (
    <main id="main" className="mx-auto w-full max-w-[560px] px-4 py-12 md:px-3">
      <h1 className="sr-only">Page not found</h1>
      <NotFoundCard />
      <ImageTrailMount />
    </main>
  );
}
