// Cleaned stickers from the sticker script (AD-9): public/stickers/<id>-<css>@1x|2x.webp, one file pair per display size.
// The ids live in the content schema (the cover script runs under plain node, which cannot load this .tsx); a type
// import is erased, so zod stays out of the client bundle.
import type { StickerId } from '../../content/schema/article';
export type { StickerId };

/** CSS widths the sticker script emits. */
export type StickerSize = 56 | 64 | 72 | 96 | 120 | 160 | 280;

export interface StickerProps {
  id: StickerId;
  size: StickerSize;
  /** Empty for decoration. */
  alt?: string;
  className?: string;
}

/**
 * Fixed rotation per placement, in degrees, from -10 to 10 and never 0 (EXPERIENCE.md#stickers). Each display size
 * belongs to one placement (56 reaction, 64 loader, 72 preview corner, 96 trail, 120 empty state, 160 no-signal,
 * 280 QSL cartoon), so the size picks the tilt. It is the `rotate` property, so a caller that moves the sticker with
 * `transform` keeps the tilt.
 */
export const STICKER_TILT: Record<StickerSize, number> = {
  56: 8,
  64: -7,
  72: 9,
  96: -8,
  120: -6,
  160: 5,
  280: -4,
};

/** The file for one sticker at one display size and pixel density. */
export const stickerSrc = (id: StickerId, size: number, density: 1 | 2 = 1) => `/stickers/${id}-${size}@${density}x.webp`;

/**
 * A square, pre-sized, decorative image. No shadow: the cream die-cut border is the edge (taste.md). `max-w-none`:
 * preflight's `max-width: 100%` would shrink it inside a shrink-to-fit parent, breaking the size.
 */
export default function Sticker({ id, size, alt = '', className }: StickerProps) {
  const file = (density: 1 | 2) => stickerSrc(id, size, density);
  return (
    <img
      src={file(1)}
      srcSet={`${file(1)} 1x, ${file(2)} 2x`}
      width={size}
      height={size}
      alt={alt}
      loading="lazy"
      decoding="async"
      draggable={false}
      style={{ rotate: `${STICKER_TILT[size]}deg` }}
      className={`block max-w-none shrink-0 select-none ${className ?? ''}`.trim()}
    />
  );
}
