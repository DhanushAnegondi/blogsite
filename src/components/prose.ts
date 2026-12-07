// The reading column's typography (sourcetms.md 7, issue 177), as one class string for a container of plain elements, so the
// About MDX and the /design page set text the same way. Lead = the paragraph right after the h1. Headings are smaller
// than the body and stand out by weight and the air above them; phones get the larger scale under 768px.
export const PROSE = [
  'text-body text-prose',
  '[&_h1]:text-h1-phone [&_h1]:text-balance [&_h1]:text-gray-12 md:[&_h1]:text-h1',
  '[&_h1+p]:text-lead [&_h1+p]:text-gray-12',
  '[&_p]:max-w-[65ch] [&_p]:text-pretty [&_:is(p,ul,ol)+:is(p,ul,ol)]:mt-6',
  '[&_h2]:mt-6 [&_h2]:mb-3 [&_h2]:text-h2-phone [&_h2]:text-balance [&_h2]:text-gray-12 md:[&_h2]:text-h2 [&_h2+p]:mt-2',
  '[&_h3]:mt-9 [&_h3]:mb-2 [&_h3]:text-h3-phone [&_h3]:text-gray-12 md:[&_h3]:text-h3',
  '[&_a]:text-gray-12 [&_a]:underline [&_a]:decoration-gray-8 [&_a]:decoration-[1.5px] [&_a]:underline-offset-[3px] [&_a]:transition-colors [&_a:hover]:decoration-gray-12',
  '[&_code]:rounded-cover [&_code]:bg-gray-3 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-code',
].join(' ');
