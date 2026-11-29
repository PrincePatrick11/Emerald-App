import { readFileAsDataUrl } from './helpers';
import { EXPORT_UI_FONT } from './exportStyle';
import {
  EDITOR_FONT_SIZE_OPTIONS, FONT_OPTIONS, SCRIPT_FALLBACK_FONTS, fontStack,
  type EditorFontSize, type FontChoice,
} from '../themes/theme';

/**
 * The fonts of a PDF or HTML export: the app's, which ship with it and are
 * embedded into the file, or one installed on this machine, which is named
 * only and left to the system that opens the file. In a PDF the WebView that
 * prints it embeds whatever font it drew with, an installed one too; an HTML
 * file opened elsewhere falls back to `fontStack`'s serif chain.
 */

export const EXPORT_FONT_SIZES = EDITOR_FONT_SIZE_OPTIONS;

/** The font and size the entries' title and text are set in. */
export interface ExportTypography {
  font: FontChoice;
  size: EditorFontSize;
}

function appFont(id: FontChoice): (typeof FONT_OPTIONS)[number] | undefined {
  return FONT_OPTIONS.find((font) => font.id === id);
}

/**
 * The `@font-face` rules of an app font, its files inlined as data URLs — the
 * export document reaches no file of the app. Read from the app's own
 * stylesheet (`fonts.css`), so every weight and style the app has comes along
 * with its character ranges. Empty for an installed font.
 */
export async function embeddedFontCss(id: FontChoice): Promise<string> {
  const font = appFont(id);
  return font ? embeddedFamilyCss(font.label) : '';
}

/** The `@font-face` rules of a family the app ships (`fonts.css`), inlined. */
async function embeddedFamilyCss(family: string): Promise<string> {
  const faces: Array<{ rule: CSSFontFaceRule; base: string }> = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules: CSSRuleList;
    try { rules = sheet.cssRules; } catch { continue; }
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSFontFaceRule
        && rule.style.getPropertyValue('font-family').replace(/["']/g, '').trim() === family) {
        faces.push({ rule, base: sheet.href ?? document.baseURI });
      }
    }
  }
  const out = await Promise.all(faces.map(async ({ rule, base }) => {
    const url = /url\(\s*["']?([^"')]+)["']?\s*\)/.exec(rule.style.getPropertyValue('src'))?.[1];
    if (!url) return '';
    try {
      const response = await fetch(new URL(url, base));
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const data = (await readFileAsDataUrl(await response.blob())).split(',')[1];
      const prop = (name: string) => rule.style.getPropertyValue(name);
      return `@font-face { font-family: "${family}"; font-style: ${prop('font-style') || 'normal'}; `
        + `font-weight: ${prop('font-weight') || '400'}; font-display: block; `
        + `src: url(data:font/woff2;base64,${data}) format("woff2");`
        + `${prop('unicode-range') ? ` unicode-range: ${prop('unicode-range')};` : ''} }`;
    } catch (err) {
      // Without the file the fallback of `fontStack` steps in.
      console.warn('[export] font file not embedded', url, err);
      return '';
    }
  }));
  return out.filter(Boolean).join('\n');
}

/**
 * CSS that sets the entries in the font and size: `@font-face` rules of the
 * text font, of the UI font labels and chips are set in
 * (`EXPORT_UI_FONT`, `exportStyle.ts`) and of the script fonts both stacks
 * name (the runes; a few KB, only their own characters), and the custom
 * properties the export's stylesheet reads.
 */
export async function typographyCss({ font, size }: ExportTypography): Promise<string> {
  const faces = [
    await embeddedFontCss(font),
    font === EXPORT_UI_FONT ? '' : await embeddedFontCss(EXPORT_UI_FONT),
    ...await Promise.all(SCRIPT_FALLBACK_FONTS.map(embeddedFamilyCss)),
  ];
  return `${faces.filter(Boolean).join('\n')}\n:root { --doc-font: ${fontStack(font, 'serif')}; --doc-size: ${size}px; }`;
}
