# Internationalisation

Emerald supports four languages: English (`en`), German (`de`), Spanish (`es`), and French (`fr`).

The language belongs to the **installation**, not to a vault: the language card at the top of Settings → General sets it, `store/deviceStore.ts` applies it and writes `{appDataDir}/device.json` (see [Device Settings](architecture/storage.md#device-settings)). It does not sync.

On the very first start — no `device.json`, no mirror — the language is the system's: `detectSystemLanguage()` (`src/i18n/index.ts`) takes the first supported entry of `navigator.languages` by its language part (`de-AT` → `de`), English if none is supported. `main.tsx` applies it, which also writes the mirror, and `deviceStore` persists it to `device.json`; from then on it is a chosen language and a later change of the system language does not touch it (see [Device Settings](architecture/storage.md#device-settings)).

It is mirrored into `localStorage` (`app-language`) as a boot-time starting point: `main.tsx` reads the mirror before the bundle can read `device.json`, so the app doesn't flash English. Once `device.json` is read, it is authoritative.

## Setup

Translations are managed with `react-i18next`; the setup lives in `src/i18n/index.ts`. Only `en` — the startup and fallback language — is imported statically. `de`/`es`/`fr` load on demand as their own chunks, like the emoji search data (`src/lib/emojiSearch.ts`). `LANGUAGE_OPTIONS` in the same file is the one list of available languages.

**Always switch languages through `changeAppLanguage(lang)`.** It loads the bundle (and the matching date-fns locale) before calling `i18n.changeLanguage`, then writes the `localStorage` mirror and `<html lang>`, and lets the last of two racing switches win. A direct `i18n.changeLanguage` would switch to a not-yet-registered locale and render the English fallback. The callers are `deviceStore`'s `apply` and the startup path in `main.tsx`.

Weekday names (the automatic backup's weekday chips) come from `formatWeekday` and `weekdaysInLocaleOrder` in `lib/formatDate.ts`, i.e. from the date-fns locale, so they need no keys of their own. Date format, time format and the first day of the week follow the language unless chosen under Settings → General: `setDateOptions` lays the choices over the language's date-fns locale (`dateLocaleWith`).

Code without hook access (stores, the schema seed in `db.ts`, importers — e.g. the duplicate actions' `common.copySuffix`) reads translations through the default `i18n` export.

Translation files:

```
src/i18n/locales/en.json
src/i18n/locales/de.json
src/i18n/locales/es.json
src/i18n/locales/fr.json
```

All four files must have the same key structure. A key missing from a non-English locale silently falls back to English, which is easy to miss — always add every key to all four files.

`npm run check:i18n` (`scripts/i18n-check.mjs`, run in CI) verifies this: it flattens all four files to `a.b.c` paths and fails if a language lacks a key English has, has a key English doesn't, or a value's `{{placeholder}}`s differ from English's. It deliberately does not detect dead keys — dynamic lookups like `t(`categories.builtin.${id}`)` would make a static search too noisy to trust.

## Using Translations

Inside any React component, use the `useTranslation` hook:

```tsx
import { useTranslation } from 'react-i18next';

function MyComponent() {
  const { t } = useTranslation();
  return <span>{t('entries.label')}</span>;
}
```

Never hardcode display text. Every string visible to the user must go through `t()`.

## Adding a New Key

1. Decide where the key belongs in the JSON hierarchy (e.g. `entries.newField`).
2. Add the key and its English value to `en.json`.
3. Add the same key with translated values to `de.json`, `es.json`, and `fr.json`.
4. Use `t('entries.newField')` in the component.

Skipping step 3 is the most common mistake: the fallback to English makes the omission invisible when testing in English.

## Built-in Category Names

Entries and Tasks share one `categories` table (see [`database.md`](database.md#categories)). Two rows are true built-ins (`is_builtin = 1`): `sigils` and `altars` (a new entry in one starts with a sigil block, in the other with an altar). Their `name` column holds a fixed English seed value that must never be displayed directly — the display name always goes through the shared helper:

```tsx
// correct — the one rule for every module
import { categoryLabel } from '../lib/categories';
const label = categoryLabel(t, cat);

// wrong — always shows English for a builtin
const label = cat.name;
```

`categoryLabel` resolves a builtin via `categories.builtin.<id>` and returns `cat.name` unchanged for everything else. That includes a fresh vault's four starter categories: `categories.starter.<key>` is used only once, to *name* them at creation; from then on they are ordinary rows the user can rename or delete. There are no module-scoped category keys: every category name goes through `categories.*`.

## Key Structure

Top-level keys of `en.json`, with the conventions worth knowing:

| Key | Contents |
|---|---|
| `common` | Shared labels: `save`/`cancel`/`delete`/`ok`, `loading`, the shared inline delete confirmation `confirmSure`/`confirmYes`/`confirmNo` ("Sure? Yes/No"), `copySuffix`, image-format and size messages, `searchEmoji`/`searchSymbol`/`noEmojiResults` for the shared `EmojiPicker` and `ViewSymbolPicker` |
| `categories` | The one category block for every module: the Categories view (`add`, `name`, `nameTaken`, `dragHint`, `builtinHint`) and its edit dialog (`editTitle`, `nameLabel`, `startTemplate*`, `shownIn*`, `shownEverywhere`), `uncategorized`, `builtin.*` and `starter.*` (see [Built-in Category Names](#built-in-category-names)) |
| `listView` | Labels of a list's Display, Sort and grouping menus; `view` names the Display menu ("Darstellung" / "Display"). The sort trigger combines a date field (`dateCreated`/`dateUpdated`/`dateDeleted`) with `sortNewest`/`sortOldest`, or uses `sortAlphaAsc`/`sortAlphaDesc`/`sortCountDesc`/`sortManual` ("Custom order", the categories). `groupBy` (`"Group by {{label, lowercase}}"`) uses the `lowercase` formatter registered in `src/i18n/index.ts`; German capitalises the noun and skips the formatter |
| `viewHeader` | The head of a list: `filter` (the Filter menu's button) and `switchView` (the name of the left side area's view switch) |
| `undo` | Undo toast messages |
| `nav` | Navigation labels, including `allEntries`, `views`, `categories`, `all` and `vaults`; `allEntries`/`journal`/`practice`/`knowledge` name the four views of a fresh vault once, at creation, in the language then active. A rail entry needs its `nav.<id>` key in all four locales, since `TASKS_VIEW`/`AUX_VIEWS` resolve the label dynamically |
| `sidebar` | Left sidebar strings (`allEmpty`, `tasksEmpty`, `viewEmpty`) |
| `views` | Views: the collection and a view's page (`newView`, `edit`, `open`/`openHint`, `groupRail`/`groupMore`, `startBadge`, `sectionCount`, `section`, `allCategories`, `addCategoryChip`, `removeCategory`, `onCard`, `color`/`noColor`, `inRail`, `startView`, `startChipHint`/`startStaysInRail`/`startNoDelete`, `categoriesGone`/`tagsGone`), the rail menu (`moveUp`, `moveDown`), `newEntry`, the plus's `view` tile, `defaultName` for a new one and `unnamed` for one without a name |
| `viewSymbols` | The name of each line symbol a view can take (`lib/viewSymbols.ts`), keyed by its lucide name — tooltip and search text of the `ViewSymbolPicker` |
| `entries`, `tasks` | Entry and task UI strings. Their `untitled` key is what `displayTitle` (`src/lib/entryTitle.ts`) shows for an empty title — display text only, never stored. `tasks.dialog.*` is the task dialog (`TaskDialog`): its title, the Create button, field labels and placeholders, the subtask count (`subtaskCount`, plural), the mark of a link from the description (`fromDescription`) and the footer's created date and saving note; the links section reuses `properties.linkedEntries` |
| `blocks` | Content-block UI and the Building blocks view. The keys say "block", the texts never do: a block is *building block* / *Baustein* / *pieza* (feminine) / *brique* (feminine) — see [Content Blocks](architecture/blocks.md#content-blocks). Keys: `types.*` (block types; `types.sigil.*` holds all of the sigil's texts — its name, description, the names of its parts (the settings' switches, the parts' headings and the drawing's alt text), the calculator, the drawing and the charge with its states, confirmations and lock), `kinds.*` (one per field kind, its `labelKey`, shared by the "Add building block" menu and the builder's element picker), `fields.*` (field block), `canvas.*` (the Canvas and Altar blocks), `paint.*` (the Painting block), `library.*` (the building block builder and its update/remove-copies notices) |
| `editor` | Shared editor buttons, link-popup actions, `lockedByBlock` (an entry a block locks, when the block gives no reason of its own), and `toolbar.*` (every formatting-toolbar tooltip) |
| `symbols` | The canvas editor's symbol library: its own labels, `packs.*` the pack names, and `<pack>.<name>` every symbol's name, which the library's search looks in; also `editTitle`, the title of the Symbols view's edit dialog, and `new`, `newTitle` and `drawHint` of its drawing window; `planets.*` and `zodiac.*` also name the bodies and signs of the astrology block |
| `moonPhase` | Display names of the eight moon phases |
| `search` | View search placeholders (`placeholder`, `placeholderIn` with `{{title}}`) and the title bar's global search (`globalPlaceholder`, `hint`, `clear`, `showMore`, and the grouping switch `groupBy`, `groupNone`, `groupCategory`, `groupKind`). Result module labels reuse `nav.*`; only `categories` has its own |
| `templates` | Templates view and page; `builtin.*` names the built-in `core-*` templates and `fields.*` the fields of their field blocks, both written into the rows once, at creation, like `categories.starter.*`; `insert.*` is the editor's picker and apply flow |
| `lexicon` | Lexicon view, language page and translate field. `wordCount` counts vocabulary rows; the translated text's own count is `textWordCount` |
| `tags` | Tags view (`new`, `name`, `nameTaken`, `color`, `unused`; the usage filter `usage`, `inEntries` and the `onlyIn*`, `*Filter` and `*Hint` keys, one set per state; `deleteWarning` before deleting a tag still on entries, `entrySort` for the sort of the entries under the tags) |
| `properties` | The floating properties window and its Properties panel; `fromBlock`/`fromBlockUnnamed`/`fromBlockFixed` are the tooltips of the "from a block" mark |
| `filters` | Filter panel; `all` is the "All" row every `FilterList` shows on top |
| `vault` | `VaultPicker`: list/switch, create, open/relocate, the tile's buttons, the open tile, the pencil's dialog (`VaultEditModal`) and removing one out of reach; removing (`remove`, the list only) and deleting (`delete`, the files gone) from its Danger zone (`DangerSection`). Some keys (`chooseFolder`, `defaultFolder`, `alreadyOpen`, `accessDenied`, `folderHasVault`, `folderNotEmpty`) also serve the backup import's add-vault mode via `VaultLocationRow` and `NEW_VAULT_TARGET_ERROR_KEY`. `outdated` and `tooNew` are what a vault of an earlier or a newer version is refused with (`vaultOpenErrorKey`); `keyMissing`, `tampered` and `marksUnreadable` are what a vault without its key file is refused with (see [Encryption](architecture/encryption.md#the-sql-layer)) |
| `settings` | The settings on the settings page — the catalog's names and "?" texts, the editor sample, the images' chain, cleaning up — and the start page's language, theme, custom themes, updates, tagline, website |
| `start` | The start page's own: links, version and author, the way back, the navigation's groups, search and Vaults, Design, Backup |
| `createItem` | The rail's plus: `CreateItemModal` |
| `rail` | The names of the rail's groups; its buttons use `nav.*`, its settings `settings.rail*` |
| `vaultKey` | `VaultKeyDialog` and its shared parts: unlock, create, recover, the recovery-key box, the "remember on this device" switch and the failure texts (`wrongPassword`, `empty`, …) |
| `security` | Settings → Security: remember, lock, change password, each with a hint and a tooltip |
| `backupKey` | `BackupUnlockDialog`: opening a `.emerald` file protected with a vault key |
| `emptyState` | Per-view and per-collection empty states (`title`, `description`, `action`), including `allEntries`, `view` (every view made by hand), `categories` and `symbols` |
| `contextMenu` | Context menu actions, including `openInNewTab` |
| `entriesCollection` | Entries collection (`EntriesView`): the head's buttons (`select`, `done`, `changeCategory`, `changeTags`, `trash` with a count), `tagPartial` ("on n of m") and the Undo notice's texts, one plural pair per action plus `skippedEditing` / `skippedLocked` for entries left out |
| `trash` | Trash view: section labels per kind (`entries`, `views`, `categories`, …), `confirmEmptyAction`/`confirmDeleteSelected` (the primary button's own in-place confirmation label) |
| `tabBar` | Tab strip (`closeTab`, `newTab`; its dot for unsaved changes is `editor.unsaved`) and the tab menu (`pin` … `closeRight`, `color`, `noColor`, `colors.*`); tab titles fall back to `nav.*` and the modules' `untitled` keys |
| `areas` | The area menu (main area, tab strip, lock, splits, close) and the lock in the strip (`lockedHint`) |
| `linkPicker` | Internal link picker modal |
| `importWindow` | The import window: drop zone, what a file is (`kind`, `contains`), existing items, the destination for entries without a category, Markdown's view; the level switch reuses `exportMenu.level` |
| `menu` | Application menu labels, used by both menus: macOS's native menu (labels pushed into Rust via `update_menu_labels`) and the HTML menu bar on Windows/Linux. `rail` and `entryList` show and hide the rail and the entry list. `cut`/`copy`/`paste`/`selectAll` exist only for the HTML menu — on macOS those are `PredefinedMenuItem`s labelled by the OS |
| `leaveGuard` | `LeaveGuardModal`, asked when a page with unsaved edits is left; Save reuses `common.save` |
| `titlebar` | Window buttons (Windows/Linux only), `back`/`forward`, `search` (the search button's accessible name — not `search.placeholder`, which reads poorly as a name) and `menu` (the collapsed-menu button) |

## Interpolation

Some translation values use `react-i18next` interpolation syntax. For example:

```json
"deletedAgo": "Deleted {{time}} ago"
```

Pass variables as the second argument to `t()`:

```tsx
t('trash.deletedAgo', { time: '3 days' })
```

Pluralisation uses the `_other` suffix convention:

```json
"daysLeft": "{{count}} day left",
"daysLeft_other": "{{count}} days left"
```

Pass `count` as the variable and `react-i18next` selects the correct form automatically.
