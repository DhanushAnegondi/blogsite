import { notFound } from 'next/navigation';
import Cover, { type CoverVariant } from '../../../src/components/art/cover';
import EmptyState from '../../../src/components/art/empty-state';
import Sticker, { type StickerSize } from '../../../src/components/art/sticker';

// Dev-only harness for tests/e2e/e05-art.sh (#34): the art components before any real page hosts them. One state per
// URL (`?state=search|series|thread|covers|sizes`), so "at most one sticker at rest" can be counted per view.
// A production build answers 404 unless ENABLE_E2E_ROUTES=1. Read per request, not at build time.
export const dynamic = 'force-dynamic';

const COVERS: CoverVariant[] = ['preview', 'header', 'phone', 'folder'];
const SIZES: StickerSize[] = [56, 64, 72, 96, 120, 160, 280];

export default async function ArtLab({ searchParams }: { searchParams: Promise<{ state?: string }> }) {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  const { state = 'search' } = await searchParams;
  return (
    <main id="main" className="mx-auto w-full max-w-[560px] px-4 py-12 md:px-3">
      <h1 className="sr-only">Art lab</h1>
      <section data-lab={state} aria-label={`Art lab: ${state}`}>
        {state === 'search' && <EmptyState kind="search" query="spectral gaps" />}
        {state === 'series' && <EmptyState kind="series" planned={3} />}
        {state === 'thread' && <EmptyState kind="thread" />}
        {state === 'covers' && (
          <div className="flex flex-wrap items-start gap-4">
            {COVERS.map((v) => (
              <div key={v} data-cover-variant={v}>
                <Cover slug="lab-cover" title="A lab cover" variant={v} priority={v === 'preview'} />
              </div>
            ))}
            {/* No cover files are committed before E07, so one cover resolves (the browser folds `..`) to a committed sticker pair: a loaded image must not be hidden by the broken-image cover. */}
            <div data-cover-loaded>
              <Cover slug="../stickers/zoom-280" title="A loaded cover" variant="folder" />
            </div>
          </div>
        )}
        {state === 'sizes' && (
          <div className="flex flex-wrap items-end gap-6">
            {SIZES.map((s) => (
              <Sticker key={s} id="zoom" size={s} />
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
