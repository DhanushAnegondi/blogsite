/**
 * The 404 card writes the requested path into Remarks (E05-REQ-18): upper-cased, every character outside A-Z, 0-9 and
 * ":.-/_" becomes one middle dot (the glyph tables hold nothing else), and a path over FOLD_MAX characters keeps its
 * head and its tail around a middle dot. The caption under the card prints the raw path, so nothing is lost.
 */
export const FOLD_MAX = 40;
const DOT = '\u00b7';

export function foldPath(path: string): string {
  const folded = Array.from(path.toUpperCase(), (c) => (/^[A-Z0-9:./_-]$/.test(c) ? c : DOT));
  if (folded.length <= FOLD_MAX) return folded.join('');
  const head = Math.ceil((FOLD_MAX - 1) / 2);
  const tail = FOLD_MAX - 1 - head;
  return [...folded.slice(0, head), DOT, ...folded.slice(folded.length - tail)].join('');
}
