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

// A modal <dialog> opened by invoker commands gives the larger view its Esc, an inert page behind it (Tab stays inside) and focus back
// to the image's button, with no script on the page. closedby="any" closes it on a click on the backdrop; the browser gives focus back
// to the opener on every close.
function Figure({ caption, children }: FigureProps) {
  const id = useId();
  const imgs = largerImage(children);
  const label = `Larger view: ${imgs?.big.props.alt ?? 'figure'}`;
  return (
    <figure className="my-8 [&_img]:rounded-img">
      {imgs ? (
        <>
          <button
            type="button"
            {...{ commandfor: id, command: 'show-modal' }}
            aria-label={label}
            className="block w-full text-left"
          >
            {imgs.inline}
          </button>
          <dialog
            id={id}
            {...{ closedby: 'any' }}
            data-lenis-prevent
            aria-label={label}
            className="fixed inset-4 m-0 size-auto max-h-none max-w-none overflow-hidden rounded-tray border border-hairline bg-background p-0 text-text shadow-palette backdrop:bg-gray-1/80 open:flex open:flex-col"
          >
            <div className="flex shrink-0 justify-end p-2">
              <button type="button" {...{ commandfor: id, command: 'close' }} autoFocus className="h-11 min-w-11 rounded-row bg-gray-3 px-4 text-ui text-text">
                Close
              </button>
            </div>
            <div tabIndex={0} className="min-h-0 flex-1 overflow-auto overscroll-contain [&_img]:max-w-none">
              {imgs.big}
            </div>
          </dialog>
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
