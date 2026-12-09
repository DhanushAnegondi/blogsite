'use client';

import RenderError from '../src/components/shell/render-error';

// E01-REQ-33: a route threw while rendering. The content area says so once, kindly, with two ways back. No sticker (a
// crash is not a surprise to celebrate) and never the message or stack.
export default function RouteError() {
  return (
    <main id="main" className="w-full">
      <RenderError />
    </main>
  );
}
