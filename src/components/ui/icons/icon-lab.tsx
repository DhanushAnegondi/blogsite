'use client';
// Dev harness for tests/e2e/e01-icons.sh and the demo side-by-side. Not a product surface; mounted only by
// app/icons-lab, which is a 404 in production. Remove with that route once the rail and dock mount the icons.
import { useState } from 'react';
import { IconButton } from './icon-button';
import { ICON_SPECS, type IconName } from './poses';

const LABELS: Record<IconName, string> = {
  theme: 'Switch theme',
  search: 'Search',
  menu: 'Menu',
  copy: 'Copy',
  chevron: 'Expand',
  dockTop: 'Top',
  dockList: 'In this post',
};

export function IconLab() {
  const [states, setStates] = useState<Record<string, string>>({});
  const next = (icon: IconName, s: string) => {
    const all: readonly string[] = ICON_SPECS[icon].states;
    return all.length > 1 ? all[(all.indexOf(s) + 1) % all.length] : s;
  };
  return (
    <main id="main" className="flex flex-wrap gap-4 p-8" data-testid="icon-lab">
      {(Object.keys(ICON_SPECS) as IconName[]).map((icon) => {
        const s = states[icon] ?? ICON_SPECS[icon].states[0];
        return (
          <IconButton
            key={icon}
            icon={icon}
            label={LABELS[icon]}
            state={s}
            data-icon={icon}
            data-state={s}
            onClick={() => setStates((p) => ({ ...p, [icon]: next(icon, s) }))}
          />
        );
      })}
    </main>
  );
}
