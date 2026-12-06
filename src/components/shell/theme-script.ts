import { readTheme } from './theme-logic';

// AD-14: the only reader of localStorage['theme']. app/layout.tsx inlines it in <head>, before first paint, so there is
// no flash and no CLS. A stored light|dark wins; anything else (empty, junk, blocked storage) follows prefers-color-scheme.
export const THEME_SCRIPT =
  'var t;try{t=localStorage.getItem("theme")}catch(e){}if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.dataset.theme=t;';

/**
 * For the error shells (app/error.tsx, app/global-error.tsx). On a hard load Next serves the `__next_error__` shell
 * without the root layout, so the head script above never ran, and React does not run a script it renders on the client.
 * Runs the same script once when <html> carries no theme yet, so the reader's stored choice holds. The first paint of
 * that shell still follows the OS (color-scheme: light dark); this lands the stored theme as soon as the page hydrates.
 */
export function applyStoredTheme(): void {
  if (readTheme(document.documentElement.dataset.theme)) return;
  new Function(THEME_SCRIPT)();
}
