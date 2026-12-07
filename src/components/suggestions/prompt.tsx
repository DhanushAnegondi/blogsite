'use client';

import { useState } from 'react';
import AIPromptInput from '../vendor/smoothui/ai-prompt-input';
import LiquidButton from '../vendor/vengenceui/liquid-button';

export type Draft = { text: string; images: File[] };

// Part A of issue 76: the text. Images (paste, drop, choose, thumbnails, errors) are part B, so `images` stays empty.
export default function Prompt({ onSubmit }: { onSubmit: (draft: Draft) => void }) {
  const [text, setText] = useState('');
  const canSubmit = text.trim() !== '';

  // One handler for Enter and the button: sends the draft and clears it in the same commit (E06-REQ-12).
  const submit = () => {
    if (!canSubmit) return;
    onSubmit({ text: text.trim(), images: [] });
    setText('');
  };

  return (
    <AIPromptInput
      aria-label="Suggestion"
      onSubmit={submit}
      onValueChange={setText}
      placeholder="Write a note to yourself"
      submit={
        <LiquidButton disabled={!canSubmit} onClick={submit}>
          Send
        </LiquidButton>
      }
      value={text}
    />
  );
}
