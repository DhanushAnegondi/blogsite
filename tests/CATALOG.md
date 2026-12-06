# Test catalog

One row per test. The lead is the only writer of rows (workers report theirs in the issue end comment).

| Test | Behavior | Break it catches | Sprint | RED seen | GREEN |
| --- | --- | --- | --- | --- | --- |
| `tests/e01/scaffold.test.ts` > CI scripts and motion pins | lint/typecheck/test/build/dev scripts; gsap 3.15.1, @gsap/react 2.1.2, lenis 1.3.30 | CI calling a missing or changed script; motion pin drift | e01 | yes (ENOENT, then gsap `^` mutation) | yes |
| `tests/e01/scaffold.test.ts` > configs exclude local folders | tsconfig `allowImportingTsExtensions` + exclude; eslint ignores 9 folders; AD-11 `no-img-element` off | a local folder leaking into tsc/eslint; image rule back on | e01 | yes (ENOENT, then `ledger/**` mutation) | yes |
| `tests/e01/scaffold.test.ts` > pins exact Stack versions | deps and devDeps equal the Stack table, exact semver | a `^`/`~`, wrong, missing or extra package | e01 | yes (ENOENT, then gsap `^` mutation) | yes |
| `tests/e2e/e01-scaffold.sh` | `/` returns 200, no page or console errors, one h1, `lang=en`, screenshot | a broken root route or layout, a runtime error | e01 | yes (server down: FAIL, exit 1) | yes (6/6) |
| `tests/e01/seams.test.ts` > flags follow ENABLE_SUGGESTIONS | `suggestionsEnabled()` is true only for `ENABLE_SUGGESTIONS=1` | a flag that is on by default or reads the wrong var | e01 | yes (import fails; `!== '1'` mutation) | yes |
| `tests/e01/seams.test.ts` > palette bus delivers and unsubscribes | `openPalette()` reaches every subscriber until it unsubscribes | a leaked or missed listener | e01 | yes (import fails) | yes |
| `tests/e01/seams.test.ts` > stubs render with final props | Cover/Sticker/RouteLoader/ImageTrailMount/PaletteRoot accept the agreed props and render nothing yet | wrong sizes or props for later epics | e01 | yes (import fails) | yes |
| `tests/e01/loader.test.ts` > returns one typed Article per file | each content file becomes one validated Article | a skipped or doubled file | e01 | yes (module missing) | yes |
| `tests/e01/loader.test.ts` > missing field names file and field | a missing required field throws `ContentError {file, field}` | bad content that builds silently | e01 | yes | yes |
| `tests/e01/loader.test.ts` > drafts and unhumanized are excluded | `status: draft` or no `humanized` date never reaches the site | a draft or an unedited article going live | e01 | yes (`isPublic` mutation fails 3) | yes |
| `tests/e01/loader.test.ts` > series members keep order and planned | series list members in file order, planned entries kept | a reordered or dropped member | e01 | yes | yes |
| `tests/e01/loader.test.ts` > orphan series fails | an Article naming a missing series fails the build | a broken series link | e01 | yes | yes |
| `tests/e01/loader.test.ts` > private source forbids url | a private source with a `url` fails | a private repo link leaking | e01 | yes | yes |
| `tests/e01/loader.test.ts` > one collection reader | every module reads content through one reader | a second ad-hoc loader | e01 | yes | yes |
| `tests/e01/loader.test.ts` > one new file adds one Article | adding a file adds exactly one Article | caching or glob mistakes | e01 | yes | yes |
| `tests/e01/loader.test.ts` > extra rules (6 cases) | nested field errors, headline_fact names a fact, unique sticker per series, unique call letters, series members exist, no stray fixtures | bad references that render wrong | e01 | yes | yes |
