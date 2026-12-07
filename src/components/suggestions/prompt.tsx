'use client';

import { type ClipboardEvent, type DragEvent, useEffect, useRef, useState } from 'react';
import AIPromptInput from '../vendor/smoothui/ai-prompt-input';
import LiquidButton from '../vendor/vengenceui/liquid-button';

export type Draft = { text: string; images: File[] };

type Image = { id: string; file: File; thumb: string };

const TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
const MAX_BYTES = 5 * 1024 * 1024;
const MAX_IMAGES = 4;

// The composer: text and up to four images (typed, pasted, dropped or chosen). A refused image says why under the input
// and never touches the text.
export default function Prompt({ onSubmit }: { onSubmit: (draft: Draft) => void }) {
  const [text, setText] = useState('');
  const [images, setImages] = useState<Image[]>([]);
  const [error, setError] = useState('');
  const fileInput = useRef<HTMLInputElement>(null);
  const live = useRef(images);
  const canSubmit = text.trim() !== '' || images.length > 0;

  // The thumbnails' object URLs are ours to free: on remove, on submit, and when the composer goes away.
  useEffect(() => {
    live.current = images;
  });
  useEffect(() => () => live.current.forEach((image) => URL.revokeObjectURL(image.thumb)), []);

  const accept = (files: File[]) => {
    const added: Image[] = [];
    let refusal = '';
    for (const file of files) {
      if (images.length + added.length >= MAX_IMAGES) refusal ||= 'Not saved: attach at most 4 images.';
      else if (!TYPES.includes(file.type)) refusal ||= 'Not saved: the image is not a PNG, JPEG, WebP or GIF.';
      else if (file.size > MAX_BYTES) refusal ||= 'Not saved: the image is over 5 MB.';
      else added.push({ id: crypto.randomUUID(), file, thumb: URL.createObjectURL(file) });
    }
    setImages([...images, ...added]);
    setError(refusal);
  };

  const remove = (id: string) => {
    const gone = images.find((image) => image.id === id);
    if (gone) URL.revokeObjectURL(gone.thumb);
    setImages(images.filter((image) => image.id !== id));
  };

  // One handler for Enter and the button: sends the draft and clears it in the same commit (E06-REQ-12).
  const submit = () => {
    if (!canSubmit) return;
    onSubmit({ text: text.trim(), images: images.map((image) => image.file) });
    images.forEach((image) => URL.revokeObjectURL(image.thumb));
    setText('');
    setImages([]);
    setError('');
  };

  // Pasted text still lands in the textarea by the browser's own default; only the files are ours.
  const paste = (event: ClipboardEvent) => {
    if (event.clipboardData.files.length > 0) accept([...event.clipboardData.files]);
  };
  const dragOver = (event: DragEvent) => {
    if (event.dataTransfer.types.includes('Files')) event.preventDefault();
  };
  const drop = (event: DragEvent) => {
    if (event.dataTransfer.files.length === 0) return;
    event.preventDefault();
    accept([...event.dataTransfer.files]);
  };

  return (
    <div onDragOver={dragOver} onDrop={drop} onPaste={paste}>
      <AIPromptInput
        aria-label="Suggestion"
        attachments={images.map((image) => ({ id: image.id, name: image.file.name, thumb: image.thumb }))}
        onAttach={() => fileInput.current?.click()}
        onRemove={remove}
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
      <p className={error ? 'mt-2 text-small text-text-secondary' : 'text-small'} role="status">
        {error}
      </p>
      <input
        accept={TYPES.join(',')}
        hidden
        multiple
        onChange={(event) => {
          accept([...(event.target.files ?? [])]);
          event.target.value = ''; // the same file can be chosen again
        }}
        ref={fileInput}
        type="file"
      />
    </div>
  );
}
