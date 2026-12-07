// Source: https://smoothui.dev/r/ai-response.json | Licence: MIT (educlopez/smoothui) | Installed: 2026-12-07 | Local change: component shell only, OQ-4 (issue 78): the word stream, caret, citation pills, blur and the text/isStreaming/citations props are dropped (no model text); what stays is the root container, its max width and the vertical flow; the container is role="status" so the outcome is announced once, and tabIndex -1 so a press that unmounts a button can hand focus to it; imports cn from the project helper ../../../lib/cn (was @/lib/utils; no @ alias in vitest)
import type { ReactNode } from "react";
import { cn } from "../../../lib/cn";

export interface AIResponseProps {
  children: ReactNode;
  className?: string;
}

/**
 * The slot under a message. Max width is the receipt stub's own (560px); the children are whatever the slot holds.
 */
const AIResponse = ({ children, className }: AIResponseProps) => (
  <div
    className={cn("flex w-full max-w-[560px] flex-col", className)}
    role="status"
    tabIndex={-1}
  >
    {children}
  </div>
);

export default AIResponse;
