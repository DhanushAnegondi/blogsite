import { notFound } from 'next/navigation';
import QslCard from '../../../src/components/art/qsl/qsl-card';

// Dev-only harness for tests/e2e/e05-qsl.sh (#35, #36): the QSL cards before any article page hosts them.
// A production build answers 404 unless ENABLE_E2E_ROUTES=1. Read per request, not at build time.
export const dynamic = 'force-dynamic';

const sticker = (id: string) => `/stickers/${id}-280@2x.webp`;

export default function QslLab() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  return (
    <main id="main" className="mx-auto flex w-full max-w-[620px] flex-col gap-16 px-4 py-12 md:px-3">
      <h1 className="sr-only">QSL lab</h1>
      <section data-lab="end" aria-label="End card">
        <QslCard variant="end" callLetters="SDE" member={1} of={3} date="2026-12-05" minutes={6} sticker={sticker('hello')} handle="System design for DE" remarks="Next: Idempotent loads" stock="orange" />
      </section>
      <section data-lab="end-last" aria-label="End card, last of a series">
        <QslCard variant="end" callLetters="DMA" member={4} of={4} date="2026-11-18" minutes={9} sticker={sticker('nice')} handle="Data modeling atlas" remarks="End of series" stock="lime" />
      </section>
      <section data-lab="end-long" aria-label="End card, long series and long remark">
        <QslCard variant="end" callLetters="STP" member={11} of={12} date="2026-10-02" minutes={14} sticker={sticker('move-it')} handle="Streaming platform from first principles" remarks="Next: exactly-once is a promise about state, not delivery" stock="cyan" />
      </section>
      <section data-lab="end-narrow" aria-label="End card at 288 pixels" style={{ width: 288 }}>
        <QslCard variant="end" callLetters="RSN" member={2} of={5} date="2026-09-21" minutes={3} sticker={sticker('wow')} handle="Research notes" remarks="Next: attention is cheap" stock="mustard" />
      </section>
    </main>
  );
}
