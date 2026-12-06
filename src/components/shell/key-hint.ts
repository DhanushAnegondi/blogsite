/** The palette shortcut as the search button prints it: the command symbol on Apple platforms, Ctrl elsewhere. */
export function keyHint(platform: string): string {
  return /mac|iphone|ipad|ipod/i.test(platform) ? '\u2318 K' : 'Ctrl K';
}
