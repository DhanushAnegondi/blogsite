'use client';

// The theme control (E01-REQ-12, AD-14). It reads and sets `data-theme` on <html> (the layout script's mechanism, set
// before first paint, so there is no flash) and writes localStorage['theme'], the key that script reads. It never
// reads storage itself. Must sit inside a <TooltipGroup> (the rail mounts one). The `theme` icon shows the current
// theme; the button is created once and its state animates in place.
import { useSyncExternalStore } from 'react';
import { IconButton } from '../ui/icons';
import { useTooltip } from '../ui/tooltip';
import { THEME_KEY, nextTheme, readTheme, type Theme } from './theme-logic';

const LABEL = 'Dark mode';

const subscribe = (notify: () => void) => {
  const watch = new MutationObserver(notify);
  watch.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => watch.disconnect();
};
const current = () => readTheme(document.documentElement.dataset.theme);
const onServer = () => null;

function flip(shown: Theme) {
  const root = document.documentElement;
  const next = nextTheme(readTheme(root.dataset.theme) ?? shown);
  root.dataset.theme = next;
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch {
    // Blocked storage: the switch still works for this page view.
  }
}

function ThemeButton({ theme, className }: { theme: Theme; className?: string }) {
  const { ref, 'aria-label': _label, ...tooltip } = useTooltip({ label: LABEL });
  return (
    <span ref={ref} className="inline-flex">
      <IconButton
        {...tooltip}
        icon="theme"
        label={LABEL}
        state={theme}
        aria-pressed={theme === 'dark'}
        data-press
        data-theme-toggle
        // The press lens owns the 0.97 scale; the icon button's CSS :active scale would stack on it.
        className={`active:scale-100 ${className ?? ''}`}
        onClick={() => flip(theme)}
      />
    </span>
  );
}

export function ThemeToggle({ className }: { className?: string }) {
  const theme = useSyncExternalStore(subscribe, current, onServer);
  // The server cannot know the theme: hold the 44px slot until the real value is read, so the icon never swaps.
  if (!theme) return <span aria-hidden="true" className="inline-block size-11" />;
  return <ThemeButton theme={theme} className={className} />;
}
