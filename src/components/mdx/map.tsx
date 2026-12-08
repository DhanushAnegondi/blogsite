// AD-4: the single MDX component map. There is no mdx-components.tsx; compile.ts passes this map to every body.
// E02 adds CodeMorph and Concept here. Inspect lives in article/inspect.tsx (client: Back keeps its open state); Concept in article/concept.tsx.
import Link from 'next/link';
import type { ComponentPropsWithoutRef, ReactNode } from 'react';
import { Concept } from '../article/concept';
import { Inspect } from '../article/inspect';
import { CodeMorph } from '../code-morph/code-morph';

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
    <figure className="my-8 [&_img]:rounded-img">
      {children}
      {caption ? <figcaption className="mt-[10.5px] text-small leading-[16.5px] text-gray-11">{caption}</figcaption> : null}
    </figure>
  );
}

type DiagramProps = { label: string; caption?: ReactNode; children: ReactNode };

/** A drawing that carries meaning: one accessible name for the whole picture, children are decoration for the eye. */
function Diagram({ label, caption, children }: DiagramProps) {
  return (
    <figure className="my-7">
      <div role="img" aria-label={label}>
        {children}
      </div>
      {caption ? <figcaption className="mt-[10.5px] text-small leading-[16.5px] text-gray-11">{caption}</figcaption> : null}
    </figure>
  );
}

export const mdxComponents = { a: A, img: Img, Figure, Diagram, Inspect, CodeMorph, Concept };
