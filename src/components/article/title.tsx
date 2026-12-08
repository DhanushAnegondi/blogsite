import StaggerText from '../vendor/vengenceui/stagger-text';

export interface TitleProps {
  title: string;
}

/**
 * The article h1 (E02-REQ-16; its summary half left with issue 251, the reference note has no dek). Each word rises 8px
 * with a 20ms offset, by transform only: the words are in the server HTML, so the h1 stays the first-paint text
 * (E02-REQ-32) and its text content is the whole title. h2 and h3 in the body never stagger.
 */
export default function Title({ title }: TitleProps) {
  return (
    <h1 className="text-h1-phone text-balance text-gray-12 md:text-h1">
      <StaggerText>{title}</StaggerText>
    </h1>
  );
}
