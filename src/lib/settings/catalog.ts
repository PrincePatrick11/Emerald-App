import {
  ALargeSmall, Columns2, Cloud, FileText, HardDrive, Image, Languages, Link, ListOrdered, Maximize2, Palette,
  PanelTop, PenLine, Pilcrow, Quote, ShieldCheck, Smartphone, Smile, Sparkles, SwatchBook, Tag, Trash2, Type, Weight,
} from 'lucide-react';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../../i18n';
import {
  DEFAULT_EDITOR_FONT_ID, DEFAULT_EDITOR_FONT_SIZE, DEFAULT_THEME_ID, DEFAULT_UI_FONT_ID, DEFAULT_UI_SCALE,
  EDITOR_FONT_SIZE_OPTIONS, UI_SCALE_OPTIONS, normalizeEditorFont, normalizeThemeSelection, normalizeUIFont,
  type ThemeSelection,
} from '../../themes/theme';
import { normalizeCustomThemes, type CustomTheme } from '../../themes/customTheme';
import { asString } from '../helpers';
import {
  choiceSetting, fontSetting, listSetting, ownSetting, switchSetting,
  type ChoiceOption, type SectionDef, type SettingDef, type Translate,
} from './define';

/**
 * Every setting of Emerald, each described once — the one place to add one.
 * Its default, its validation when read and its row in the settings come from
 * here; where it is stored follows from its `scope` and, for a vault setting,
 * from the group in its key. The order within a section is the order here.
 */

// ── Sections ──────────────────────────────────────────────────────────────────

export const SETTINGS_SECTIONS = [
  { id: 'appearance', icon: Type, labelKey: 'settings.sectionAppearance', placement: 'list' },
  { id: 'editor', icon: PenLine, labelKey: 'settings.sectionEditor', helpKey: 'settings.sectionEditorHint', placement: 'list' },
  { id: 'entries', icon: FileText, labelKey: 'settings.sectionEntries', placement: 'list' },
  { id: 'images', icon: Image, labelKey: 'settings.sectionImages', helpKey: 'settings.imagesHint', placement: 'list' },
  { id: 'areas', icon: Columns2, labelKey: 'settings.sectionAreas', placement: 'list' },
  { id: 'security', icon: ShieldCheck, labelKey: 'settings.pageSecurity', own: true, placement: 'list' },
  { id: 'storage', icon: HardDrive, labelKey: 'settings.storage', own: true, placement: 'list' },
  // Comes with a later version: listed, not yet to open (`SECTION_SOON`).
  { id: 'sync', icon: Cloud, labelKey: 'settings.pageSync', placement: 'list' },
  // Shown elsewhere: the cockpit's foot has the language, its design page the theme, the templates their default.
  // These exist only so their `own` settings can say where they are shown; the settings list shows none of them.
  { id: 'language', icon: Languages, labelKey: 'settings.language', placement: 'elsewhere' },
  { id: 'design', icon: SwatchBook, labelKey: 'start.design', placement: 'elsewhere' },
  { id: 'templates', icon: FileText, labelKey: 'settings.groupTemplates', placement: 'elsewhere' },
] as const satisfies readonly SectionDef[];

export type SectionId = (typeof SETTINGS_SECTIONS)[number]['id'];
/** The sections that draw content of their own beside their rows. */
export type OwnSectionId = Extract<(typeof SETTINGS_SECTIONS)[number], { own: true }>['id'];

// ── Vault settings: `settings.json` ───────────────────────────────────────────

/**
 * The groups of `settings.json`, in the order the import lists them. A backup
 * import adopts them one by one when merging, so a group is a unit a user can
 * tell apart. A new group needs its line here.
 */
export const VAULT_SETTING_GROUPS = [
  { id: 'appearance', labelKey: 'settings.groupAppearance' },
  { id: 'trash', labelKey: 'settings.groupTrash' },
  { id: 'leftList', labelKey: 'settings.groupLeftList' },
  { id: 'emojis', labelKey: 'settings.groupEmojis' },
  { id: 'images', labelKey: 'settings.groupImages' },
  { id: 'tags', labelKey: 'settings.groupTags' },
  { id: 'editor', labelKey: 'settings.groupEditor' },
  { id: 'templates', labelKey: 'settings.groupTemplates' },
  { id: 'tabs', labelKey: 'settings.groupTabs' },
] as const;

