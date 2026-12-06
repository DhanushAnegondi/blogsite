// AD-4: the single MDX component map. There is no mdx-components.tsx; compile.ts passes this map to every body.
// E02 adds CodeMorph and Concept here.
import Link from 'next/link';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';

const isExternal = (href: string): boolean => /^(https?:)?\/\//.test(href);

function A({ href = '', children, ...rest }: ComponentPropsWithoutRef<'a'>) {
  if (isExternal(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" {...rest}>
        {children}
      </a>
    );
  }
  // Same-page anchors and mailto: stay plain; site paths go through the router.
  if (href.startsWith('/')) {
    return (
      <Link href={href} {...rest}>
        {children}
      </Link>
    );
  }
  return (
    <a href={href} {...rest}>
      {children}
    </a>
  );
}

// AD-11: plain <img>, lazy; width and height come from the MDX so the layout does not jump.
function Img({ alt = '', ...rest }: ComponentPropsWithoutRef<'img'>) {
  return <img alt={alt} loading="lazy" decoding="async" {...rest} />;
}

type FigureProps = { caption?: ReactNode; children: ReactNode };

function Figure({ caption, children }: FigureProps) {
  return (
    <figure className="my-8">
      {children}
      {caption ? <figcaption className="mt-2">{caption}</figcaption> : null}
    </figure>
  );
}

type DiagramProps = { label: string; caption?: ReactNode; children: ReactNode };

/** A drawing that carries meaning: one accessible name for the whole picture, children are decoration for the eye. */
function Diagram({ label, caption, children }: DiagramProps) {
  return (
    <figure className="my-8">
      <div role="img" aria-label={label}>
        {children}
      </div>
      {caption ? <figcaption className="mt-2">{caption}</figcaption> : null}
    </figure>
  );
}

type InspectProps = { title: string; children: ReactNode };

/** Native details/summary (EXPERIENCE a11y rules): keyboard, Back-button state and no-JS all come from the browser. */
function Inspect({ title, children }: InspectProps) {
  return (
    <details className="my-6">
      <summary className="min-h-11 cursor-pointer">{title}</summary>
      {children}
    </details>
  );
}

export const mdxComponents = { a: A, img: Img, Figure, Diagram, Inspect };
