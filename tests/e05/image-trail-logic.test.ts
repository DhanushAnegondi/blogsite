import { describe, expect, it } from 'vitest';
import { isEmptyArea, keepNewest, shouldSpawn, TRAIL } from '../../src/components/art/image-trail-logic.ts';

// Hand-derived from EXPERIENCE.md#7-image-trail: one sticker per 80px, at most 3, hold 400ms then fade 400ms.
describe('trail constants', () => {
  it('match the spec numbers', () => {
    expect(TRAIL.threshold).toBe(80);
    expect(TRAIL.maxItems).toBe(3);
    expect(TRAIL.holdMs).toBe(400);
    expect(TRAIL.fadeMs).toBe(400);
  });
});

describe('shouldSpawn', () => {
  it('never spawns on the first move: it only sets the anchor', () => {
    expect(shouldSpawn(null, { x: 500, y: 500 }, 0, 1000)).toBe(false);
  });
  it('spawns at exactly 80px (a 48,64 step is a 3-4-5 triangle times 16)', () => {
    expect(shouldSpawn({ x: 0, y: 0 }, { x: 48, y: 64 }, 0, 1000)).toBe(true);
  });
  it('does not spawn at 79px', () => {
    expect(shouldSpawn({ x: 0, y: 0 }, { x: 79, y: 0 }, 0, 1000)).toBe(false);
  });
  it('waits 50ms after the last spawn however far the pointer jumped', () => {
    expect(shouldSpawn({ x: 0, y: 0 }, { x: 400, y: 0 }, 1000, 1049)).toBe(false);
    expect(shouldSpawn({ x: 0, y: 0 }, { x: 400, y: 0 }, 1000, 1050)).toBe(true);
  });
  it('a 400px sweep in 20px steps spawns 5 stickers (one per 80px)', () => {
    let last: { x: number; y: number } | null = { x: 0, y: 0 };
    let at = -1000;
    let spawned = 0;
    for (let i = 1; i <= 20; i++) {
      const p = { x: i * 20, y: 0 };
      if (shouldSpawn(last, p, at, i * 16)) {
        spawned++;
        last = p;
        at = i * 16;
      }
    }
    expect(spawned).toBe(5);
  });
});

describe('keepNewest', () => {
  it('keeps the newest 3 of 5, in order', () => {
    expect(keepNewest([1, 2, 3, 4, 5], 3)).toEqual([3, 4, 5]);
  });
  it('leaves a shorter list alone', () => {
    expect(keepNewest([1, 2], 3)).toEqual([1, 2]);
  });
});

// A stand-in for an Element: `closest` answers the way a browser would for the tags it is given.
function fake(tag: string, text = '', ancestors: string[] = []) {
  const chain = [tag, ...ancestors];
  return {
    closest: (selector: string) => {
      const parts = selector.split(',').map((s) => s.trim());
      return chain.some((t) => parts.includes(t)) ? {} : null;
    },
    childNodes: text === '' ? [] : [{ nodeType: 3, textContent: text }],
  } as unknown as Element;
}

describe('isEmptyArea', () => {
  it('is false when nothing is under the pointer', () => {
    expect(isEmptyArea(null)).toBe(false);
  });
  it.each(['a', 'button', 'input', 'li', 'ul', 'h1', 'h2', 'p', 'nav', 'aside', 'header', 'footer', 'article', 'img', 'svg', '[data-no-trail]', '[data-index-row]'])(
    'is false over %s, or anything inside it',
    (tag) => {
      expect(isEmptyArea(fake(tag))).toBe(false);
      expect(isEmptyArea(fake('span', '', [tag]))).toBe(false);
    },
  );
  it('is false over an element that holds its own text', () => {
    expect(isEmptyArea(fake('div', 'Nothing yet'))).toBe(false);
  });
  it('is true over a bare container and over whitespace-only text', () => {
    expect(isEmptyArea(fake('main'))).toBe(true);
    expect(isEmptyArea(fake('body', '\n  '))).toBe(true);
  });
});
