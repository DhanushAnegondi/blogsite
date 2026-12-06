import { cn } from '../../lib/cn';
import Sticker, { type StickerId } from './sticker';

export type EmptyKind = 'search' | 'series' | 'thread';

export interface EmptyStateProps {
  kind: EmptyKind;
  /** search: what the reader typed. */
  query?: string;
  /** series: how many members are planned. */
  planned?: number;
  className?: string;
}

// EXPERIENCE.md#state-patterns: one fixed sticker per state at 120px.
const STICKER: Record<EmptyKind, StickerId> = { search: 'zoom', series: 'bloom', thread: 'hello' };

function line({ kind, query, planned }: EmptyStateProps): string {
  if (kind === 'search') return `Nothing matches "${query ?? ''}". Try a series name or one word from a title.`;
  if (kind === 'series') return planned === undefined ? 'Nothing published here yet.' : `Nothing published here yet. ${planned} planned.`;
  return 'Nothing logged yet. Write what you want to change.';
}

/**
 * One sticker and one line, side by side in row type, so the state reads as the list itself and nothing jumps when
 * content arrives (EXPERIENCE.md#state-patterns). The text sits 8px from the sticker (proximity). The sticker is
 * decorative: the line carries the meaning.
 */
export default function EmptyState(props: EmptyStateProps) {
  const { kind, className } = props;
  return (
    <div data-empty={kind} className={cn('flex items-center gap-2', className)}>
      <Sticker id={STICKER[kind]} size={120} />
      <p className="text-ui text-gray-11">{line(props)}</p>
    </div>
  );
}
