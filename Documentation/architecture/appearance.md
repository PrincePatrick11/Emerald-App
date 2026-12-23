# Themes and Fonts

## Theming System

Emerald themes through CSS custom properties scoped to `html[data-theme]`. Two themes ship: **Emerald Noctis** (dark, default) and **Emerald Parchment** (light).

### Architecture

```
src/themes/
├── emerald-noctis.css      # Dark theme — :root and [data-theme='emerald-noctis']
├── emerald-parchment.css   # Light theme — [data-theme='emerald-parchment']
└── theme.ts                # ids, option lists, normalize* and apply* helpers
```

Each theme file defines the same set of custom properties, and components reference these instead of hardcoded colours. Noctis is attached to `:root` as well, so it is the visual default when no theme attribute is present.

Imported themes are described in [Custom Themes](../themes.md). The icon pack, chosen beside the theme, is described in [Icon Packs](../icon-packs.md).

### Token Strategy

| Tier | Prefix | Purpose | Examples |
|---|---|---|---|
| **Core surfaces** | `--bg-*` | App background, surface layers, elevated panels | `--bg-app`, `--bg-surface-1`, `--bg-surface-2`, `--bg-elevated` |
| **Text** | `--text-*` | Text hierarchy from primary to subtle | `--text-primary`, `--text-secondary`, `--text-muted`, `--text-subtle` |
| **Borders** | `--border-*` | Dividers and edges | `--border-soft`, `--border-strong` |
| **Interactive** | `--interactive-*` | Hover and active backgrounds | `--interactive-hover`, `--interactive-active` |
| **Accent** | `--accent*` | Primary action colour and contrast | `--accent`, `--accent-strong`, `--accent-contrast`, `--focus-ring` |
| **Component** | `--<component>-*` | Per-component tokens for complex UI | `--link-chip-*`, `--editor-*`, `--menu-*`, `--panel-*`, `--tab-*`, `--danger-*`, `--select-option-*`, `--linked-chip-*` |
| **Shell** | `--shell-*`, `--sheet-*` | The window frame and the rounded sheet on top of it | `--shell-bg`, `--sheet-bg`, `--sheet-border` |
| **Utility** | `--scrollbar`, `--code-bg` | Shared utility tokens | `--scrollbar`, `--scrollbar-hover`, `--code-bg` |

A new themed component defines its own tokens (e.g. `--my-component-bg`) in both theme files and references them from CSS — no hardcoded colours in component styles.

### Normalization Flow

The editor font and editor text size are the open vault's **appearance settings** (`AppearanceSettings` in `src/lib/vaultSettings.ts`, see [Vault Settings](storage.md#vault-settings)); the interface font, interface size, theme and language belong to the installation (`DeviceSettings` in `src/lib/deviceSettings.ts`, see [Device Settings](storage.md#device-settings)). Each value is normalized before it is applied:

```
device.json ('theme', 'customThemes'), or the localStorage boot mirror before it is read
    ↓  ('system' is first resolved to the light or dark theme last chosen, see below)
normalizeThemeSelection(raw, customThemes)
    ├─ raw is 'custom:<id>' of a theme in the list → return as-is
    ├─ raw is 'custom:<id>' of no theme here       → DEFAULT_THEME_ID ('emerald-noctis')
    └─ otherwise normalizeThemeId(raw)
         ├─ raw is a valid ThemeId → return as-is
         ├─ raw === 'light'        → 'emerald-parchment' (value from before theme ids)
         └─ anything else          → DEFAULT_THEME_ID
    ↓
applyTheme(selection, customThemes)
    ├─ a built-in theme → document.documentElement.dataset.theme = selection
    └─ a custom theme   → dataset.theme = 'custom', its tokens set on documentElement.style
```