export type SettingsGroup = (typeof VAULT_SETTING_GROUPS)[number]['id'];

/** Options whose label is a number with a unit, the last one `null` with a word of its own. */
function sizedOptions<const V extends number | null>(
  values: readonly V[],
  label: (value: number, t: Translate) => string,
  nullKey: string,
  title?: { value: (value: number, t: Translate) => string; nullKey: string },
): ChoiceOption<V>[] {
  return values.map((value) => ({
    value,
    label: (t) => (value === null ? t(nullKey) : label(value, t)),
    ...(title && { title: (t) => (value === null ? t(title.nullKey) : title.value(value, t)) }),
  }));
}

/** `frame`: a fine accent frame around the area worked in. `recede`: a fainter
 *  frame with a glow, the other areas' content faded, its active tab underlined. */
export const AREA_FOCUS_OPTIONS = ['frame', 'recede'] as const;
export type AreaFocus = (typeof AREA_FOCUS_OPTIONS)[number];
const AREA_FOCUS_LABEL_KEYS: Record<AreaFocus, string> = {
  frame: 'settings.areaFocusFrame',
  recede: 'settings.areaFocusRecede',
};

/** Cap for a custom emoji list — against bloated files, not for the UI. */
const MAX_EMOJI_DEFAULTS = 500;
const MAX_EMOJI_LENGTH = 32;

function normalizeEmojiList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const valid = raw.filter((e): e is string => typeof e === 'string' && e.length > 0 && e.length <= MAX_EMOJI_LENGTH);
  // Empty would mean: every picker opens without a selection. Better the built-in one then.
  return valid.length ? [...new Set(valid)].slice(0, MAX_EMOJI_DEFAULTS) : null;
}

const megabytes = (mb: number, t: (key: string) => string) => `${mb} ${t('common.megabytes')}`;

