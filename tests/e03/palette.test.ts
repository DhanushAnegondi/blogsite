// #61: which keys open the palette, and the palette stays out of the first-load JS (AD-11). The dialog itself (focus,
// trap, Esc, scroll lock, morph) runs in a browser: tests/e2e/e03-open.sh.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PaletteRoot, { isTextField, paletteKey } from '../../src/components/search/palette-root';

type Key = Parameters<typeof paletteKey>[0];
const key = (k: string, mods: Partial<Key> = {}): Key => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  isComposing: false,
  ...mods,
});
const el = (tagName: string, extra: Record<string, unknown> = {}) => ({ tagName, isContentEditable: false, ...extra }) as unknown as Element;

describe('palette keys (E03-REQ-02, E03-REQ-13)', () => {
  it('Ctrl+K opens off Apple platforms, Cmd+K on Apple, also inside a text field', () => {
    expect(paletteKey(key('k', { ctrlKey: true }), false, false)).toBe(true);
    expect(paletteKey(key('K', { ctrlKey: true }), false, true)).toBe(true); // caps lock, inside an input
    expect(paletteKey(key('k', { metaKey: true }), true, false)).toBe(true);
    expect(paletteKey(key('k', { metaKey: true }), true, true)).toBe(true);
  });

  it('the other platform modifier, extra modifiers and IME composition do not open it', () => {
    expect(paletteKey(key('k', { metaKey: true }), false, false)).toBe(false);
    expect(paletteKey(key('k', { ctrlKey: true }), true, false)).toBe(false); // Ctrl+K is "kill line" in macOS fields
    expect(paletteKey(key('k', { ctrlKey: true, shiftKey: true }), false, false)).toBe(false);
    expect(paletteKey(key('k', { ctrlKey: true, altKey: true }), false, false)).toBe(false);
    expect(paletteKey(key('k', { ctrlKey: true, isComposing: true }), false, false)).toBe(false);
    expect(paletteKey(key('k'), false, false)).toBe(false);
    expect(paletteKey(key('j', { ctrlKey: true }), false, false)).toBe(false);
  });

  it('"/" opens outside a text field only, and never with a modifier or while composing', () => {
    expect(paletteKey(key('/'), false, false)).toBe(true);
    expect(paletteKey(key('/'), true, false)).toBe(true);
    expect(paletteKey(key('/', { shiftKey: true }), false, false)).toBe(true); // Shift+7 on a German layout
    expect(paletteKey(key('/'), false, true)).toBe(false);
    expect(paletteKey(key('/', { ctrlKey: true }), false, false)).toBe(false);
    expect(paletteKey(key('/', { metaKey: true }), false, false)).toBe(false);
    expect(paletteKey(key('/', { altKey: true }), false, false)).toBe(false);
    expect(paletteKey(key('/', { isComposing: true }), false, false)).toBe(false);
  });

  it('text fields are inputs that take text, textareas, selects and editable content', () => {
    for (const type of ['text', 'search', 'email', 'url', 'password', 'number', 'tel', '']) {
      expect(isTextField(el('INPUT', { type })), type).toBe(true);
    }
    expect(isTextField(el('TEXTAREA'))).toBe(true);
    expect(isTextField(el('SELECT'))).toBe(true);
    expect(isTextField(el('DIV', { isContentEditable: true }))).toBe(true);
    for (const type of ['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'color', 'file', 'image']) {
      expect(isTextField(el('INPUT', { type })), type).toBe(false);
    }
    expect(isTextField(el('BUTTON'))).toBe(false);
    expect(isTextField(el('A'))).toBe(false);
    expect(isTextField(el('BODY'))).toBe(false);
    expect(isTextField(null)).toBe(false);
  });
});

describe('palette load (E03 AC-7, AD-11)', () => {
  const read = (file: string) => readFileSync(path.resolve(__dirname, '../..', file), 'utf8');

  it('the root renders nothing on the server and loads the palette only by import()', () => {
    expect(renderToStaticMarkup(createElement(PaletteRoot))).toBe('');
    const root = read('src/components/search/palette-root.tsx');
    expect(root).toMatch(/import\(\s*'\.\/palette'\s*\)/);
    expect(root).not.toMatch(/^import\s+(?!type\b)[^;]*from\s+'\.\/(palette|results)'/m);
  });

  it('the root layout mounts the palette root', () => {
    expect(read('app/layout.tsx')).toMatch(/<PaletteRoot\s*\/>/);
  });
});