`normalizeUIFont`/`normalizeEditorFont` (through `parseFontChoice`, see [Font System](#font-system)) follow the same shape; interface size and editor text size are checked by their descriptions in the settings catalog (`choiceSetting` with `numeric`, see [Vault Settings](storage.md#vault-settings)).

### Theme and appearance application

`applyAppearance(appearance)` in `store/settingsStore.ts` applies the vault's editor font and size and its area focus the moment they change — called from `loadForVault`, `update`, `clear` and `replaceSettings`, not from a `useEffect` in `App.tsx`. Theme, language and the interface's font and size go the same way through `store/deviceStore.ts` (`applyTheme`, `changeAppLanguage`, `applyUIFont`, `applyUIScale`):

```ts
// store/settingsStore.ts
async function applyAppearance(appearance: AppearanceSettings) {
  applyEditorFont(appearance.editorFont);
  applyEditorFontSize(appearance.editorFontSize);
  applyAreaFocus(appearance.areaFocus);
  // …then mirrors the editor's font and size into localStorage
}
```

- `applyTheme` sets `data-theme`, which activates the matching `html[data-theme='…']` rules.
- `applyUIScale` calls `getCurrentWebview().setZoom(scale / 100)`; it is a no-op outside Tauri (`isTauri` from `lib/platform.ts`), where `getCurrentWebview()` would throw.
- `applyEditorFontSize` sets `--editor-font-size` on `documentElement.style` directly — a number, not a small closed set worth a `data-*` selector.
- `applyAreaFocus` sets `html[data-area-focus]` (`frame` or `recede`), which the area styles read ([Shell Layout](../design.md#shell-layout)); it has no boot mirror — areas appear only after the vault's settings are applied, and without the attribute the default (frame) holds.

### Theme, font and size options

`ThemeId`, `FontId` (the shipped fonts; a setting is a `FontChoice`, see [Font System](#font-system)), `UIScale`, `EditorFontSize` and their option lists (`THEME_OPTIONS`, `FONT_OPTIONS`, `UI_SCALE_OPTIONS` — 90/100/110/120 — and `EDITOR_FONT_SIZE_OPTIONS` — 14/15/16/17/18/20/22) live in `src/themes/theme.ts`. The settings page's Design section renders the theme choice from them (`DesignThemes`, on top of the section), the settings the fonts (through `FontPicker`) and sizes, from their descriptions in the settings catalog.

### Like the system, reduced motion

**The theme setting is a `ThemeChoice`**: a theme id or `system`. Every option in `THEME_OPTIONS` (and every custom theme) has a `base`, light or dark; choosing a theme remembers it as `lightTheme` or `darkTheme` (`withTheme` in `store/deviceStore.ts`), and `system` shows the one of the two that `prefers-color-scheme` asks for (`resolveThemeChoice`, `shownTheme` in `lib/deviceSettings.ts`) — at first Parchment and Noctis. The store listens to the media query and switches live; `index.html`'s boot script resolves `system` the same way from the mirror keys `theme-light`/`theme-dark`, so the first frame is right.

**Reduced motion** (`reduceMotion`, a device setting) sets `html[data-reduce-motion]`; the last rules of `index.css` switch every animation and transition off under it, on top of the system's `prefers-reduced-motion` — except the spinners (`.animate-spin`; a stopped one looks like a hang) and the loading screen, which `public/splash.css` calms on its own as under the system's setting, before the first frame too: `index.html` sets the attribute from the `reduce-motion` mirror —, and give the two effects that carry meaning (a tab asking for attention, a block just revealed) a still form. Code that animates from script asks `prefersReducedMotion()` in `themes/theme.ts`, which answers for both.

### Tailwind bridge

Many components use Tailwind utilities with hardcoded stone/jade colours, so `src/index.css` has a large bridge section that overrides those classes under each `html[data-theme='…']` selector (`.bg-stone-900`, `.text-stone-100`, `.border-stone-700`, …). Both themes need it — Noctis for jade accent adjustments and component refinements, Parchment for the full light-mode mapping.

The Parchment bridge is organised into feature-scoped comment blocks at the end of `src/index.css`. New controls with hardcoded Tailwind classes add their overrides to the block of their feature rather than scattering them through the file.

### Adding a new theme

1. Create `src/themes/emerald-<name>.css` with all required custom properties (copy an existing file).
2. Add the id to the `ThemeId` union in `src/themes/theme.ts`.
3. Register it in `THEME_OPTIONS`, and add any legacy mapping to `normalizeThemeId`.
4. Import the CSS file from `src/main.tsx`.
5. Add Tailwind bridge overrides in `src/index.css` under `html[data-theme='emerald-<name>']`.
6. Extend the inline boot script in `index.html`, which maps the stored theme id itself (see [Loading Screen and Boot Order](shell.md#loading-screen-and-boot-order)).

### Shared style constants

Repeated Tailwind class chains go into **`src/lib/styleClasses.ts`** (currently `OP_PROP_SELECT_CLASSES`) — extend it rather than copying a chain again (see [`components.md`](../components.md)).

## Font System

Two independent font selections plus an editor text size, applied through CSS custom properties on `html`:

```
src/themes/theme.ts          # FONT_OPTIONS (with `serif`), FontChoice, fontStack,
                             # parseFontChoice, DEFAULT_UI_FONT_ID, DEFAULT_EDITOR_FONT_ID,
                             # EDITOR_FONT_SIZE_OPTIONS, DEFAULT_EDITOR_FONT_SIZE,
                             # normalize*/apply* for fonts and size
src/index.css                # --font-ui, --font-editor, --editor-font-size defaults
src/fonts.css                # @font-face rules (generated, see below)
src/lib/vaultSettings.ts     # editorFont, editorFontSize, areaFocus in AppearanceSettings (uiFont, uiScale: DeviceSettings)
src/lib/systemFonts.ts       # the installed fonts' names, asked for once per start
src/hooks/useSystemFonts.ts  # the hook the font choices read them through
src-tauri/src/system_fonts.rs  # `system_font_families`: reads them, once per start
src/components/ui/FontPicker.tsx  # the choice: shipped fonts, then installed ones, with a search
```

**A font setting** (`FontChoice`) is either a shipped font's id (`'lora'`) or an installed font as `'system:<family name>'`. `parseFontChoice` accepts both; an installed one stays valid while this machine lacks it — the vault may come from another one — and only an empty, over-long (200) or control-character name is refused. `normalizeUIFont`/`normalizeEditorFont` fall back to the defaults for anything it refuses, the export menu's remembered font to the editor font.

**The installed fonts.** `system_font_families` reads the family names the way the WebView matches them — DirectWrite's system collection on Windows (the English name where a family has one), `CTFontManagerCopyAvailableFontFamilyNames` on macOS, nothing on Linux — sorted, without duplicates and without the system's hidden names (a leading `.` or `@`), and keeps them for the rest of the run; `loadSystemFonts` asks once per start as well and leaves out the shipped fonts' names. A font installed meanwhile shows after a restart.

**Application flow.** `applyAppearance()` (see [Theme and appearance application](#theme-and-appearance-application)) calls `applyUIFont`/`applyEditorFont`, which set `--font-ui`/`--font-editor` inline on `documentElement` to `fontStack(choice, 'sans' | 'serif')`, and `applyEditorFontSize`, which sets `--editor-font-size` the same way.

**The font files ship with the app.** The eight typefaces come from `@fontsource` packages, never from the network, so the CSP names no remote origin (see [`security.md`](../security.md#content-security-policy)). `src/fonts.css` holds their `@font-face` rules and is imported in `src/main.tsx`; Vite bundles the `woff2` files (about 1.7 MB, `latin` and `latin-ext` only, `font-display: swap`). Beside them one script font ships: Noto Sans Runic (`@fontsource/noto-sans-runic`, OFL), only its Runic subset (U+16A0–16F8, about 7 KB) — none of the eight has the rune signs the bindrune block shows.

The file is generated: `npm run fonts` runs `scripts/make-fonts-css.mjs`, whose `FONTS` map lists package and weights. The packages' per-subset stylesheets carry no `unicode-range`, so two side by side would cover each other; the script takes the rules from the complete files and keeps the two subsets. A new typeface or weight means `FONTS`, the package, `npm run fonts`, and `FONT_OPTIONS` in `theme.ts`, with `serif` set right — it picks the fallbacks. A script font is listed in `SCRIPT_FONTS` with its own subsets instead, and named in `SCRIPT_FALLBACK_FONTS` (`theme.ts`); it is not selectable.

**Fallbacks.** `fontStack(choice, fallback)` is the one place a `font-family` is built: a shipped font is followed by the script fonts (`SCRIPT_FALLBACK`: `"Noto Sans Runic"`, which by its `unicode-range` draws only what the chosen font lacks of its script) and its own kind's fallbacks (serif: `Georgia, serif`; sans: `"Segoe UI", system-ui, sans-serif`); an installed font, whose kind is unknown, by those of the place it is used in — `serif` for the editor and the exports, `sans` for the interface. So a missing installed font leaves the editor serif and the interface sans. Family names are written through `cssString` (`lib/helpers.ts`), every character outside letters, digits and plain punctuation as a CSS hex escape — the name comes from a `settings.json` that may come from elsewhere, and the exports write it into a `<style>` element it must not end.

**The choice** (`FontPicker`, see [`components.md`](../components.md)) lists the shipped fonts under "Included" and the installed ones under "On this computer", with a search over both and a sample in each font beside its name (the name itself stays in the interface font, so a symbol font is still readable). A chosen installed font this machine lacks stays at the top of its group, marked "not installed", and the trigger says so too.

**CSS variable mapping.**

- `--font-ui` is applied to `body` (all UI chrome).
- `--font-editor` is applied to `.tiptap`, `.entry-view-title` and block text — the editor, entry titles in every detail view, and read-mode body text. There is no separate heading font.
- `--editor-font-size` is applied wherever editor and field text should track the setting, independent of the font.

**Defaults.** UI font **Inter**, editor font **Lora**, editor text size **17px**. Invalid or missing values fall back to these via `normalizeUIFont()`/`normalizeEditorFont()` and the settings catalog's check of the text size.

**Exports.** PDF and HTML set an entry's title and text in the editor font and text size by default; the export menu's Advanced level offers the same `FontPicker` — shipped and installed fonts — and the same sizes (`src/lib/exportFonts.ts`). An app font is embedded: `embeddedFontCss` reads its `@font-face` rules from the loaded `fonts.css`, fetches each `woff2` and inlines it as a data URL with its weight, style and `unicode-range`; the export's stylesheet reads `--doc-font` (`fontStack(font, 'serif')`) and `--doc-size`. An installed font is only named: in a PDF the WebView that prints it embeds it like any font it draws with (verified on Windows); an HTML file is not given it — licence and size — so where the reader lacks it the serif fallbacks take over, which the menu says under the choice when HTML is the format.
