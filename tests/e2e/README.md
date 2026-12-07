# End-to-end flows

Browser flows live here as agent-browser scripts: `tests/e2e/*.sh`.

- Run each flow once per sprint, not in a loop.
- Screenshots go to `results/<sprint>/shots/` (local, untracked) and are pushed to the `evidence` branch with `scripts/evidence.sh`.
- Logic tests (Vitest) sit beside this folder in `tests/`; every test gets a row in `tests/CATALOG.md`.
- `lib/targets.sh`: `assert_targets <selector>...` asserts 44x44 boxes and focus rings inside their clipping ancestor at 375 and
  1440 (source it after defining `ab`, `ev`, `check`); `targets-selftest.sh` proves it. New scripts with controls call it.
- `SESSION=` ends in `-$$` so two runs never share a browser; never `cmd | grep -q` under `pipefail` (SIGPIPE flips the result):
  capture first, then `grep -q x <<<"$out"`.
