// AD-5: the one read-time rule. 200 words a minute, rounded up, never less than a minute.
export const WORDS_PER_MINUTE = 200;

export const readMinutes = (wordCount: number): number => Math.max(1, Math.ceil(wordCount / WORDS_PER_MINUTE));
