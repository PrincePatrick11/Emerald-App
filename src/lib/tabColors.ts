/**
 * The colours a tab can be marked with — the tag colours (`TAG_COLORS`)
 * without the grey, which would read as "no colour". Saved by name only,
 * never as a value. Each theme sets the shade: the built-in ones as
 * `--tab-color-<name>` in their CSS files, a custom theme through
 * `customThemeTokens`. So the stripe stays visible on a dark and on a light
 * frame alike.
 */
export const TAB_COLORS = [
  'green', 'violet', 'blue', 'rose', 'amber', 'cyan', 'orange', 'purple', 'pink', 'teal', 'lime',
] as const;
export type TabColor = (typeof TAB_COLORS)[number];

/** The CSS colour a tab colour stands for in the current theme. */
export function tabColorValue(color: TabColor): string {
  return `var(--tab-color-${color})`;
}

export function isTabColor(value: unknown): value is TabColor {
  return (TAB_COLORS as readonly unknown[]).includes(value);
}

/**
 * The shades per kind of frame: the tag colours themselves on a dark one,
 * a step darker on a light one, where a 2px stripe in the bright tag
 * colours would fade into the paper. The same values as in
 * `emerald-noctis.css` (dark) and `emerald-parchment.css` (light), which CSS
 * cannot import: `npm run check:colors` compares them, `tabColors.test.ts`
 * the dark set with `TAG_COLORS`.
 */
export const TAB_COLOR_SHADES: Record<'dark' | 'light', Record<TabColor, string>> = {
  dark: {
    green: '#00e699', violet: '#8347ff', blue: '#3b82f6', rose: '#f43f5e', amber: '#f59e0b', cyan: '#06b6d4',
    orange: '#f97316', purple: '#a855f7', pink: '#ec4899', teal: '#14b8a6', lime: '#84cc16',
  },
  light: {
    green: '#00a36c', violet: '#6a2ff0', blue: '#2563eb', rose: '#e11d48', amber: '#d97706', cyan: '#0891b2',
    orange: '#ea580c', purple: '#9333ea', pink: '#db2777', teal: '#0d9488', lime: '#65a30d',
  },
};
