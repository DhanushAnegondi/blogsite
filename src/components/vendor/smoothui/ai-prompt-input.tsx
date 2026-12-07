// Source: https://smoothui.dev/r/ai-prompt-input.json | Licence: MIT (educlopez/smoothui) | Installed: 2026-12-07 | Local change: restyled in issue 76 per docs/components/ai-prompt-input.md "Changes our design needs": no model (AIState, stop, the send/stop control, the character counter and motion/react are gone); the draft is always controlled; the textarea grows to 6 text rows (cap = 6 line heights plus its padding) then scrolls, the growth is one 180ms tween on EASE through the lazy animate loader and a jump under reduced motion; Enter calls onSubmit (not while composing), Shift+Enter adds a line; the toolbar's right slot renders the `submit` node (the Liquid button) and the left slot the children; chrome is the --g* tokens, hairline border, 12px radius, the focus ring on the box when the textarea has keyboard focus, text-field-phone under 768px; the attachment chips are part B of issue 76
'use client';

import { clsx } from 'clsx';
import type { AnimationPlaybackControls } from 'motion';
import { type KeyboardEvent, type ReactNode, useLayoutEffect, useRef } from 'react';
import { loadedAnimate, preloadMotion } from '../../../motion/load-animate';
import { prefersReducedMotion } from '../../../motion/reduced';
import { DUR, EASE } from '../../../motion/tokens';

const MAX_ROWS = 6;

export interface AIPromptInputProps {
  'aria-label'?: string;
  /** Extra controls on the left of the toolbar. */
  children?: ReactNode;
  className?: string;
  /** Enter, unless Shift is held or an IME is composing. The caller decides whether the draft may be sent. */
  onSubmit?: () => void;
  onValueChange: (value: string) => void;
  placeholder?: string;
  /** The right slot of the toolbar: the one submit control. */
  submit?: ReactNode;
  value: string;
}

/**
 * The prompt composer. The textarea is measured from its own scroll height, so the page never reflows mid-keystroke.
 */
const AIPromptInput = ({
  'aria-label': ariaLabel,
  children,
  className,
  onSubmit,
  onValueChange,
  placeholder = 'Ask anything…',
  submit,
  value,
}: AIPromptInputProps) => {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const growth = useRef<AnimationPlaybackControls | null>(null);

  // After every value change, including the clear on submit: the box returns to one row instead of holding the
  // height of the message just sent.
  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const before = textarea.offsetHeight;
    growth.current?.stop();
    // Collapse first, otherwise scrollHeight only ever grows.
    textarea.style.height = 'auto';
    const style = getComputedStyle(textarea);
    // scrollHeight counts the padding, so the cap does too, or the 6th line would be cut off.
    const cap = Number.parseFloat(style.lineHeight) * MAX_ROWS + Number.parseFloat(style.paddingTop) + Number.parseFloat(style.paddingBottom);
    const next = Math.min(textarea.scrollHeight, cap);
    textarea.style.height = `${next}px`;
    textarea.style.overflowY = textarea.scrollHeight > cap ? 'auto' : 'hidden';
    const animate = loadedAnimate();
    if (animate && before && before !== next && !prefersReducedMotion()) {
      growth.current = animate(textarea, { height: [`${before}px`, `${next}px`] }, { duration: DUR.plate / 1000, ease: EASE });
    }
  }, [value]);

  useLayoutEffect(() => {
    preloadMotion();
    return () => growth.current?.stop();
  }, []);

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends, Shift+Enter breaks the line; Enter that confirms an IME candidate is not a send.
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      onSubmit?.();
    }
  };

  return (
    <div
      data-prompt-input
      className={clsx(
        'relative w-full rounded-dock-item border border-hairline bg-background',
        'has-[textarea:focus-visible]:outline-2 has-[textarea:focus-visible]:outline-offset-2 has-[textarea:focus-visible]:outline-focus-ring',
        className
      )}
    >
      <textarea
        aria-label={ariaLabel}
        className="block w-full resize-none bg-transparent px-4 pt-3 pb-2 text-field-phone outline-none placeholder:text-text-secondary md:text-ui"
        onChange={(event) => onValueChange(event.target.value)}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        ref={textareaRef}
        rows={1}
        value={value}
      />
      <div className="flex items-center justify-between gap-2 px-2 pb-2">
        <div className="flex min-w-0 items-center gap-1">{children}</div>
        {submit}
      </div>
    </div>
  );
};

export default AIPromptInput;
