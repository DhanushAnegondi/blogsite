// The only place env flags are read (AD-15, INV-20).
export function suggestionsEnabled(): boolean {
  return process.env.ENABLE_SUGGESTIONS === '1';
}
