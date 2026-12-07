import EmptyState from '../art/empty-state';
import AIConversation from '../vendor/smoothui/ai-conversation';
import AIMessage from '../vendor/smoothui/ai-message';
import Response from './response';

// Saved is the API's ok body minus `ok` (issue 75).
export type Saved = { heading: string; words: number; images: number };
export type Entry = {
  id: string;
  text: string;
  files: File[];
  thumbs: string[];
  at: string; // ISO time of the submit
  status: 'saving' | 'saved' | 'failed';
  saved?: Saved;
  reason?: string;
};

// One log for the session's notes, newest last. The hello empty state stands where the first note will be. A status
// change re-follows the bottom while the reader is there; a new entry pins to it even if they had scrolled up.
export default function Thread({ entries, onRetry }: { entries: Entry[]; onRetry: (id: string) => void }) {
  return (
    <div aria-label="Suggestions sent this session" aria-live="polite" role="log">
      <AIConversation
        className="max-h-[min(60vh,560px)]"
        contentKey={entries.map((entry) => entry.status).join()}
        pinKey={entries.length}
      >
        {/* One stable child, so the conversation's resize observer keeps watching it as entries arrive. */}
        {/* pb-6 holds the 24px rise inside the list, so a short thread never flashes a scrollbar. */}
        <div className="flex flex-col gap-4 pb-6">
          {entries.length === 0 ? (
            <EmptyState kind="thread" />
          ) : (
            entries.map((entry) => (
              // tabIndex -1: "Jump to latest" moves focus here once the pill it was on unmounts.
              <div data-entry data-status={entry.status} key={entry.id} tabIndex={-1}>
                <AIMessage at={entry.at} copyText={entry.text || undefined} from="user">
                  {entry.text && <p className="whitespace-pre-wrap wrap-anywhere">{entry.text}</p>}
                  {entry.thumbs.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {entry.thumbs.map((src, i) => (
                        <img alt={`Attached image ${i + 1}`} className="size-[56px] rounded-row object-cover" key={src} src={src} />
                      ))}
                    </div>
                  )}
                </AIMessage>
                <Response entry={entry} onRetry={() => onRetry(entry.id)} />
              </div>
            ))
          )}
        </div>
      </AIConversation>
    </div>
  );
}
