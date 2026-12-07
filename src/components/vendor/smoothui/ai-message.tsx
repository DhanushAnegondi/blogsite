// Source: https://smoothui.dev/r/ai-message.json | Licence: MIT (educlopez/smoothui) | Installed: 2026-12-07 | Local change: imports cn from the project helper ../../../lib/cn (was @/lib/utils; no @ alias in vitest); SmoothButton (smooth-button, needs @base-ui/react) replaced by a native <button type="button">; issue 77: the user bubble takes the gray-3 fill, gray-12 text and text-ui; Copy is the only action (no model, so no Retry or votes; avatar and bubble-less turns dropped) with a 44px hit area, shown on hover, focus-within and always on touch; the stamp is a <time> from an ISO `at`; a new message rises 24px in 400ms on the one curve (transform only, none under reduced motion)
"use client";

import { cn } from "../../../lib/cn";
import { Check, Copy } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

const COPIED_RESET_MS = 1600;

/**
 * The reveal is CSS so it needs no state and cannot desync from the pointer.
 * Opacity stays 1 in the rise, so the message is visible in the frame it mounts.
 */
const ACTION_STYLES = `
.ai-message-rise { animation: ai-message-rise 400ms var(--ease); }
@keyframes ai-message-rise { from { transform: translateY(24px); } }
.ai-message-action {
  opacity: 0;
  transform: translateX(6px); /* no scale: the hit area stays 44px while hidden */
  transition:
    opacity 180ms var(--ease),
    transform 180ms var(--ease),
    color 150ms var(--ease);
}
.ai-message-root:hover .ai-message-action,
.ai-message-root:focus-within .ai-message-action {
  opacity: 1;
  transform: none;
}
@media (hover: none) {
  .ai-message-action { opacity: 1; transform: none; }
}
.ai-message-pop { animation: ai-message-pop 250ms var(--ease); }
@keyframes ai-message-pop {
  0% { transform: scale(1); }
  45% { transform: scale(1.25); }
  100% { transform: scale(1); }
}
@media (prefers-reduced-motion: reduce) {
  .ai-message-rise, .ai-message-pop { animation: none; }
  .ai-message-action { transition-duration: 0ms; transform: none; }
}
`;

export type AIMessageAuthor = "user" | "assistant";

export interface AIMessageProps {
  /** ISO time of the message, shown as HH:mm in a <time>. */
  at?: string;
  children: ReactNode;
  className?: string;
  /** Plain text handed to the clipboard. Omit to hide the copy action. */
  copyText?: string;
  /**
   * Who wrote it. Named `from` rather than `role` on purpose: `role` is an ARIA
   * attribute, and a component prop of that name misleads both readers and
   * accessibility linters.
   */
  from?: AIMessageAuthor;
}

/**
 * A chat message with a Copy action that stays out of the way: revealed on hover
 * and on focus-within (a hover-only control is unreachable by keyboard), and
 * always shown on touch, where there is no hover to reveal it.
 */
const AIMessage = ({
  at,
  children,
  className,
  copyText,
  from = "assistant",
}: AIMessageProps) => {
  const [hasCopied, setHasCopied] = useState(false);

  const isUser = from === "user";

  useEffect(() => {
    if (!hasCopied) {
      return;
    }
    const timeout = setTimeout(() => setHasCopied(false), COPIED_RESET_MS);
    return () => clearTimeout(timeout);
  }, [hasCopied]);

  const copy = async () => {
    if (!copyText) {
      return;
    }
    try {
      await navigator.clipboard.writeText(copyText);
      setHasCopied(true);
    } catch {
      // A blocked clipboard is not worth interrupting the conversation over.
    }
  };

  const Icon = hasCopied ? Check : Copy;

  return (
    <div
      className={cn(
        // The reveal is scoped to this class rather than Tailwind's `group`, so a
        // `group` ancestor elsewhere on the page cannot reveal every row at once.
        "ai-message-root ai-message-rise flex w-full",
        isUser ? "flex-row-reverse" : "flex-row",
        className
      )}
    >
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a static, local stylesheet with no interpolation */}
      <style dangerouslySetInnerHTML={{ __html: ACTION_STYLES }} />

      <div className={cn("flex min-w-0 flex-col gap-1", isUser && "items-end")}>
        <div
          className={cn(
            "w-fit max-w-prose space-y-2 rounded-2xl px-3.5 py-2.5 text-ui text-gray-12",
            isUser ? "rounded-br-md bg-gray-3" : "rounded-bl-md bg-gray-4"
          )}
        >
          {children}
        </div>

        <div
          className={cn(
            "flex items-center gap-1 px-1",
            isUser ? "flex-row-reverse" : "flex-row"
          )}
        >
          {/* The time comes first so it stays pinned to the edge the bubble is
              anchored to. The action is always mounted, only faded, so the row's
              height never changes as the pointer moves down a thread. */}
          {at ? (
            <time className="text-meta text-text-secondary tabular-nums" dateTime={at}>
              {new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
            </time>
          ) : null}

          {copyText ? (
            <button
              aria-label={hasCopied ? "Copied" : "Copy"}
              aria-pressed={hasCopied}
              className={cn(
                "ai-message-action grid size-[44px] place-items-center rounded-row",
                hasCopied ? "text-gray-12" : "text-text-secondary hover:text-gray-12"
              )}
              onClick={copy}
              type="button"
            >
              <Icon
                aria-hidden="true"
                className={hasCopied ? "ai-message-pop" : undefined}
                key={hasCopied ? "copied" : "idle"}
                size={16}
              />
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export default AIMessage;
