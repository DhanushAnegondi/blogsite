import { clsx, type ClassValue } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// Our type roles (@theme --text-* in app/globals.css) are font sizes; without this tailwind-merge reads
// `text-ui` as a colour and drops it next to `text-text-secondary`.
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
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
