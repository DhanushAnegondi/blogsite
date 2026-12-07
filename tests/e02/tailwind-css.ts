import { compile } from 'tailwindcss';

/** The CSS Tailwind generates for a class string, spacing scale pinned to 0.25rem so a test reads `* 6` as 24px. */
export async function generatedCss(classes: string): Promise<string> {
  const { build } = await compile('@theme { --spacing: 0.25rem; } @tailwind utilities;');
  return build(classes.split(/\s+/).filter(Boolean));
}
