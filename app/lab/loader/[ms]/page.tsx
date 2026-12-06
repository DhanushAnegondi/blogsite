import Link from 'next/link';
import { notFound } from 'next/navigation';

// Dev-only harness for tests/e2e/e05-loader.sh (#38): a page that answers after `ms` milliseconds, so the loader's
// 300ms gate, 180ms hold and exit can be timed on the server's clock. Like every /lab route it renders bare (no rail);
// the rail and top-bar checks run on the real routes. A production build answers 404 unless ENABLE_E2E_ROUTES=1,
// read per request.
export const dynamic = 'force-dynamic';

const DELAYS = [0, 50, 300];

export default async function LoaderLab({ params }: { params: Promise<{ ms: string }> }) {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  const ms = Number((await params).ms);
  if (!Number.isInteger(ms) || ms < 0 || ms > 5000) notFound();
  await new Promise((resolve) => setTimeout(resolve, ms));
  return (
    <main id="main" className="mx-auto w-full max-w-[560px] px-4 py-12 md:px-3">
      <h1 data-lab-delay={ms} className="text-title font-medium">
        Loader lab {ms}ms
      </h1>
      <ul className="mt-6 flex flex-col">
        {DELAYS.filter((d) => d !== ms).map((d) => (
          <li key={d}>
            <Link href={`/lab/loader/${d}`} prefetch={false} data-lab-link={d} className="inline-flex min-h-11 items-center underline underline-offset-4">
              Delay {d}ms
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
