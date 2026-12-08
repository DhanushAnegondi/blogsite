// Palette open bus (AD-17): the rail and top bar call openPalette(); E03's palette subscribes.
type Listener = () => void;

const listeners = new Set<Listener>();

export function openPalette(): void {
  for (const listener of [...listeners]) listener();
}

export function onPaletteOpen(cb: Listener): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}
