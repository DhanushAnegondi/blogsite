import ImageTrailMount from '../../src/components/art/image-trail-mount';
import { PROSE } from '../../src/components/prose';

export const metadata = { title: 'Design' };

// How this blog is designed, written to docs/references/article-style.md and set on the article type of
// sourcetms.md 7 (issue 177). The one page with the image trail (user order 2026-12-06): it spawns over the empty stage and
// the page margins only, never over text (image-trail-logic.ts stop zones). No <article> wrapper: an article is a stop
// zone, and the stage must be bare page.
const SOURCES = [
  { href: 'https://sourcetms.com/', title: 'sourcetms.com', by: 'Thomas Schlossmacher', when: 'read Dec 6, 2026' },
  { href: 'https://rsms.me/inter/', title: 'Inter', by: 'Rasmus Andersson', when: 'SIL Open Font License 1.1' },
];

export default function Design() {
  return (
    <main id="main" className="w-full">
      <div className={PROSE}>
        <h1 className="text-h1-phone text-balance text-gray-12 md:text-h1">
          Body and heading sizes here sit between 14 and 18px on a laptop. Only this page moves.
        </h1>
        <div className="mt-[10.5px] flex items-center gap-[7px] text-ui text-gray-11 tabular-nums">
          <time dateTime="2026-12-06">Dec 6, 2026</time>
          <span aria-hidden="true">·</span>
          <span>2 min read</span>
        </div>
        <p className="mt-9 text-lead text-gray-12">
          This blog uses one typeface at a handful of sizes, and the sticker trail runs on this page and nowhere else. Every
          other page keeps the normal cursor, so the writing is what you look at.
        </p>
        <p>
          I set the type on December 6, 2026, measuring{' '}
          <a href="https://sourcetms.com/" target="_blank" rel="noopener noreferrer">
            sourcetms.com
          </a>{' '}
          element by element after my first version looked loud beside it: a blackletter wordmark, 30px numerals in the
          same face and a 22px preview title.
        </p>
        <p>The trail used to follow the pointer on the index and the 404. Now it lives in the box below:</p>
        <div data-trail-stage aria-hidden="true" className="mt-7 h-60 rounded-tile border border-hairline" />
        <p data-trail-caption className="mt-[10.5px] text-small text-text-secondary">
          Move a mouse across the box. One sticker per 80px of travel, three on screen at most, each held for 400ms and
          then faded over 400ms. It stays off on touch screens, below 1200px and with reduced motion.
        </p>

        <h2>One typeface, and weight carries the headings</h2>
        <p>Inter is the only typeface on the site.</p>
        <p>
          Chrome text is 14px on a 21px line. Inside an article, section headings are 16px at weight 600, a pixel smaller
          than the 17px body, and they stand out through weight and the 24px of space above them. The title is 18px. On a
          phone the scale steps up: titles go to 27px and list rows to 16px.
        </p>

        <h2>Spacing on a 3.5px grid, targets that fit the hand</h2>
        <p>The root font size is 14px, so spacing comes in steps of 3.5px.</p>
        <p>
          Rows have 10.5px of padding at the sides, the list starts 42px under its heading and paragraphs sit 24px apart. On a
          laptop the menu links are 28px apart and the index rows 37px, like the reference, and the whole row is the click
          target. On a phone every link and button is at least 44px tall.
        </p>

        <h2>Grey chrome, colour only on objects</h2>
        <p>The chrome uses twelve steps of grey.</p>
        <p>
          Colour shows up on objects: the die-cut stickers, the covers and the QSL cards. Selected text is the one
          exception and paints in marker yellow.
        </p>

        <h2>Motion stays out of the way of reading</h2>
        <p>One easing curve and three durations run every transition.</p>
        <p>
          Colour changes take 150ms, the row highlight slides in 180ms and layout moves take 400ms, all on the same curve.
          With reduced motion turned on, all three drop to zero.
        </p>

        <h2>The one I&apos;m not sure about yet</h2>
        <p>
          The phone rows are 44px, taller than the reference&apos;s. I&apos;m keeping them for thumbs and unsteady hands,
          and I&apos;ll look again once the list passes twenty posts.
        </p>
        <p>If you read this on a phone, does the index feel too tall?</p>

        <h2>Sources</h2>
        {/* Under 768 a short title (Inter) is under 44px wide, so the link keeps min-w-11 here; article repo names never need it. */}
        <ul className="mt-[21px] flex list-none flex-col gap-[8.75px] p-0 text-[15px] leading-[20.6px]">
          {SOURCES.map((s) => (
            <li key={s.href} className="mt-0! flex flex-wrap items-center gap-x-2 max-md:min-h-11">
              <a href={s.href} target="_blank" rel="noopener noreferrer" data-source-link className="relative -my-[4.375px] inline-flex items-center py-[4.375px] max-md:my-0 max-md:min-h-11 max-md:min-w-11 max-md:py-0">
                {s.title}
              </a>
              <span className="text-text-secondary tabular-nums">
                {s.by} · {s.when}
              </span>
            </li>
          ))}
        </ul>
      </div>
      <ImageTrailMount />
    </main>
  );
}
