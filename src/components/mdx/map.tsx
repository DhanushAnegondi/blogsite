// AD-4: the single MDX component map. There is no mdx-components.tsx; compile.ts passes this map to every body.
// E02 adds CodeMorph and Concept here. Inspect lives in article/inspect.tsx (client: Back keeps its open state); Concept in article/concept.tsx.
import Link from 'next/link';
import { Children, cloneElement, isValidElement, useId } from 'react';
import type { ComponentPropsWithoutRef, ReactElement, ReactNode } from 'react';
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

// The larger view shows a raster image at its natural size and an SVG at 1.3 times its viewBox width, which lifts its 7-unit
// labels to 9px or more (issues 242, 245, 248, 262).
const SVG_ZOOM = 1.3;

type ImgElement = ReactElement<ComponentPropsWithoutRef<'img'>>;

// MDX leaves a raw <img> out of the img map, so the figure sets lazy loading itself (AD-11); the hidden copy then loads only on open.
const lazy = { loading: 'lazy', decoding: 'async' } as const;

function largerImage(children: ReactNode): { inline: ImgElement; big: ImgElement } | undefined {
  const img = Children.toArray(children).find((c): c is ImgElement => isValidElement<ComponentPropsWithoutRef<'img'>>(c) && !!c.props.src);
  const w = Number(img?.props.width);
  const h = Number(img?.props.height);
  if (!img || !(w > 0) || !(h > 0)) return undefined;
  const width = Math.ceil(String(img.props.src).endsWith('.svg') ? w * SVG_ZOOM : w);
  return { inline: cloneElement(img, lazy), big: cloneElement(img, { ...lazy, width, height: Math.round((h * width) / w) }) };
}

// The popover API gives the larger view its Esc and focus-back-to-the-image for free, with no script on the page. The panel fills
// the screen and its scrim is a button: a click on ::backdrop reaches the page below and moves focus to body, so the browser would
// have nothing to send back; a click on a button inside the panel keeps focus there.
function Figure({ caption, children }: FigureProps) {
  const id = useId();
  const imgs = largerImage(children);
  return (
    <figure className="my-8 [&_img]:rounded-img">
      {imgs ? (
        <>
          <button type="button" popoverTarget={id} className="block w-full text-left">
            {imgs.inline}
          </button>
          <div id={id} popover="auto" className="fixed inset-0 m-0 size-full max-h-none max-w-none overflow-hidden border-0 bg-transparent p-0 text-text backdrop:bg-transparent">
            <button type="button" popoverTarget={id} popoverTargetAction="hide" tabIndex={-1} aria-label="Close larger view" className="absolute inset-0 cursor-default bg-gray-1/80" />
            <div
              role="dialog"
              aria-label={`Larger view: ${imgs.big.props.alt ?? 'figure'}`}
              className="absolute inset-4 overflow-auto rounded-tray border border-hairline bg-background shadow-palette [&_img]:max-w-none"
            >
              <div className="sticky top-0 flex justify-end p-2">
                <button type="button" popoverTarget={id} popoverTargetAction="hide" autoFocus className="h-11 min-w-11 rounded-row bg-gray-3 px-4 text-ui text-text">
                  Close
                </button>
              </div>
              {imgs.big}
            </div>
          </div>
        </>
      ) : (
        children
      )}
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
