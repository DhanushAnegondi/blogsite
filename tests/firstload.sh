#!/usr/bin/env bash
# First-load JS of a prerendered page (gzip bytes): sums the <script src> chunks a modern browser fetches
# (noModule polyfills skipped: modern browsers never request them) in .next/server/app/<page>.html.
# Usage: bash tests/firstload.sh <dir with a built .next> [page path, default index; e.g. about, writing/uj1-fixture]
# Exits 1 when TOTAL_GZIP passes FIRSTLOAD_MAX (default 180000 = the AD-11 budget of 180 KB gzip per route, 1 KB = 1000 B
# as `next build` reports it), and when the page or its scripts are missing: zero chunks must never pass.
set -euo pipefail
[ $# -ge 1 ] || { echo "usage: bash tests/firstload.sh <dir with built .next> [page path, default index]" >&2; exit 2; }
d="$1"; html="$d/.next/server/app/${2:-index}.html"; max="${FIRSTLOAD_MAX:-180000}"
[ -f "$html" ] || { echo "FAIL no built page at $html (run npm run build first)" >&2; exit 1; }
total=0; n=0
for s in $(grep -oE '<script[^>]*>' "$html" | grep -vi 'nomodule' | grep -oE 'src="/_next/static/[^"]+\.js"' | sed -E 's/src="\/_next\/(.*)"/\1/' | sort -u); do
  b=$(gzip -9c "$d/.next/$s" | wc -c); total=$((total + b)); n=$((n + 1)); echo "$b $s"
done
echo "TOTAL_GZIP $total ($n scripts, max $max)"
[ "$n" -gt 0 ] || { echo "FAIL no <script src> found in $html" >&2; exit 1; }
[ "$total" -le "$max" ] || { echo "FAIL TOTAL_GZIP $total passes FIRSTLOAD_MAX $max" >&2; exit 1; }