export const VAULT_SETTINGS = [
  // Appearance
  fontSetting({
    key: 'appearance.uiFont', section: 'appearance', scope: 'vault', icon: Type,
    labelKey: 'settings.uiFont', helpKey: 'settings.uiFontHint',
    default: DEFAULT_UI_FONT_ID, normalize: normalizeUIFont, fallback: 'sans',
  }),
  choiceSetting({
    key: 'appearance.uiScale', section: 'appearance', scope: 'vault', icon: ALargeSmall,
    labelKey: 'settings.uiScale', helpKey: 'settings.uiScaleHint',
    default: DEFAULT_UI_SCALE, numeric: true,
    options: UI_SCALE_OPTIONS.map((value) => ({ value, label: (t) => t('common.percentValue', { value }) })),
  }),

  // Editor
  fontSetting({
    key: 'appearance.editorFont', section: 'editor', scope: 'vault', icon: Type,
    labelKey: 'settings.editorFont', helpKey: 'settings.editorFontHint',
    default: DEFAULT_EDITOR_FONT_ID, normalize: normalizeEditorFont, fallback: 'serif',
  }),
  choiceSetting({
    key: 'appearance.editorFontSize', section: 'editor', scope: 'vault', icon: ALargeSmall,
    labelKey: 'settings.editorFontSize', helpKey: 'settings.editorFontSizeHint',
    default: DEFAULT_EDITOR_FONT_SIZE, numeric: true,
    options: EDITOR_FONT_SIZE_OPTIONS.map((value) => ({ value, label: (t) => t('common.pixelValue', { value }) })),
  }),
  // What the editor formats by itself while typing and pasting; applies to every editor opened afterwards.
  switchSetting({
    key: 'editor.markdownShortcuts', section: 'editor', scope: 'vault', icon: Pilcrow,
    labelKey: 'settings.markdownShortcuts', helpKey: 'settings.markdownShortcutsHint', default: true,
  }),
  switchSetting({
    key: 'editor.typography', section: 'editor', scope: 'vault', icon: Quote,
    labelKey: 'settings.typography', helpKey: 'settings.typographyHint', default: true,
  }),
  switchSetting({
    key: 'editor.autoLinks', section: 'editor', scope: 'vault', icon: Link,
    labelKey: 'settings.autoLinks', helpKey: 'settings.autoLinksHint', default: true,
  }),
  // The emojis every picker offers without a search; `null` = the built-in selection.
  listSetting<'emojis.defaults', string[] | null>({
    key: 'emojis.defaults', section: 'editor', scope: 'vault', icon: Smile,
    labelKey: 'settings.emojiDefaults', helpKey: 'settings.emojiDefaultsHint',
    default: null, normalize: normalizeEmojiList, view: 'emojiDefaults',
    summary: (value, t) => (value === null ? t('settings.emojiDefaultsBuiltIn') : String(value.length)),
  }),

  // Entries
  // Whether unknown names become new tags — typed into the tag field, from a
  // template, from a `.emerald` import. Off: only in the tags view. A backup
  // always brings its tags along.
  choiceSetting({
    key: 'tags.createInline', section: 'entries', scope: 'vault', icon: Tag,
    labelKey: 'settings.tagCreation', helpKey: 'settings.tagCreationHint', default: true,
    options: [
      { value: true, label: (t) => t('settings.tagCreateInline'), title: (t) => t('settings.tagCreateInlineHint') },
      { value: false, label: (t) => t('settings.tagCreateViewOnly'), title: (t) => t('settings.tagCreateViewOnlyHint') },
    ],
  }),

  // Images — all applied in `prepareImageDataUrl` (`lib/imageLimits.ts`).
  // A photo that arrives as PNG is stored as JPEG at full size.
  switchSetting({
    key: 'images.optimizePhotos', section: 'images', scope: 'vault', icon: Sparkles,
    labelKey: 'settings.imageOptimizePhotos', helpKey: 'settings.imageOptimizePhotosHint', default: true,
  }),
  // Longest edge in px; `null` = original.
  choiceSetting({
    key: 'images.maxEdge', section: 'images', scope: 'vault', icon: Maximize2,
    labelKey: 'settings.imageMaxEdge', default: null,
    options: sizedOptions([1024, 1920, 2560, 3840, null], (value, t) => t('common.pixelValue', { value }), 'settings.imageMaxEdgeOriginal', {
      value: (value, t) => t('settings.imageMaxEdgeOption', { value }), nullKey: 'settings.imageMaxEdgeOriginalHint',
    }),
  }),
  // Largest file size after shrinking in MB; `null` = unlimited.
  choiceSetting({
    key: 'images.maxSizeMb', section: 'images', scope: 'vault', icon: Weight,
    labelKey: 'settings.imageMaxSize', default: null,
    options: sizedOptions([1, 2, 5, 10, 20, null], megabytes, 'settings.imageMaxSizeUnlimited', {
      value: (mb, t) => t('settings.imageMaxSizeOption', { max: megabytes(mb, t) }), nullKey: 'settings.imageMaxSizeUnlimitedHint',
    }),
  }),

  // Areas & tabs
  // Entries per list in the left sidebar; `null` = all.
  choiceSetting({
    key: 'leftList.limit', section: 'areas', scope: 'vault', icon: ListOrdered,
    labelKey: 'settings.sidebarLimit', helpKey: 'settings.sidebarLimitHint', default: null,
    options: sizedOptions([10, 25, 50, 100, null], (value) => String(value), 'settings.sidebarLimitAll'),
  }),
  // How the area worked in stands out while more than one area is open.
  choiceSetting({
    key: 'appearance.areaFocus', section: 'areas', scope: 'vault', icon: Columns2,
    labelKey: 'settings.areaFocus', helpKey: 'settings.areasSectionHint', default: 'frame' as AreaFocus,
    options: AREA_FOCUS_OPTIONS.map((value) => ({ value, label: (t) => t(AREA_FOCUS_LABEL_KEYS[value]) })),
  }),
  // A tab opened "in a new tab" (middle click, the menu's entry, Ctrl+Enter in
  // the search, Duplicate) stays in the background; off: it becomes active at once.
  switchSetting({
    key: 'tabs.openInBackground', section: 'areas', scope: 'vault', icon: PanelTop,
    labelKey: 'settings.openTabsInBackground', helpKey: 'settings.openTabsInBackgroundHint', default: true,
  }),

  // Storage
  // Days until a trashed item is deleted for good when the vault opens; `null` = never.
  choiceSetting({
    key: 'trash.retentionDays', section: 'storage', scope: 'vault', icon: Trash2,
    labelKey: 'settings.trashRetention', helpKey: 'settings.trashRetentionHint', default: 30,
    options: sizedOptions([7, 14, 30, 60, 90, null], (count, t) => t('settings.trashRetentionDays', { count }), 'settings.trashRetentionNever'),
    // Out of its row, "30 days" alone does not say what of.
    summary: (value, t) => (value === null ? t('settings.trashSummaryNever') : t('settings.trashSummary', { count: value })),
  }),

  // Templates — set with the templates (`DefaultTemplateSection`).
  // What a new entry starts with when its category has no start template of
  // its own (`resolveStartTemplate`); `null`: such entries start empty. Only
  // an ID of the harmless form; one whose template is gone resolves to none.
  ownSetting<'templates.defaultTemplateId', string | null>({
    key: 'templates.defaultTemplateId', section: 'templates', scope: 'vault',
    labelKey: 'templates.defaultTemplate', default: null,
    normalize: (raw) => (typeof raw === 'string' && /^[\w-]{1,100}$/.test(raw) ? raw : null),
  }),
] as const;

