'use client';

import Prompt from './prompt';
import Thread from './thread';

// Stub (issue 74): issue 77 replaces it with the state that wires the prompt to the thread.
export default function SuggestionsClient() {
  return (
    <div className="mt-[42px]">
      <Prompt onSubmit={() => {}} />
      <Thread entries={[]} onRetry={() => {}} />
    </div>
  );
}
