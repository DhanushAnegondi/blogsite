// Stub (issue 74): issue 77 replaces the body; the types and props are the contract issues 77 and 78 share.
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

export default function Thread({ entries, onRetry }: { entries: Entry[]; onRetry: (id: string) => void }) {
  void entries;
  void onRetry;
  return null;
}
