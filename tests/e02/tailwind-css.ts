import { compile } from 'tailwindcss';

/** The CSS Tailwind generates for a class string, --spacing pinned to the site's 4px so a test reads `* 6` as 24px. */
export async function generatedCss(classes: string): Promise<string> {
  const { build } = await compile('@theme { --spacing: 4px; --breakpoint-md: 48rem; } @tailwind utilities;');
  return build(classes.split(/\s+/).filter(Boolean));
}
