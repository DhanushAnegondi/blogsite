import StaggerText from '@/components/vendor/vengenceui/stagger-text';

export interface TitleProps {
  title: string;
  summary: string;
}

/**
 * The article h1 and its summary line (E02-REQ-16). Each word rises 8px with a 20ms offset, by transform only: the
 * words are in the server HTML, so the h1 stays the first-paint text (E02-REQ-32) and its text content is the whole
 * title. h2 and h3 in the body never stagger.
 */
export default function Title({ title, summary }: TitleProps) {
  return (
    <>
      <h1 className="text-title text-text">
        <StaggerText>{title}</StaggerText>
      </h1>
      <p className="mt-1.5 text-ui text-text-secondary">
        <StaggerText>{summary}</StaggerText>
      </p>
    </>
  );
}
