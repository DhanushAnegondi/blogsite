import { describe, expect, it } from 'vitest';

// #57a AC-4: where the concept card goes. Pure geometry, imported lazily so a missing module fails these tests (RED), not the suite.
const load = () => import('../../src/components/article/concept');
const W = 288;
const size = { w: W, h: 150 };
const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom });
const view = { w: 1280, h: 800 };

describe('hoverPosition: 16px right and below the pointer, never over the term line', () => {
  it('sits at pointer + 16 on x and 8px under the last line rect when the pointer is in the top of the hit zone', async () => {
    const { hoverPosition } = await load();
    expect(hoverPosition({ x: 100, y: 92 }, [rect(90, 90, 150, 115)], size, view)).toEqual({ x: 116, y: 123 });
  });
  it('uses pointer y + 16 when that is already below the line', async () => {
    const { hoverPosition } = await load();
    expect(hoverPosition({ x: 100, y: 110 }, [rect(90, 90, 150, 100)], size, view).y).toBe(126);
  });
  it('flips left of the pointer at the right edge and clamps inside the viewport', async () => {
    const { hoverPosition } = await load();
    expect(hoverPosition({ x: 1200, y: 100 }, [rect(1150, 90, 1250, 115)], size, view).x).toBe(1200 - 16 - W);
    expect(hoverPosition({ x: 300, y: 100 }, [rect(250, 90, 330, 115)], size, { w: 375, h: 812 }).x).toBe(8);
  });
  it('flips above the first line rect (8px clear) when there is no room below', async () => {
    const { hoverPosition } = await load();
    const p = hoverPosition({ x: 100, y: 700 }, [rect(90, 690, 150, 715)], size, view);
    expect(p.y + size.h).toBe(690 - 8);
  });
  it('a term on two lines goes under the last rect and flips above the first', async () => {
    const { hoverPosition } = await load();
    const two = [rect(300, 100, 400, 125), rect(16, 125, 80, 150)];
    expect(hoverPosition({ x: 350, y: 102 }, two, size, view).y).toBe(158);
    const low = [rect(300, 640, 400, 665), rect(16, 665, 80, 690)];
    expect(hoverPosition({ x: 350, y: 650 }, low, size, view).y + size.h).toBe(640 - 8);
  });
});

describe('pinnedPosition: under the term line, flipped above only when there is no room', () => {
  it('goes 8px under the last line rect, left edge on the term', async () => {
    const { pinnedPosition } = await load();
    expect(pinnedPosition([rect(200, 90, 260, 115)], size, view)).toEqual({ x: 200, y: 123 });
  });
  it('is clamped into a 16px gutter on a 375 and a 320 viewport', async () => {
    const { pinnedPosition } = await load();
    expect(pinnedPosition([rect(300, 90, 360, 115)], size, { w: 375, h: 812 }).x).toBe(375 - 16 - W);
    expect(pinnedPosition([rect(300, 90, 360, 115)], size, { w: 320, h: 812 }).x).toBe(16);
  });
  it('flips above the first rect (8px clear) when the bottom has no room', async () => {
    const { pinnedPosition } = await load();
    expect(pinnedPosition([rect(200, 700, 260, 725)], size, view).y + size.h).toBe(700 - 8);
  });
});
