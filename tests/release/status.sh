# Sourced by smoke.sh, console.sh and widths.sh (issues 281, 282): the status a route's own document must answer.
# The 404 probe must answer 404; every other route, and /favicon.ico, must answer 200.
want_status() { [ "$1" = /no-signal-probe ] && echo 404 || echo 200; }
# doc_status <url>: the status code of one request ("000" when the server is unreachable).
doc_status() { curl -s -o /dev/null --max-time 20 -w '%{http_code}' "$1"; }
