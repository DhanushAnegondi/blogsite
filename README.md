# Blogsite

[![CI](https://github.com/DhanushAnegondi/blogsite/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/DhanushAnegondi/blogsite/actions/workflows/ci.yml?query=branch%3Amain)

Dhanush's blog: project write-ups, concept notes and paper notes. MDX content, rendered by Next.js.

| | |
|---|---|
| ![Home](.github/readme/home.jpg) | ![Article](.github/readme/article.jpg) |
| Home | Article with a table of contents |
| ![Series](.github/readme/series.jpg) | ![Search](.github/readme/search.jpg) |
| Series | Search (`Ctrl+K` or `/`) |

Dark theme and phone views at 390 px:

<p>
<img src=".github/readme/dark.jpg" width="38%"> <img src=".github/readme/phone-home.jpg" width="14%"> <img src=".github/readme/phone-article.jpg" width="14%"> <img src=".github/readme/phone-series.jpg" width="14%">
</p>

## Run it

Node 24 (`>=24.12 <25`).

```bash
npm ci
npm run dev        # http://localhost:3000
```

## Proof it works

Each line below is a command CI runs on every push. The numbers are from the last run.

| Command | Result |
|---|---|
| `npm test` | 726 passed, 9 skipped |
| `npm run build` | 11 public pages built |
| `bash tests/firstload.sh . index` | 161 KB gzip first-load JS (budget 180 KB) |
| `bash tests/release/smoke.sh` | every page returns 200, unknown paths 404 |

`npm run lint` and `npm run typecheck` also pass.

## Layout

```
app/          routes: /, /about, /design, /series/[series], /writing/[slug]
content/      articles, series, concept notes (MDX + YAML)
src/content/  MDX compile, zod schemas, the one collection loader
src/components/  article, series, shell, search, art, ui
src/search/   search index builder and ranking
src/motion/   easing, scroll and reduced-motion helpers
tests/        Vitest suites, route smoke test, browser flows (tests/e2e)
```

Each test, with the bug it catches, is listed in `tests/CATALOG.md`.
