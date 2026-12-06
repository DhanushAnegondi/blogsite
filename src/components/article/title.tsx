export interface TitleProps {
  title: string;
  summary: string;
}

/**
 * The article h1 and its summary line, plain text (#47). The h1 is the page's text LCP element (E02-REQ-32), so it is
 * in the server HTML and visible at first paint. S17 replaces this file with the transform-only word stagger
 * (E02-REQ-16) and keeps the props.
 */
export default function Title({ title, summary }: TitleProps) {
  return (
    <>
      <h1 className="text-title text-text">{title}</h1>
      <p className="mt-1.5 text-ui text-text-secondary">{summary}</p>
    </>
  );
}
