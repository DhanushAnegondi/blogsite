'use client';
// E02-REQ-25: copies the selected step as written. It reads the panel's textContent (D5), not innerText, which is
// empty for a visibility:hidden panel. A refused write says so in the live region instead of failing silently.
import { useEffect, useState } from 'react';
import { IconButton } from '../ui/icons';

const COPIED_MS = 1400; // EXPERIENCE#17

export function CopyButton({ selected }: { selected: number }) {
  const [copied, setCopied] = useState(false);
  const [status, setStatus] = useState('');

  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), COPIED_MS);
    return () => clearTimeout(timer);
  }, [copied]);

  return (
    <>
      <IconButton
        icon="copy"
        state={copied ? 'copied' : 'idle'}
        label={copied ? 'Copied' : 'Copy code'}
        className="ml-auto"
        onClick={async (e) => {
          const panel = e.currentTarget.closest('[data-code-morph]')?.querySelector(`[data-step="${selected}"]`);
          try {
            await navigator.clipboard.writeText(panel?.textContent ?? '');
            setCopied(true);
            setStatus('Copied');
          } catch {
            setStatus('Copy failed');
          }
        }}
      />
      <span role="status" className="sr-only">
        {status}
      </span>
    </>
  );
}
