// The site's mark: the bloom sticker at 32px (sourcetms.md 10.3: "a 32x32 mark, avatar or a single sticker crop"). The
// 64px file at 32px is sharp at 2x. Upright: the mark is the site's face, the only sticker without a tilt.
export const MARK_SRC = '/stickers/bloom-64@1x.webp';

/** `className` carries the mark's own offset (a transform), so the box it sits in stays where it is. */
export function Mark({ className = '' }: { className?: string }) {
  return <img data-mark src={MARK_SRC} width={32} height={32} alt="" decoding="async" className={`block size-8 max-w-none shrink-0 select-none ${className}`} draggable={false} />;
}
