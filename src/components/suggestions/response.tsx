import type { Entry } from './thread';

// Stub (issue 77): issue 78 renders the receipt, the reaction and Try again here.
export default function Response({ entry, onRetry }: { entry: Entry; onRetry: () => void }) {
  void entry;
  void onRetry;
  return null;
}
