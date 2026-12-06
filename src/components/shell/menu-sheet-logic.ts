/** The sheet's state: the route it was opened on and whether it is open. */
export type SheetState = { path: string; open: boolean };

/** The sheet belongs to the route it was opened on. On any other route it is closed and forgets the old one, so Back
 *  then Forward to that route never finds it open again (a reader never gets an overlay they did not open). */
export function sheetOn(state: SheetState, pathname: string): SheetState {
  return state.path === pathname ? state : { path: pathname, open: false };
}

/** Focus trap for the open menu sheet: the index to focus to keep Tab inside the loop, or null to let the browser move it.
 *  `index` is the focused control's place in the loop (-1 when focus is outside it). */
export function wrapTab(index: number, count: number, shift: boolean): number | null {
  if (count === 0) return null;
  if (index === -1) return shift ? count - 1 : 0;
  if (!shift && index === count - 1) return 0;
  if (shift && index === 0) return count - 1;
  return null;
}
