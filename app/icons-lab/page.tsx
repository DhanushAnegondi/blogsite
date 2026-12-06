import { notFound } from 'next/navigation';
import { IconLab } from '../../src/components/ui/icons/icon-lab';

// Dev-only harness for the #19 icon e2e flow and the skiper42 side-by-side. 404 in production unless ENABLE_E2E_ROUTES=1.
export default function IconsLabPage() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  return <IconLab />;
}
