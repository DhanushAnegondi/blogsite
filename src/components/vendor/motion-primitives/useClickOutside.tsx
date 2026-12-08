// Source: https://motion-primitives.com/c/toolbar-dynamic.json (registry file hooks/useClickOutside.tsx) | Licence: MIT (ibelick/motion-primitives) | Installed: 2026-12-06 | Local change: ref type is RefObject<T | null> (React 19 useRef type); vendored here because toolbar-dynamic.tsx imports it.
import { RefObject, useEffect } from 'react';

function useClickOutside<T extends HTMLElement>(
  ref: RefObject<T | null>,
  handler: (event: MouseEvent | TouchEvent) => void
): void {
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent | TouchEvent) => {
      if (!ref || !ref.current || ref.current.contains(event.target as Node)) {
        return;
      }

      handler(event);
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [ref, handler]);
}

export default useClickOutside;
