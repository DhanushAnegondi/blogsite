// Covers from the cover script (AD-9): public/covers/<slug>@1x.webp (280x350) and @2x.webp (560x700), 4:5.
export type CoverVariant = 'preview' | 'header' | 'phone' | 'folder';

export interface CoverProps {
  slug: string;
  title: string;
  variant: CoverVariant;
  /** True for the first index row on the wide tier (fetchpriority high). */
  priority?: boolean;
  className?: string;
}

const COVER_SIZE: Record<CoverVariant, { width: number; height: number }> = {
  preview: { width: 280, height: 350 },
  header: { width: 180, height: 225 },
  phone: { width: 96, height: 120 },
  folder: { width: 160, height: 200 },
};

/**
 * The box has its final size before the image arrives (CLS 0) and a gray ground, so a cover that is not there yet
 * (or fails) leaves a quiet card, not a broken-image icon: a broken `img` paints its `::after`, which covers the icon with
 * the same gray; a loaded one paints no pseudo-elements. The `img` has an empty alt and the box carries the label
 * (`role="img"`, EXPERIENCE.md#accessibility). The 4px corners are CSS; the file is a plain rectangle.
 */
export default function Cover({ slug, title, variant, priority, className }: CoverProps) {
  const { width, height } = COVER_SIZE[variant];
  const file = (density: 1 | 2) => `/covers/${slug}@${density}x.webp`;
  return (
    <div
      role="img"
      aria-label={`Cover for ${title}`}
      className={`overflow-hidden rounded-cover bg-gray-5 ${className ?? ''}`.trim()}
      style={{ width, height }}
    >
      <img
        src={file(1)}
        srcSet={`${file(1)} 1x, ${file(2)} 2x`}
        width={width}
        height={height}
        alt=""
        decoding="async"
        loading={priority ? undefined : 'lazy'}
        fetchPriority={priority ? 'high' : undefined}
        className="relative block after:absolute after:inset-0 after:bg-gray-5"
      />
    </div>
  );
}
