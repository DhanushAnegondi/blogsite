// Dev-only harness for tests/e2e/e01-about.sh (#23): a route that throws while rendering, so app/error.tsx shows.
export default function ErrorLab() {
  throw new Error('forced render error (e01-about)');
}
