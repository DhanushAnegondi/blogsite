import QslCard from '../art/qsl/qsl-card';
import { stickerSrc, type StickerId } from '../art/sticker';
import type { Entry } from './thread';

const REACTIONS: StickerId[] = ['nice', 'yay', 'sweet', 'wow'];
const pad = (n: number) => String(n).padStart(2, '0');

// The slot under a message: the receipt stub shows at once with empty blanks, fills from the server's answer, and on a
// failure reads NOT LOGGED with the reason and a Try again that resends the same entry. No model text (OQ-4).
// The focus ring sits inside the slot (negative offset): the slot is as wide as the thread column, whose scroller would clip it.
export default function Response({ entry, onRetry }: { entry: Entry; onRetry: () => void }) {
  const at = new Date(entry.at);
  // The local day, not at.slice(0, 10): that is the UTC day.
  const date = `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
  const failed = entry.status === 'failed';
  // The reaction follows the minute of the server's heading ("YYYY-MM-DD HH:MM"), so it stays put across re-renders.
  // An answer without a heading leaves the blanks empty rather than handing the receipt a value it would reject.
  const heading = entry.saved?.heading || undefined;
  const minute = Number(heading?.slice(14, 16));
  const sticker = heading ? stickerSrc(REACTIONS[minute % 4], 56, 2) : undefined;

  return (
    <div role="status" tabIndex={-1} className="mt-3 flex w-full max-w-[560px] flex-col focus-visible:-outline-offset-2">
      <QslCard
        variant="receipt"
        date={date}
        rcvd={heading}
        words={entry.saved?.words}
        images={entry.saved?.images}
        failed={failed}
        sticker={sticker}
      />
      {failed && (
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-ui">
          <p>Not saved: {entry.reason}.</p>
          <button
            className="inline-flex h-11 cursor-pointer items-center rounded-row border border-hairline px-4 text-text hover:bg-gray-3"
            onClick={(event) => {
              // The button unmounts as the entry goes back to saving, so focus moves to the slot first.
              event.currentTarget.closest<HTMLElement>('[role=status]')?.focus();
              onRetry();
            }}
            type="button"
          >
            Try again
          </button>
        </div>
      )}
    </div>
  );
}
