// Stub (AD-17): E05 replaces this with the real cover art. Sizes are the AD-9 cover sizes (4:5).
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

export default function Cover({ variant, className }: CoverProps) {
  const { width, height } = COVER_SIZE[variant];
  return <div aria-hidden="true" className={`bg-gray-5 ${className ?? ''}`.trim()} style={{ width, height }} />;
}
