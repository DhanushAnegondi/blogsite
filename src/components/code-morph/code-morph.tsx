// AD-4, INV-16: the block every fenced code block renders as. A server component: every step is server HTML (step 1
// reads with no JS), and the island reads the code from these nodes (D5: data-step / data-line / data-token, lines
// joined by "\n", so a panel's textContent is its step's code). Code never travels as a prop, so tokens ship once.
// Panels share one grid cell, so the block is as tall as its tallest step and never jumps on a tab change (D3).
// A hidden panel (aria-hidden) takes no width and clips its overflow, so the scroll box is as wide as the open step only (issue 244).
import { Fragment, useId } from 'react';
import type { CodeMorphStep } from '../../content/mdx/remark-code-morph';
import type { TokenRole } from '../../content/mdx/shiki-theme';
import { CodeMorphIsland } from './code-morph-island';

// shiki-theme.ts TOKEN_ROLES as classes; the gray tokens flip with the theme.
const ROLE_CLASS: Record<TokenRole, string> = { plain: 'text-gray-12', strong: 'font-medium text-gray-12', muted: 'text-gray-11' };

export function CodeMorph({ steps }: { steps: CodeMorphStep[] }) {
  const id = useId();
  const grouped = steps.length > 1;
  const label = grouped ? `Code in ${steps.length} steps` : steps[0].label;
  return (
    <div data-code-morph="" role="group" aria-label={label} className="border border-gray-4 bg-gray-2">
      <CodeMorphIsland id={id} labels={steps.map((s) => s.label)} />
      {/* A named stop so the keyboard reaches the cut-off part of long lines in every browser, not only where scrollers focus natively; the ring sits inside because the scrolling block clips it (issue 263). */}
      <div data-code-box="" tabIndex={0} role="region" aria-label={`${label}, code`} className="overflow-x-auto px-4 pb-4 focus-visible:-outline-offset-2">
        <div className="grid">
          {steps.map((step, i) => (
            <code
              key={i}
              data-step={i}
              id={`${id}-panel-${i}`}
              role={grouped ? 'tabpanel' : undefined}
              aria-labelledby={grouped ? `${id}-tab-${i}` : undefined}
              aria-hidden={i > 0 || undefined}
              className={`block whitespace-pre [grid-area:1/1] aria-hidden:w-0 aria-hidden:overflow-hidden ${i > 0 ? 'invisible' : ''}`}
            >
              {step.lines.map((line, l) => (
                <Fragment key={l}>
                  {l > 0 && '\n'}
                  <span data-line="">
                    {line.map((t, k) => (
                      <span key={k} data-token="" className={ROLE_CLASS[t.r]}>
                        {t.v}
                      </span>
                    ))}
                  </span>
                </Fragment>
              ))}
            </code>
          ))}
        </div>
      </div>
    </div>
  );
}
