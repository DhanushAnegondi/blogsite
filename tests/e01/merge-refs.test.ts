import { describe, expect, it } from 'vitest';
import { mergeRefs } from '../../src/lib/merge-refs';

describe('mergeRefs (#141)', () => {
  it('feeds a callback ref and an object ref, and ignores undefined', () => {
    const seen: unknown[] = [];
    const obj = { current: null as unknown };
    const merged = mergeRefs((el: unknown) => seen.push(el), obj, undefined);
    merged('node');
    expect(seen).toEqual(['node']);
    expect(obj.current).toBe('node');
    merged(null);
    expect(obj.current).toBeNull();
  });
});
