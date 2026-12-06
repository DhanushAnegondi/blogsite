// E02-REQ-27, INV-2: syntax by gray step and font weight only. Shiki needs concrete colours to tokenise, so the theme
// carries the light-tier hex of each gray step (DESIGN.md raw tier). They never reach the page: remarkCodeMorph turns
// every token into a role, and the code-morph component maps the role to its gray token, which flips with the theme.
import type { ThemeRegistration } from 'shiki';

/** What the component receives per token. DESIGN.md `code-morph`: keyword gray-12, string and comment gray-11. */
export const TOKEN_ROLES = {
  plain: { gray: 12, weight: 400 },
  strong: { gray: 12, weight: 500 },
  muted: { gray: 11, weight: 400 },
} as const;

export type TokenRole = keyof typeof TOKEN_ROLES;

const ROLES = Object.keys(TOKEN_ROLES) as TokenRole[];
const GRAY_LIGHT = { 11: '#646464', 12: '#202020' } as const;
const BACKGROUND = '#f9f9f9'; // gray-2, DESIGN.md code-morph background

const foreground = (role: TokenRole) => GRAY_LIGHT[TOKEN_ROLES[role].gray];
const isBold = (role: TokenRole) => TOKEN_ROLES[role].weight > 400;

const SCOPES: Record<TokenRole, string[]> = {
  strong: ['keyword', 'storage', 'storage.type', 'storage.modifier', 'keyword.control', 'constant.language', 'variable.language'],
  muted: ['comment', 'punctuation.definition.comment', 'string', 'punctuation.definition.string'],
  // More specific scopes that would otherwise inherit a role above: operators, template expressions and shell
  // arguments read as code.
  plain: ['keyword.operator', 'meta.template.expression', 'punctuation.definition.template-expression', 'string.unquoted.argument'],
};

export const grayscaleTheme: ThemeRegistration = {
  name: 'blogsite-grayscale',
  type: 'light',
  fg: foreground('plain'),
  bg: BACKGROUND,
  colors: { 'editor.background': BACKGROUND, 'editor.foreground': foreground('plain') },
  tokenColors: ROLES.map((role) => ({
    scope: SCOPES[role],
    settings: { foreground: foreground(role), fontStyle: isBold(role) ? 'bold' : '' },
  })),
};

const BOLD = 2; // vscode-textmate FontStyle.Bold; FontStyle.NotSet is -1

/** The role of a token shiki coloured with this theme. Any other colour means the theme leaked one: fail the build. */
export function roleOf(color: string | undefined, style: number | undefined): TokenRole {
  const bold = style !== undefined && style > 0 && (style & BOLD) !== 0;
  const c = (color ?? foreground('plain')).toLowerCase();
  const role = ROLES.find((r) => foreground(r) === c && isBold(r) === bold);
  if (!role) throw new Error(`shiki returned colour ${color} (font style ${style}), which the grayscale theme does not define`);
  return role;
}
