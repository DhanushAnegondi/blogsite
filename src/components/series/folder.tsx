'use client';

import type { Stock } from '../../content/schema/series';
import Cover from '../art/cover';
import FolderReveal from '../vendor/smoothui/folder-reveal';

/**
 * The series as a flat folder in its stock with the title on the tab. Activating it fans the first 3 member covers; a
 * planned member is a blank dashed cover. `covers` lists every member in order (`slug` null for a planned one); the member
 * list below carries the content whether the folder is open or not.
 */
export default function Folder({ title, stock, covers }: { title: string; stock: Stock; covers: Array<{ slug: string | null; title: string }> }) {
  if (covers.length === 0) return null;
  return (
    <div data-folder className="mt-[42px]">
      <FolderReveal
        label={title}
        stock={stock}
        items={covers.slice(0, 3).map((c, i) => ({
          id: `${i}`,
          content: c.slug ? (
            <Cover slug={c.slug} title={c.title} variant="folder" />
          ) : (
            <div role="img" aria-label={`${c.title}, planned`} className="h-[200px] w-[160px] rounded-cover border-2 border-dashed border-in-progress bg-gray-2" />
          ),
        }))}
      />
    </div>
  );
}
