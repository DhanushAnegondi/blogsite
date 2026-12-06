import { notFound } from 'next/navigation';
import { IconLab } from '../../src/components/ui/icons/icon-lab';

// Dev-only harness for the #19 icon e2e flow and the skiper42 side-by-side. 404 in production.
export default function IconsLabPage() {
  if (process.env.NODE_ENV === 'production') notFound();
  return <IconLab />;
}
