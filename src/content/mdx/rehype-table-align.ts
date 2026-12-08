// Issue 226: the reference sets a numeric column right-aligned (header too) and the label column left. A GFM table
// only aligns where the author wrote a `--:` marker, so a column of figures is aligned here when none was written.
import type { Element, Root, RootContent } from 'hast';
import { visit } from 'unist-util-visit';

// shortcut: a number with grouping and one short unit ("1,200", "$4.50", "12 ms", "30%"); a value such as "3 of 5" stays left, widen when a table needs it.
const NUMBER = /^[~<>≤≥+\-−$€£]?\d[\d,.]*(?:\s?(?:%|×|[A-Za-zµ]{1,3}))?$/;

const text = (node: RootContent): string => (node.type === 'text' ? node.value : node.type === 'element' ? node.children.map(text).join('') : '');
const cellsOf = (row: Element): Element[] => row.children.filter((c): c is Element => c.type === 'element' && (c.tagName === 'th' || c.tagName === 'td'));

export default function rehypeTableAlign() {
  return (tree: Root): void => {
    visit(tree, 'element', (table: Element) => {
      if (table.tagName !== 'table') return;
      const rows: Element[] = [];
      visit(table, 'element', (n: Element) => void (n.tagName === 'tr' && rows.push(n)));
      const [head, ...body] = rows.map(cellsOf);
      // The first column labels the row, so it stays left whatever it holds.
      head?.forEach((_, col) => {
        const column = body.map((row) => row[col]).filter((c): c is Element => !!c);
        if (col === 0 || !column.length || !column.every((c) => NUMBER.test(text(c).trim()))) return;
        for (const cell of [head[col], ...column]) cell.properties.style ??= 'text-align: right';
      });
    });
  };
}
