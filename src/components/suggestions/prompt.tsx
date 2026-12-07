// Stub (issue 74): issue 76 replaces the body; the Draft type and props are the contract it keeps.
export type Draft = { text: string; images: File[] };

export default function Prompt({ onSubmit }: { onSubmit: (draft: Draft) => void }) {
  void onSubmit;
  return null;
}