// ── Device settings: `device.json` ────────────────────────────────────────────

const LANGUAGE_CODES = LANGUAGE_OPTIONS.map((o) => o.code);

export const DEVICE_SETTINGS = [
  ownSetting<'language', AppLanguage>({
    key: 'language', section: 'language', scope: 'device', icon: Languages, labelKey: 'settings.language',
    default: 'en',
    normalize: (raw) => {
      const value = asString(raw);
      return value && (LANGUAGE_CODES as readonly string[]).includes(value) ? (value as AppLanguage) : 'en';
    },
    summary: (value) => LANGUAGE_OPTIONS.find((o) => o.code === value)?.label ?? value,
  }),
  // The selection checks against the custom themes beside it in the file.
  ownSetting<'theme', ThemeSelection>({
    key: 'theme', section: 'design', scope: 'device', icon: Palette, labelKey: 'start.design',
    default: DEFAULT_THEME_ID,
    normalize: (raw, file) => normalizeThemeSelection(asString(raw), normalizeCustomThemes(file.customThemes)),
  }),
  ownSetting<'customThemes', CustomTheme[]>({
    key: 'customThemes', section: 'design', scope: 'device', icon: SwatchBook, labelKey: 'start.design',
    default: [], normalize: normalizeCustomThemes,
  }),
] as const;

// ── This vault, on this machine only ─────────────────────────────────────────

export const VAULT_LOCAL_SETTINGS = [
  // In the keyring (`lib/vaultKeys.ts`); the security section reads and sets it.
  ownSetting<'rememberOnDevice', boolean>({
    key: 'rememberOnDevice', section: 'security', scope: 'vaultLocal', icon: Smartphone,
    labelKey: 'vaultKey.remember', helpKey: 'security.rememberHint',
    default: false, normalize: (raw) => raw === true,
  }),
] as const;

// ── Lookups for general code ─────────────────────────────────────────────────

export const ALL_SETTINGS: readonly SettingDef[] = [...VAULT_SETTINGS, ...DEVICE_SETTINGS, ...VAULT_LOCAL_SETTINGS];

/** A section's settings, in catalog order. */
export function settingsInSection(section: SectionId): SettingDef[] {
  return ALL_SETTINGS.filter((def) => def.section === section);
}

/** The sections the settings list shows, in order. */
export const LISTED_SECTIONS = SETTINGS_SECTIONS.filter((s) => s.placement === 'list');
