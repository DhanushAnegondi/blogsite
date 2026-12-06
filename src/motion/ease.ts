// The one GSAP curve (INV-3, AD-19): `site`, built from EASE. Type-only imports keep gsap off the first paint (AD-11);
// the provider passes in the modules it loaded.
import type { gsap as GSAP } from 'gsap';
import type { CustomEase as GSAPCustomEase } from 'gsap/CustomEase';
import { DUR, EASE } from './tokens';

export const SITE_EASE = 'site';

export function registerSiteEase(gsap: typeof GSAP, CustomEase: typeof GSAPCustomEase): void {
  gsap.registerPlugin(CustomEase);
  // Four numbers are read as a cubic-bezier; the cubic-bezier(...) string would be parsed as an SVG path.
  CustomEase.create(SITE_EASE, EASE.join(','));
  gsap.defaults({ ease: SITE_EASE, duration: DUR.reflow / 1000 });
}
