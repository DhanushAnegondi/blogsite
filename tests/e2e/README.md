# End-to-end flows

Browser flows live here as agent-browser scripts: `tests/e2e/*.sh`.

- Run each flow once per sprint, not in a loop.
- Screenshots go to `results/<sprint>/shots/` (local, untracked) and are pushed to the `evidence` branch with `scripts/evidence.sh`.
- Logic tests (Vitest) sit beside this folder in `tests/`; every test gets a row in `tests/CATALOG.md`.
