// Motion's `animate`, alone in a module so the import() in load-animate.ts fetches only what it needs (issue 160):
// import('motion') would bring the whole namespace, 62 KB gzip against 23 KB here. Import it only through load-animate.ts;
// a static import puts Motion back into every page's first load.
export { animate } from 'motion';
