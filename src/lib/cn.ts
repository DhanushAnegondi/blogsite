import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Our type roles (@theme --text-*) are font sizes and our radii (--radius-*) are custom names; without this
// tailwind-merge reads `text-ui` as a colour and drops it next to `text-text-secondary`, and keeps two radii.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      rounded: [{ rounded: ['cover', 'initial', 'chip', 'row', 'tile', 'dock-item', 'palette', 'tray'] }],
      'font-size': [
        {
          text: ['ui', 'meta', 'body', 'code', 'title', 'wordmark', 'wordmark-compact', 'row-initial', 'count-row', 'count-large', 'drop-cap'],
        },
      ],
    },
  },
});

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}
