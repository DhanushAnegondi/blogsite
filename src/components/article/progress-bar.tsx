export interface ProgressBarProps {
  /** CSS selector of the element whose scroll the bar shows: the article body (`[data-article-body]`). */
  target: string;
}

/**
 * Stub (#47, AD-17 pattern): the 3px top reading-progress bar (E02-REQ-08), one ScrollTrigger on `target` with
 * `scrub: true`. S19 replaces this file and keeps the props.
 */
const ProgressBar: (props: ProgressBarProps) => null = () => null;

export default ProgressBar;
