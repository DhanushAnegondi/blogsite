// Stub (AD-17): E05 replaces this with the real sticker (WebP files from the sticker script, AD-9).
export type StickerId =
  | 'bloom'
  | 'click-go'
  | 'gogo'
  | 'hello'
  | 'move-it'
  | 'nice'
  | 'sweet'
  | 'wow'
  | 'yay'
  | 'zoom';

/** CSS widths the sticker script emits. */
export type StickerSize = 56 | 64 | 72 | 96 | 120 | 160 | 280;

export interface StickerProps {
  id: StickerId;
  size: StickerSize;
  /** Empty for decoration. */
  alt?: string;
  className?: string;
}

export default function Sticker(props: StickerProps): null {
  void props;
  return null;
}
