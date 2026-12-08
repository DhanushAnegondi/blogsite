// The reading column's typography (sourcetms.md 7, issue 177), as one class string for a container of plain elements, so the
// About MDX, the /design page and every article (issue 190) set text the same way. Lead = the paragraph right after the h1. Headings are smaller
// than the body and stand out by weight and the air above them; phones get the larger scale under 768px.
export const PROSE = [
  'text-body text-prose',
  '[&_h1]:text-h1-phone [&_h1]:text-balance [&_h1]:text-gray-12 md:[&_h1]:text-h1',
  '[&_h1+p]:text-lead [&_h1+p]:text-gray-12',
  '[&_p]:max-w-[65ch] [&_p]:text-pretty [&_:is(p,ul,ol)+:is(p,ul,ol)]:mt-6',
  '[&_h2]:mt-6 [&_h2]:mb-3 [&_h2]:text-h2-phone [&_h2]:text-balance [&_h2]:text-gray-12 md:[&_h2]:text-h2 [&_h2+p]:mt-2',
  '[&_h3]:mt-9 [&_h3]:mb-2 [&_h3]:text-h3-phone [&_h3]:text-gray-12 md:[&_h3]:text-h3',
  '[&_a]:text-gray-12 [&_a]:underline [&_a]:decoration-gray-8 [&_a]:decoration-[1.5px] [&_a]:underline-offset-[3px] [&_a]:transition-colors [&_a:hover]:decoration-gray-12',
  '[&_code:not([data-code-morph],[data-code-morph]_*)]:rounded-cover [&_code:not([data-code-morph],[data-code-morph]_*)]:bg-gray-3 [&_code:not([data-code-morph],[data-code-morph]_*)]:px-1.5 [&_code:not([data-code-morph],[data-code-morph]_*)]:py-0.5 [&_code:not([data-code-morph],[data-code-morph]_*)]:font-mono [&_code:not([data-code-morph],[data-code-morph]_*)]:text-code',
  '[&_ul]:list-disc [&_ol]:list-decimal [&_:is(ul,ol)]:pl-[22px] [&_:is(ul,ol)]:tracking-[-0.084px] [&_li]:mt-3 [&_li]:pl-1',
  '[&_blockquote]:my-6 [&_blockquote]:border-l-[3px] [&_blockquote]:border-gray-6 [&_blockquote]:pl-5 [&_blockquote]:text-gray-10 [&_blockquote]:italic',
  // Code blocks (#51 mounts on [data-code-morph]) set like the reference pre and scroll in their own box (INV-9).
  '[&_[data-code-morph]]:my-6 [&_[data-code-morph]]:overflow-x-auto [&_[data-code-morph]]:rounded-[8px] [&_[data-code-morph]]:font-mono [&_[data-code-morph]]:text-[17px] [&_[data-code-morph]]:leading-[28.05px]',
  '[&_table]:my-6 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto [&_table]:tabular-nums',
  // Cells set like the reference's data table (sourcetms.md:195, issue 226): 12px/18px, th regular and muted, table sets tabular figures like the reference so th and td inherit, td dark, the label column muted like th.
  '[&_:is(th,td)]:py-[5.25px] [&_:is(th,td)]:pr-[10.5px] [&_:is(th,td)]:text-small [&_th]:text-left [&_th]:font-[400] [&_th]:text-gray-11 [&_td]:text-gray-12 [&_td:first-child]:text-gray-11',
  '[&_hr]:my-5 [&_hr]:border-gray-4 md:[&_hr]:my-12',
  '[&_img]:h-auto [&_img]:max-w-full',
].join(' ');
