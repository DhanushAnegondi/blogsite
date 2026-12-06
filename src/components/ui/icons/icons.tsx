// The glyphs: 24 grid, 2px round strokes, currentColor. SVG is aria-hidden (the button owns the label). Each glyph sits
// in one `nudge` group (hover/focus pose); parts that change with state are `data-part` groups whose inline style is
// the pose of the current state, so the server paints the final state and reduced motion needs no animation.
import type { ComponentType, ReactNode } from 'react';
import { ICON_SPECS, type IconName } from './poses';

export interface IconProps {
  state?: string;
}

const PART_BOX = { transformBox: 'fill-box', transformOrigin: 'center' } as const;

function Svg({ children }: { children: ReactNode }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      width="24"
      height="24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <g data-part="nudge" style={PART_BOX}>
        {children}
      </g>
    </svg>
  );
}

function part(icon: IconName, name: string, state: string | undefined, children: ReactNode) {
  const spec = ICON_SPECS[icon];
  const poses = (spec.parts as Record<string, Record<string, { transform?: string; opacity?: number }>>)[name];
  const pose = poses[state ?? spec.states[0]] ?? poses[spec.states[0]];
  return (
    <g data-part={name} style={{ ...PART_BOX, ...pose }}>
      {children}
    </g>
  );
}

const Theme = ({ state }: IconProps) => (
  <Svg>
    {part('theme', 'sun', state, (
      <>
        <circle cx="12" cy="12" r="4" />
        <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
      </>
    ))}
    {part('theme', 'moon', state, <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />)}
  </Svg>
);

const Search = () => (
  <Svg>
    <circle cx="11" cy="11" r="7" />
    <path d="m21 21-4.3-4.3" />
  </Svg>
);

const Menu = ({ state }: IconProps) => (
  <Svg>
    {part('menu', 'top', state, <path d="M4 6h16" />)}
    {part('menu', 'mid', state, <path d="M4 12h16" />)}
    {part('menu', 'bottom', state, <path d="M4 18h16" />)}
  </Svg>
);

const Copy = ({ state }: IconProps) => (
  <Svg>
    {part('copy', 'sheets', state, (
      <>
        <rect x="8" y="8" width="13" height="13" rx="2" />
        <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
      </>
    ))}
    {part('copy', 'check', state, <path d="m5 12.5 4.5 4.5L19 7.5" />)}
  </Svg>
);

const Chevron = ({ state }: IconProps) => <Svg>{part('chevron', 'chevron', state, <path d="m6 9 6 6 6-6" />)}</Svg>;

const DockTop = () => (
  <Svg>
    <path d="m5 12 7-7 7 7M12 19V5" />
  </Svg>
);

const DockList = () => (
  <Svg>
    <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
  </Svg>
);

export const ICONS: Record<IconName, ComponentType<IconProps>> = {
  theme: Theme,
  search: Search,
  menu: Menu,
  copy: Copy,
  chevron: Chevron,
  dockTop: DockTop,
  dockList: DockList,
};
