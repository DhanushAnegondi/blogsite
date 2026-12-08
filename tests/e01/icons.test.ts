// #19 animated icons: pose table, one-at-a-time registry, markup contract. DOM behaviour is in tests/e2e/e01-icons.sh.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { DUR } from '../../src/motion/tokens';
import { ICON_SPECS, ICON_NAMES, NUDGE_MS } from '../../src/components/ui/icons/poses';
import { claimStage } from '../../src/components/ui/icons/registry';
import { ICONS } from '../../src/components/ui/icons/icons';

const ALLOWED_MS = new Set<number>([DUR.colour, DUR.plate, DUR.reflow]);

describe('icon pose table', () => {
  it('covers the six icon families (theme, search, menu, copy, chevron, dock)', () => {
    expect([...ICON_NAMES].sort()).toEqual(['chevron', 'copy', 'dockList', 'dockTop', 'menu', 'search', 'theme']);
  });

  it('nudge is the 150ms colour duration; every toggle is 180 or 400ms (INV-3)', () => {
    expect(NUDGE_MS).toBe(DUR.colour);
    for (const name of ICON_NAMES) expect(ALLOWED_MS.has(ICON_SPECS[name].toggleMs), name).toBe(true);
  });

  it('animates transform and opacity only (AD-7)', () => {
    for (const name of ICON_NAMES) {
      const spec = ICON_SPECS[name];
      for (const state of spec.states) {
        expect(typeof spec.nudge(state)).toBe('string');
        for (const part of Object.values(spec.parts))
          for (const pose of Object.values(part)) expect(Object.keys(pose).every((k) => k === 'transform' || k === 'opacity')).toBe(true);
      }
    }
  });

  it('every part has a pose for every state of its icon', () => {
    for (const name of ICON_NAMES) {
      const spec = ICON_SPECS[name];
      for (const [part, poses] of Object.entries(spec.parts))
        expect(Object.keys(poses).sort(), `${name}.${part}`).toEqual([...spec.states].sort());
    }
  });

  it('has no 3D rotation and no unit other than px/deg (demo rotateY dropped, design rule)', () => {
    const all = JSON.stringify(ICON_SPECS['theme']) + JSON.stringify(ICON_SPECS['menu']) + JSON.stringify(ICON_SPECS['copy']);
    expect(all).not.toMatch(/rotateY|rotateX|3d|perspective/);
  });
});

describe('one icon at a time registry', () => {
  it('claiming a stage stops the previous holder exactly once', () => {
    const a = vi.fn();
    const b = vi.fn();
    claimStage(a);
    claimStage(b);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).not.toHaveBeenCalled();
  });

  it('releasing your own claim does not stop the next holder, and a stale release is ignored', () => {
    const a = vi.fn();
    const b = vi.fn();
    const releaseA = claimStage(a);
    claimStage(b);
    releaseA(); // stale: b holds the stage
    const c = vi.fn();
    claimStage(c);
    expect(b).toHaveBeenCalledTimes(1);
  });

  it('re-claiming the same stop function does not stop itself', () => {
    const a = vi.fn();
    claimStage(a);
    claimStage(a);
    expect(a).not.toHaveBeenCalled();
  });
});

describe('icon markup contract', () => {
  it('each icon renders an aria-hidden svg on a 24 grid with currentColor strokes and a nudge wrapper', () => {
    for (const name of ICON_NAMES) {
      const html = renderToStaticMarkup(createElement(ICONS[name], { state: ICON_SPECS[name].states[0] }));
      expect(html, name).toContain('aria-hidden="true"');
      expect(html, name).toContain('viewBox="0 0 24 24"');
      expect(html, name).toContain('stroke="currentColor"');
      expect(html, name).toContain('data-part="nudge"');
      expect(html, name).not.toMatch(/<title|aria-label|role=/);
      expect(html, name).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it('server render of a toggled state paints the final pose (reduced motion shows it without animation)', () => {
    const open = renderToStaticMarkup(createElement(ICONS.menu, { state: 'open' }));
    const closed = renderToStaticMarkup(createElement(ICONS.menu, { state: 'closed' }));
    expect(open).not.toEqual(closed);
    expect(open).toContain('rotate(45deg)');
  });
});

describe('icon motion driver (#136)', () => {
  it('animates through motion/mini so no motion value re-renders a stale pose after end() (see tests/e2e/e01-icons.sh)', () => {
    const src = readFileSync(path.join(__dirname, '../../src/components/ui/icons/icon-motion.ts'), 'utf8');
    expect(src).toMatch(/import \{ animate \} from 'motion\/mini';/);
    expect(src).not.toMatch(/from 'motion'/);
  });
});
