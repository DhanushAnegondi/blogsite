/** Focus trap for the open menu sheet: the index to focus to keep Tab inside the loop, or null to let the browser move it.
 *  `index` is the focused control's place in the loop (-1 when focus is outside it). */
export function wrapTab(index: number, count: number, shift: boolean): number | null {
  if (count === 0) return null;
  if (index === -1) return shift ? count - 1 : 0;
  if (!shift && index === count - 1) return 0;
  if (shift && index === 0) return count - 1;
  return null;
}
