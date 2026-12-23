# Design

**This file is a specification, not an inventory.** [Binding Rules](#binding-rules) applies to new and touched code. [Open Points](#open-points) lists where today's code still contradicts those rules — the code still wins there, but the direction is settled. The [Appendix](#appendix-inventory-and-traps) records the actual values and the traps of the theming system.

Deviations are allowed. They need a comment at the deviating place in the code, not an addition to this file.

For the *components* (which shared building blocks exist, when to use them) see [`components.md`](components.md). For the *architecture* of the theming system (CSS custom property tiers, normalisation flow, Tailwind bridge) see [`architecture.md`](architecture/appearance.md#theming-system).

---

## Binding Rules

### Colour

**Exactly one source: the theme CSS variables.** `--accent`, `--text-*`, `--border-*`, `--bg-*`, `--panel-*`, `--menu-*`, `--search-*` and the rest. Both theme files define the same set of properties, and they are the only thing guaranteed to look right in both themes.

**Raw Tailwind palette classes are not allowed.** `npm run check:colors` fails on them. `tailwind.config.js` maps semantic names to the tokens: `text-primary`, `text-secondary`, `text-soft`, `text-muted`, `text-subtle`, `text-raise`, `text-accent`, `text-on-accent`, `bg-well*`, `bg-accent-*`, `border-edge*`, `border-accent-edge`, `shadow-menu`. A colour that fits none of them gets a token in all theme files first.

**Exactly one accent: jade.** `tone="amber"` is for the edit action in row action bars only. A further accent tone needs a theme token first.

**Red means destructive, nothing else.** Via `Button variant="danger"` or `tone="danger"`, not via a per-site red treatment of its own.

**Text holds 4.5:1 against its surface, in both themes.** Icons, control borders and focus rings that carry meaning hold 3:1. Remaining exceptions are [Open Point 4](#open-points). Parchment's solid jade (`#159165`) with its light text is 3.84:1, kept deliberately: a darker green looked worse, and the labels on it are short.

**A new component adds its tokens to both theme files in the same commit.** It uses the general tokens first and adds its own only where a value really differs. New rules in `index.css` take tokens, not hex literals; the older per-theme rules there still hold some ([Open Point 2](#open-points)).

**Tokens are the contract with a theme.** A [custom theme](themes.md) sets colours only. Spacing, layout, radius and fonts stay fixed, so that any theme still works and still reads as Emerald. A new colour token needs a derivation in `src/themes/customTheme.ts`. `tools/themes/test-garish.css` is the check for this: anything still brown, grey or jade under it is not coming from a token.

### Typography

- **UI**: `font-sans` — Inter by default, switchable in settings.
- **Editor**: `font-serif` — Lora by default, configured separately.
- Applied through `--font-ui`/`--font-editor`, set inline on `<html>` (`applyUIFont`/`applyEditorFont`), never through a direct `font-family` in a component.
- Eight selectable fonts ship with the app — nothing is fetched from the network. A ninth, Noto Sans Runic, is no choice: it stands after the chosen font in every stack and draws only the runes, which none of the eight has. Beside them, any font installed on the machine can be chosen (`FontPicker`); where it is missing, the place's serif or sans fallbacks stand in. `src/fonts.css` is **generated** (`npm run fonts`) and never edited by hand; another font or weight means the `FONTS` list in `scripts/make-fonts-css.mjs`, the package in `package.json`, **and** `FONT_OPTIONS` in `src/themes/theme.ts` — all three or none. See [Font System](architecture/appearance.md#font-system).
- `public/splash.css` (the loading screen's styles, see [Loading Screen and Boot Order](architecture/shell.md#loading-screen-and-boot-order)) holds hand-kept copies: `--splash-bg` / `--splash-gem` mirror `--shell-bg` / `--accent` from `src/themes/*.css` — change one, update the other. `--splash-bg` is copied once more as `backgroundColor` in `src-tauri/tauri.conf.json` and the three `tauri.{windows,macos,linux}.conf.json` (never `tauri.dev.conf.json` — see [Per-platform Tauri configs](build.md#per-platform-tauri-configs)), so the window's pre-paint frame is dark instead of white.
- `font-mono` is the system's monospace, for inline code and recovery keys only. No monospace font is bundled.

Size is a fixed scale. 11px is the floor; weights are 400, 500 and 600, and bold is for headings and `.label-xs`, not for emphasis in running UI text. Digits that line up in columns get `tabular-nums`.

| Style | Size / line | Weight | Font | For |
| --- | --- | --- | --- | --- |
| `text-2xl` | 24 / 32 | 600 | editor | entry and view titles (`.entry-view-title`) |
| `text-lg` | 18 / 28 | 600 | editor | empty-state title |
| `text-sm` | 14 / 20 | 400 | UI | list rows, modal text |
| `text-[13px]` | 13 / 18 | 400 | UI | sidebar values, empty-state sentence |
| `text-xs` | 12 / 16 | 400–500 | UI | buttons and menu items (500), dates and counts (400) |
| `.label-xs` | 12 / 16 | 600 | UI | uppercase section headings |
| `text-[11px]` | 11 / 14 | 600 | UI | `tone` buttons, dense meta rows |

Editor text is 17px by default (14–22 in settings) with `leading-relaxed` (`--type-body-leading`); its headings are `em`-sized so they grow with it, by the steps `--type-h1-scale` (1.6), `--type-h2-scale` (1.3) and `--type-h3-scale` (1.1). Blocks take the editor's type rather than sizes of their own, through `.type-body`, `.type-h1`–`.type-h3`, `.type-strong`, `.type-mark` and `.type-caption` (`--type-caption-scale`, 0.82 — a caption, the one step the editor itself lacks); see [blocks.md → The shell](architecture/blocks.md#the-shell-and-the-settings-field).

**Readable line length.** An entry's page (title, tags, blocks) and a library page (template, user-built block, language, a view's page: head and body) stand in a centred column of `38 × --editor-font-size` (646px at 17px, about 80 characters of Lora; 710px with its 32px padding on each side), so a line holds the same number of characters at every text size; reading and editing share it, the blocks' edge handles stand in its padding, and the header row above keeps the full width. A narrower area uses its full width. The body's scroll area keeps the scrollbar's room at its right (`scrollbar-gutter: stable`) so the column does not shift when the body starts to scroll; the price is that in a wide window the body column stands a constant 3px left of title and tags, where room on both sides would indent a narrow area's text by 6px. Switchable in the settings (`editor.readableLineLength`, on by default); the entry page and the library pages use it. Views and lists (`ListPage`: every view and collection, Tasks, Trash) use the same column at `55 × --editor-font-size` (935px at 17px, 999px with its padding), so a grid of three cards keeps about 300px a card; one width for all four layouts, so switching them does not move the title. Their head (search, display, sort, filter, "New") keeps the full width, the title stands in the column. The column's measure is a custom property on `.entry-page` (`--entry-column-measure`: 38, on `.list-page` 55).

### Border Radius

Four steps, each with a responsibility. Not chosen by feel:

| Step | For |
| --- | --- |
| `rounded-md` | small controls: inputs, chips, icon buttons, list rows, tiles |
| `rounded-lg` | buttons and **floating surfaces**: menu, popover, toast, dropdown |
| `rounded-xl` | surfaces that carry content: `.panel`, `.panel-interactive`, `.modal-card` |
| `rounded-full` | genuinely round elements only: dots, avatars, the track and thumb of a `Switch` |

`rounded-sm` stays reserved for decorative miniature surfaces below ~16px (colour swatch, resize handle, image thumbnail) — `rounded-md` would be visibly too round there. It is not a general step.

What decides is **what an element is**, not how large it is: `ContextMenu` and `UndoToast` are both small floating overlays and therefore belong on the same step (`lg`).

Bare `rounded` (4px) is not a step; it becomes `rounded-md`.

One deliberate exception: the quiet surface of the building block being edited (`--block-surface-radius: 10px`) sits between `lg` and `xl` — it carries content, but as a surface without a frame its corners stay quieter than a card's, like the sheets (`--sheet-radius: 10px`).

### Depth

Four levels. Only what floats casts a shadow.

| Level | What | Surface | Shadow |
| --- | --- | --- | --- |
| 0 | frame | `--shell-bg` | none |
| 1 | sheet and panels | `--sheet-bg`, `--panel-bg`, with an edge | none |
| 2 | menu, popover, toast; a folded area floating over a narrow window | `--menu-bg`, with an edge; the area's sheet | `--menu-shadow`; `--float-shadow` |
| 3 | modal | `--shell-bg` with `--menu-border`, holding a sheet (`--sheet-bg`, `--sheet-border`) | `shadow-2xl` |

Stacking is `z-10` within a column, `z-50` for modals and `z-[9999]` for overlays, nothing else.

### Icon Sizes

Four steps for UI icons (the `size` prop):

| px | Level |
| --- | --- |
| `18` | rail — navigation level |
| `16` | title bar, modal headers, primary actions |
| `14` | default: lists, buttons, panels |
| `12` | dense meta rows, chips, badges |

Nothing is interpolated in between — 13 and 11 are not steps. Large icons in empty states and illustrations (32–40px) are decorative and exempt from the scale.

Colour is inherited from the surrounding text colour, not set through a `color` prop on the icon.

**Icon packs.** Which drawing the symbols take is a device setting (Settings → Design → Icons): lucide's own, the default, or Emerald's own set, the "emerald cut"; a pack can also be imported, see [Icon Packs](icon-packs.md). Size, colour and spacing are the same for every pack.

**The emerald cut.** `lib/emeraldIcons.ts` holds one path per symbol on lucide's 24×24 grid: stroked at 1.75 with round caps and joins, no fill. Where lucide rounds a box's corner, these cut it at 45° (2 units on a frame, 1 to 1.5 on small shapes); what is round stays round. Each symbol is drawn as large as the lucide icon it stands for (the longer side of the drawing matches), so the two packs sit at the same size. It has a path for every symbol the interface shows, the Altar and Rune block icons included.

### Heights and Spacing

**Bar heights:**

- `h-10` (40px) — window chrome: the title bar, which also holds the tab strip.
- A list's head (`.view-header`, see [Shell Layout](#shell-layout)) is no fixed bar: at least 44px (36px in the left side area), growing with its 30px buttons.
- An area's own strip head (`.area-head`) is 40px like the title bar.

The split is deliberate: the title bar is window chrome, the list's head a slim tool row inside the sheet; neither borrows the other's height.

The frame beside the sheet has no bar: the entry list's search field and the rail's first button start at the sheet's top edge, on one centre line.

Size tokens in both theme files: `--tab-pill-h` (30px, `TabBar`) and `--control-h` (30px, the edit bar's buttons). `RailButton` is 32×32 (18px icon, `p-1.5`, a 1px frame holding room for the active accent); in the shorter title bar, `.titlebar .rail-button` is 30×30 with a 16px icon.

**Tab bar** (`tabs/TabBar.tsx`, `tabs/TabItem.tsx`), one per area: for an area at the top inside the title bar, above that area and flush with its sheet's left edge, with no divider — the title bar is part of the frame; for an area further down in its head (`.area-head`, 40px like the title bar, a `--sheet-border` line beneath). After the "+" a pill-height square of the same kind opens the area's menu:

- Tabs are `--tab-pill-h` pills, `rounded-md`, `flex-[0_1_180px]` — 180px until the strip is full, then shrinking together before the list scrolls: an idle tab down to its icon (36px; the title goes below ~80px and stays the tooltip), the active one to 64px with its × (title gone below ~110px). No edges: idle tabs have no surface (`--text-subtle`, `--tab-pill-hover` on hover), the active tab a light one (`--tab-pill-active`, `--text-primary`), no accent edge. The × is always visible on the active tab, on hover for the rest (not on an idle tab narrower than ~80px). A tab's colour is a 2px rounded stripe at the pill's bottom, 10px in from its edges (9px under a pinned tab's icon), full on the active tab and at 70% on the others; its value comes from the settings' tab colours, drawn a step darker (80%) on a light theme. A 1px `--edge-strong` divider, 16px high, separates the pinned tabs from the others. The "+" is a pill-height square of the same kind.
- The space before the tabs and the trailing filler stay free to drag the window; the gaps between pills deliberately do not, since a click there right after a tab click would count as a double-click and maximise the window.
- Dragging a tab moves the pills by `transform` only (`useTabReorder`): the others step aside with `SHIFT_TRANSITION` (230 ms ease-out), the dropped pill glides into its place; the drag adds no other motion.
- Focus rings sit *inset*, since the scrolling list clips anything beyond a pill.

**Views share one structure.** Whatever a view lists, the same four rules apply:

- **One row:** symbol and name on the left, metadata on the right, 44px tall (`h-11`, `ListItem`/`ListRow` with `RowContent`), 6px apart. A row's second line does not exist; what would go there is metadata.
- **One group heading:** `CollapsibleGroupHeader`, 24px, for a category, a month and a whole section alike.
- **Actions in the context menu:** rename, duplicate, delete. No row carries a permanently visible amber or red button. A permanent delete asks in the row (`InlineConfirm`).
- **One head order:** search, Display (layout, preferences, grouping), Sort, Filter, extra actions, the primary action. What a list does not have falls away; preferences of the view (`displayToggles`) belong to the Display menu, under the layout.

The exceptions, each for a reason:

- **Tasks** have no layout choice, since subtasks and inline editing have no card to live on; the view section holds only "Show completed". The checkbox and the subtask chevron come before the name. Add subtask and link appear on hover, because a task is worked on from its row — placed after the line of tags and links, so appearing they make that line give way to "+N" — down to "+N" alone — while the title keeps its full room; the priority flag stays visible. Rename and delete stay in the menu.
- **Categories** have a drag handle under the sort "Custom order", because that order is the hand-dragged one; with a search or a filter on, the handle stays away. **Tags** have a chevron and a colour dot in the list, because a tag opens in place and its colour is its value.
- **Trash** rows carry a checkbox and select on click, and a jade Restore button, since restoring is what the page is for. Deleting for good stays in the menu.
- **Built-in blocks** are rows without hover, since nothing opens from them.
- The **"+"** in a group heading stays visible: it is jade, creates rather than alters, and belongs to the group.

**Horizontal padding has exactly one source per column.** The column's outer container sets it; the panels inside add no `px-*` of their own. In the properties window that is its body (`.properties-float-body`, `p-3`) — if a panel adds its own padding again, its rows end up visibly indented differently from the buttons above them.

**Spacing scale:** 2, 4, 6, 8, 10, 12, 16, 20, 24 and 32px (Tailwind `0.5`, `1`, `1.5`, `2`, `2.5`, `3`, `4`, `5`, `6`, `8`). `2.5` is for icon-to-label in menu and list rows. An arbitrary value needs a comment. Usual places: `px-8` for main-area content columns (`View`'s content, `EntryDetailFrame`), `px-3`/`p-3` in the sidebars, `px-5 py-2.5` in modal bars (`.modal-header`, `.modal-footer`), `.modal-body` (`px-3.5 py-4`) in modal bodies.

### States

**Focus must be visible in both themes.** A new focusable element without a `:focus-visible` rule in *both* theme blocks is unfinished. `--focus-ring` exists for exactly this.

**Disabled runs through the shared `:disabled` rule** (`opacity-50 cursor-not-allowed pointer-events-none`), not through a colour of its own. A menu row is dimmed the same way, through `opacity`, rather than given a colour.

**A tooltip for a disabled control sits on a wrapper.** A disabled `Button` carries `pointer-events-none`, so a `title` on the element itself never shows. When the reason is the point — the sigil-locked Edit button — the tooltip belongs on a wrapping `<span>`. (A hand-written button without that class can keep its own `title`.) A group of inputs locked as a whole (the read-only settings of a copy of one of your own blocks) is a disabled `<fieldset>` dimmed to `opacity-50` with its hint above or as its tooltip.

**Active/inactive toggles use `Button`'s `tone` mode**, not a ternary in the `className` template. The base variants (`primary`/`secondary`/`ghost`/`danger`) have no active state; `tone` does. Documented exception: `EditorToolbar`'s `ToolbarBtn`, not a generic action button.

**Hover changes the surface, active also changes the meaning.** Active shows jade; something merely hovered stays neutral (`--interactive-hover`). This holds for menu rows too: a hovered row is neutral (`--menu-item-hover-*`), the chosen one — the current emoji, the selected option — is jade (`--menu-item-active-*`). The entry reached by the arrow keys in a menu — context menu (`.context-menu-item`) or title bar menu (`.menu-item`, also used by the template picker and the `/` list) — takes the hover fill, with no ring; under forced colours, which drop backgrounds, both get a 2px `Highlight` outline.

**Motion:** 150ms for colour changes and hover (`transition-colors duration-150`), 200ms for what changes the room, such as sidebars and fades. Nothing bounces or blinks for attention; dragging tabs is the exception.

**Animations respect `prefers-reduced-motion`** and live as a class in the stylesheet, never as an inline style: an inline style beats every rule in the stylesheet and with it the opt-out.

---

### Exports

PDF and HTML exports do not read the theme variables — an export is a file of its own. Their colours (copies of Parchment and Noctis), fonts, sizes, spacing and radii are kept together at the top of `src/lib/exportStyle.ts`, the one place to change how an export looks; see [The export menu](architecture/shell.md#the-export-menu).

## Open Points

Where the code contradicts the rules above today. No prioritisation — each point names the rule, the violation, and what resolving it would cost.

**1. Icon sizes 7 and 8.** Three tiny indicators sit below the scale. *Cost: decide each one; they may be genuine exceptions needing a comment.*

**2. Per-theme component rules with hex values.** `index.css` still has about 210 `html[data-theme=…]` rules for individual components with literal colours. They keep Noctis and Parchment as they are; a third theme falls back to the token-based base rules, so nothing breaks. *Cost: move them onto tokens when a component is touched.*

**3. `LinkPickerModal`'s six tabs are a hand-written button, not `TabIconButton`.** `TabIconButton`'s active state is wired to the stone tone the sidebars use; the picker needs the jade tone the modal is themed in, and the component has no tone variant for that yet. The deviation is commented at the definition (`LinkPickerModal.tsx`). *Cost: add a `tone` prop to `TabIconButton`, then switch the picker over.*

**4. Contrast of `--accent` as a fill mark.** `--accent` itself stays `#008a57` in Parchment (3.99:1 against the sheet), which holds 3:1 for icons and marks. Text uses `--accent-text`. *Cost: none unless it gets used for text again.*

**5. The start page's choices are hand-written.** The theme cards (`.start-theme`, a small picture of the theme and, for a custom theme, a remove button) and the design card's theme dots (`.start-theme-dot`) and the vault tiles (`.picker-tile`) set their active state through a `className` ternary rather than `Button`'s `tone`: neither is a generic action button, and `SettingsChoiceButton`'s chips do not fit a card with a picture and a remove action. *Cost: a card variant of `SettingsChoiceButton`, then switch the theme cards over.*

---

## Appendix: Inventory and Traps

### Colour Values

**Theme variables** (`src/themes/emerald-noctis.css`, `emerald-parchment.css`). Both files define the same 170 properties, including the edit sidebar's `--field-*`, `--primary-solid-*` and `--danger-soft-*` tokens `Button`'s `--tone-*` and the Settings' `--choice-*`. Core values:

| Property | Emerald Noctis (dark) | Emerald Parchment (light) |
| --- | --- | --- |
| `--bg-app` | `#15110d` | `#f7efdf` |
| `--text-primary` | `#f5f5f4` | `#2c2014` |
| `--text-subtle` | `#8a837d` | `#775c41` |
| `--accent` | `#00c47f` | `#008a57` |
| `--accent-strong` | `#00a066` | `#006941` |
| `--focus-ring` | `rgba(0, 196, 127, 0.42)` | `rgba(0, 138, 87, 0.34)` |
| `--selection-bg` (marked text, also drawn by the editor over images) | `rgba(0, 230, 153, 0.25)` | `rgba(0, 138, 87, 0.22)` |
| `--warning-text` | `#e2a854` | `#a75924` |
| `--danger-text` | `#f87171` | `#b63f32` |
| `--panel-bg` | `rgba(38, 32, 27, 0.78)` | `#f7eddb` |
| `--menu-shadow` | `0 14px 36px rgba(0,0,0,0.35)` | `0 18px 36px rgba(96,63,30,0.2)` |
| `--float-shadow` (the floating folded area: a 1px ring, a near and a far shadow) | `0 0 0 1px rgba(113,94,77,0.35), 0 4px 12px rgba(0,0,0,0.3), 0 18px 44px rgba(0,0,0,0.45)` | `0 0 0 1px rgba(146,107,68,0.22), 0 6px 16px rgba(96,63,30,0.16), 0 22px 48px rgba(96,63,30,0.26)` |
| `--area-focus-frame` / `--area-focus-frame-faint` (the focused area's frame, plain / with "Frame and recede") | `--accent` at 45% / 30% | `--accent` at 80% / 55% |
| `--shell-bg` | `#100d0a` | `#ecdec7` |
| `--sheet-bg` | `#1c1712` | `#faf3e6` |
| `--sheet-border` | `rgba(87, 83, 78, 0.35)` | `rgba(145, 108, 70, 0.28)` |

The tab strip has no background of its own — it lies on the frame (`--shell-bg`), like the title bar, the rail and the left sidebar (see [Shell Layout](#shell-layout)).

Deliberately **not** tokenised: the Fluent red of the close button (`#c42b1c`, active `#b2231a`). It is identical in both themes — a token would only be a second place to maintain the same value.

### Specificity Traps

Two traps of the theming system, both verified through computed styles in both themes. They hit **every** new state variant on an existing class, not just the places where they were discovered.

**1. Theme overrides beat modifier classes.** `html[data-theme=…] .panel` has specificity 0-2-1. A single-class modifier rule such as `.panel.is-active` (0-2-0) loses against it regardless of declaration order.

**2. Unlayered rules come later in the output.** Tailwind 3's `@layer` is not a native CSS cascade layer: it only moves its rules to where the matching `@tailwind` directive sits, at the top of `index.css`. Every rule written outside a `@layer` block — all the `html[data-theme=…]` overrides further down — therefore comes *after* `@layer components` and wins at equal specificity. Specificity itself still decides as usual: a layered rule with a higher specificity does win (measured with `getComputedStyle` in both themes). A review finding of the form "layered loses against unlayered" has to be measured before anything is moved.

Consequence: a new "active" variant on a `.panel` card needs either a selector that outranks the theme override, a rule placed after it outside any `@layer` block, or must forgo `.panel` entirely. Examples:

- The vault picker's `.picker-tile*` forgo `.panel-interactive` and are classes of their own on its tokens, so the open vault's tint applies in both themes.
- `.color-swatch`'s focus outline and chosen ring are written as `html[data-theme] .color-swatch…`, to stay above the generic `button:focus-visible` rule of Parchment and custom themes, which would swap them for its halo; the chosen ring doubles the class so that it also wins over the focus rule's `box-shadow: none`.
- `.row-target` marks the row a search hit points at, the task open in its dialog, or a category being dragged, using `outline` rather than `background`/`border`/`box-shadow` — all three would be overridden by `html[data-theme=…] .panel-interactive`.

`.search-match` and `.row-target` carry an `rgba()` fallback with their `color-mix()` behind `@supports`, for WebKitGTK before 2.40. The other `color-mix()` sites (vault picker rows, `.input-field`, …) have none yet.

### Overlays and Portals

**Everything floating that can sit inside a sidebar or scroller hangs off `document.body` via `createPortal`** and positions itself with `position: fixed` in viewport coordinates: `Modal` (global search's `SearchModal`/`SearchResultList` render inside its body rather than portalling separately), `ContextMenu`, and `GlyphPicker` (`EmojiPicker`, `ViewSymbolPicker`). `Dropdown` does so only with its `portal` prop, and `UndoToast`, which is global, renders in place with `position: fixed`. `MenuDropdown` is the deliberate exception: it renders in place with `absolute` + `z-[9999]`, which works because the title bar sits above both stacking contexts described below.

The reason is the same for all of them: `.app-sidebar` and `.app-main` carry `position: relative; z-index: 1` in both themes and are therefore **sibling stacking contexts**. An overlay rendered inline in the sidebar loses against the later-painted main area no matter how high its `z-index`. On top of that, the nearest ancestor with `overflow` clips the popover — in the vault picker, for instance, its scrolling list.

The overlay layer is uniformly `z-[9999]`, one step above modals (`z-50`).

Two things follow that are easy to forget:

- **The outside-click handler must check trigger *and* popover** — as a portal child the popover is no longer a DOM descendant of the trigger.
- **A new menu is placed through `lib/menuPlacement.ts`** (`useMenuPosition` with `anchoredStyle`, `pointPlacement` for a menu at the cursor; the few still placed by hand are listed in [`components.md`](components.md)). Where the menu asks for it (`follow: 'track'`/`'track-all'`) it recalculates on `resize` and on `scroll` with `capture: true`, so scrolling ancestors are caught too; others stay put (`none`), close on a resize (`{ close }`) or, for a portalled `Dropdown`, on a scroll of the page behind it (its own listener). Popovers flip upwards when there is too little room below, and shift away from the window edge. `ContextMenu` additionally clamps rather than only flipping, so a menu taller than the click's Y offset never gets a negative `top`. A field that should take the focus on opening carries `data-autofocus` — `autoFocus` fires while the menu is still hidden to be measured, and does nothing.

### Keyboard

**Escape is caught in the capture phase inside `GlyphPicker` (behind `EmojiPicker` and `ViewSymbolPicker`), with `stopPropagation()`.** `Modal` registers its own Escape handler on the document as well, but in the bubble phase, and it is always already mounted when the picker mounts. Without the interception, an Escape inside an open picker would always be won by the modal — closing the whole dialog along with the edit in progress instead of just the picker.

**Global search has no outside-click listener of its own.** `SearchModal` is a plain `Modal`, so dismissal is `Modal`'s job; there is no drag region inside the modal for Tauri's `drag.js` to race against, so no capture-phase `mousedown` trick is needed.

**Each title-bar menu button owns its own `MenuDropdown`** (no shared `role="menubar"`): click or Down opens it, Up/Down (wrapping), Home and End move within it (`moveMenuFocus` in `lib/menuKeys.ts`, shared with `ContextMenu` and the view head's menus), Right/Left open and close submenus, Escape or an outside click closes it. Only a menu opened by keyboard pulls focus into the panel — opened by mouse the focus stays put, otherwise the editor would lose its selection and Cut/Copy would have nothing left to act on.

**Search field and results list form a combobox pattern** (`role="combobox"`, `aria-expanded`, `aria-controls`, `aria-activedescendant`): focus stays in the field, the arrow keys only move the highlight in the list. Keyboard and mouse selection are a single state (`aria-selected`), with no separate `:hover` alongside — otherwise two rows could look selected at once.

### Shell Layout

**Frame and sheet.** The title bar, the rail and the left entry list all sit on `--shell-bg` with no dividers between them and no gradients — together they read as one frame. Each area with tabs is a rounded "sheet" (`--sheet-bg`, `--sheet-border`, `--sheet-radius: 10px`) on top of that frame, inset by `--sheet-inset` (6px) on the right and bottom; between two areas a gap of the same 6px is the divider (`.area-divider`), showing a rounded 4px `--accent-wash-strong` strip on hover like the entry list's handle. A tab dragged to dock shows the target as an `--accent-wash` surface with an `--accent` edge (`.tab-dock-zone`) and itself as a small raised pill at the pointer (`.tab-dock-ghost`); an area folded away for a narrow window floats with `--float-shadow` (`.area-floating`, 12px clear of the title bar and the window's bottom edge). A custom theme gets both tokens by its base. The radius is one step under `rounded-xl` on purpose: the sheet is window surface, not a panel sitting on one, and a softer radius would balloon the corners against the frame.

- `.app-sheet-main` carries the sheet's background, border and radius.
- **The area worked in** stands out only while more than one area is drawn (`data-focused` on its sheet, `data-idle` on the others; alone, a sheet has neither). Settings → Areas & Tabs (`appearance.areaFocus`, mirrored as `html[data-area-focus]`) chooses how. *Frame* (default): a 1px inset frame in `--area-focus-frame`, drawn by a `::before` over the content so it follows the rounded corners and no head covers it. *Frame and recede*: the frame in `--area-focus-frame-faint` plus an 18px glow at 8%, the other sheets' content at 80% opacity, and the active tab of that area's strip (`.tabbar[data-focused]`, in the title bar or the area's head) underlined with a 2px `--accent` line at its bottom, beneath the colour stripe's place.
- The left inset applies only when nothing sits left of the sheet — once the rail and the entry list are both collapsed (`.app-sheet-frame-free-left`); otherwise the frame's own left edge provides it.
- The splash and pre-paint colours match `--shell-bg` (see [Typography](#typography)), so the loading screen hands off to the frame without a visible seam.

**Title bar** (`TitleBar.tsx`, `h-10`; structure in [Window Chrome](architecture/shell.md#window-chrome)). Flexbox, not a centring grid: the left and right groups are `flex-shrink-0`, the space between holds the tab strip. Every trigger is an icon-only `.titlebar .rail-button`, so nothing has to fold or be measured as the window narrows — no `ResizeObserver`, no language-dependent breakpoint. The logo sits centred in a box exactly `RAIL_WIDTH` wide, lining up with the rail's icon column; the menu button follows with its own left margin rather than a shared `gap`, so its icon lines up with the entry list's icons below.

Global search opens as `SearchModal` (`w-[560px]`, fixed `h-[70vh]`, matching `LinkPickerModal`'s geometry). Its field is `SearchField`, the bordered pill `.sidebar-search-inner`; it shares only `.sidebar-search-input` with the entry list's borderless search field.

**Window buttons** (`WindowControls.tsx`, Windows and Linux only): 46×40px, square, no gap, flush into the window corner — the Windows Fluent geometry. The glyphs are inline SVG on a 10×10 grid with a 1px stroke rather than lucide icons, because lucide has no correct "restore" symbol (two offset squares, the rear one clipped).

**View header** (`ViewHeader.tsx`, `.view-header` in `index.css`; behaviour in [View Header](architecture/editing.md#view-header)). One slim row at the top of every list, on the sheet, divided from the list by a 1px `--sheet-border` line: `6px 32px` padding (the list's `px-8` inset) and at least 44px high on a page, `4px 6px` and 36px without a line in the left side area (`--side`, icons only). The search (`ListSearchField`) grows up to 260px; the tools sit at the right edge with a 4px gap. A menu button (`.view-header-button`) is 30px high like `Button` beside it, `text-xs`, `--text-secondary` with a 14px icon, label and a 12px chevron at 60% opacity; hover and open (`data-open`) take `--menu-item-hover-bg`/`--menu-item-hover-text`, a deviating menu (`data-active`) colours it `--accent-text`, focus shows the 2px `--focus-ring`. The filter count is a 16px round badge (`.view-header-badge`, 10px mono). The head is a size container (`container-name: view-header`): under 520px its labels and chevrons go and the icons stay. The exception is the red primary action (`.view-header-label--kept`), which keeps its text. The menus are `.menu-surface` with `.view-header-menu` (`py-1`, scrolling); their sections (`.view-menu-section`) are separated by a `--menu-border` line and headed by `.context-menu-label`; rows are `.menu-item`, the current one in `--text-primary` with a check (`.menu-item--checked`); toggles and the layout bar sit in `px-3 py-1.5`, the filter panel in `px-3 py-2`. The left side area's view switch (`.view-header-button--named`) fills the row and shows the view's name in `text-sm font-medium` `--text-primary`, truncated.

**Left sidebar** (see [Left Sidebar](architecture/navigation.md#left-sidebar-rail--entry-list)): the 44px rail is part of the frame, with no divider against the entry list. `RAIL_WIDTH` is defined once in `lib/areaLayout.ts` and never repeated as a literal — the title bar's logo box derives from it, so a mismatch would produce a clipped rail *and* wrong widths elsewhere. `.app-sidebar-left-with-rail` trims the entry list's left padding next to the rail, which already carries 6px of breathing room; otherwise the list's icons would sit further from the rail's icons than the title bar's alignment suggests.

**Resizing the entry list.** Its drag handle (`.sidebar-resize-handle`) is an 8px grab area in the frame that shows on hover a rounded 4px strip in `--accent-wash-strong`, stopping short of the sheet's corners; it lies mostly on the sheet.

**Showing and hiding the sidebars is animated** (200ms). The content keeps its pixel width and is clipped by the `<aside>` rather than squeezing together mid-transition; the transition is a class (`.app-sidebar-animated`), not an inline style, so the `prefers-reduced-motion` opt-out after it still wins; `AppShell` removes the class during a resize drag so the edge doesn't lag the pointer.

**A modal repeats frame and sheet.** Title and actions lie on `--shell-bg` with no dividers, the content on `.modal-sheet`, inset by `--sheet-inset` and rounded by `--sheet-radius`. Its bodies take `.modal-body` (`px-3.5`), off the spacing scale on purpose: 14px plus the 6px inset puts the content under the 20px of the title. Behind it the scrim (`--modal-scrim`) blurs the app (`backdrop-blur-sm`). The sheet clips, so a popover from inside it portals.

**A modal moves by its header,** with the window as the limit: dragging, shrinking the window and a growing card all clamp it back inside. It is offset by `left`/`top`, not a transform, which would become the containing block of a `position: fixed` inside it. The position is not remembered.

**A non-dismissible modal leaves the title bar clear.** The backdrop is `fixed inset-x-0 bottom-0` and starts at `top-10` instead of `top-0` as soon as `usesCustomWindowControls` applies (Windows and Linux). Otherwise the backdrop would lie over the app's own title bar, and with no X, Escape or backdrop click the only way out would be Alt+F4. A dismissible modal keeps the full overlay — there the way out is the modal itself.

### Emoji Picker Geometry

The measurements sit in unusual places, each for a concrete reason:

- **Width on the grid, not the frame.** `width`/`minWidth`/`maxWidth` are computed on the grid in cell units (`cell * n + gap * (n-1)`), not on the padded border box — otherwise there is too little room for 5 columns. `repeat(COLUMNS, minmax(0, 1fr))` forces the column count instead of `auto-fill`; 5 columns, down to 3 on a narrow viewport.
- **Scroll clipping on a wrapper of its own** (`max-h-56 overflow-y-auto overflow-x-hidden`), not on the grid: the global scrollbar rule produces a space-consuming bar on every platform, and an equally wide grid overflowed the wrapper on macOS. The grid is `SCROLLBAR_GUTTER` narrower than the wrapper, so the bar does not overlap the last column.
- **The search field gets the same explicit width as the grid**, no `w-full`: an icon field's picker sits in a block `<div>` whose wrapper spans the parent, where a `w-full` search bar would inflate itself.
- **The emoji search set loads lazily** (`src/lib/emojiSearchData/<lang>.json`, ~1900 entries each, dynamic `import()` on first open, module-level cache); matches are capped at 150.

### Platform Quirks

- **`.modal-card` has no `overflow-hidden` in its base class**, because individual modals have popover content that must leave the card bounds (an emoji picker, for one). It is opted into per modal via `className`.
- **Platform-dependent looks branch in CSS through `html[data-platform]`**, never through a `navigator.userAgent` check in a component. `src/main.tsx` sets the attribute from `lib/platform.ts`'s `platformName`.
