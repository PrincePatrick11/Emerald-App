import {
  ALargeSmall, AlignHorizontalJustifyCenter, Archive, BookOpen, Calendar, CalendarClock, CalendarDays, Clock, Columns2, Cloud, ExternalLink, FileText, Flag, History,
  Image, Keyboard, Languages, Link, ListOrdered, Maximize2, Moon, MousePointerClick, Palette, PanelLeft, PanelTop, PenLine, Pilcrow, Play, RefreshCw,
  Quote, Shapes, ShieldCheck, Smartphone, Smile, Sparkles, SquarePlus, Sun, SwatchBook, Tag, Timer, Trash2, TriangleAlert, Type,
  Weight, WholeWord, Wind, Paintbrush,
} from '../emeraldIconSet';
import { LANGUAGE_OPTIONS, type AppLanguage } from '../../i18n';
import {
  DEFAULT_EDITOR_FONT_ID, DEFAULT_EDITOR_FONT_SIZE, DEFAULT_LIGHT_THEME_ID, DEFAULT_THEME_ID, DEFAULT_UI_FONT_ID,
  DEFAULT_UI_SCALE, EDITOR_FONT_SIZE_OPTIONS, UI_SCALE_OPTIONS, normalizeBaseTheme, normalizeEditorFont,
  normalizeThemeChoice, normalizeUIFont, type ThemeChoice, type ThemeSelection,
} from '../../themes/theme';
import { normalizeCustomThemes, type CustomTheme } from '../../themes/customTheme';
import {
  DEFAULT_ICON_PACK_ID, normalizeCustomIconPacks, normalizeIconPackChoice, type CustomIconPack, type IconPackSelection,
} from '../iconPacks';
import { MAX_EMOJI_LENGTH, asString } from '../helpers';
import { defaultRailLayout, normalizeRailLayout, type RailLayout } from '../railLayout';
import { defaultTabColors, isDefaultTabColors, normalizeTabColors, type TabColorDef } from '../tabColors';
import { TASK_PRIORITIES, type TaskPriority } from '../../types';
import { SHORTCUT_COMMANDS, normalizeShortcuts, type ShortcutOverrides } from '../shortcuts';
import {
  DATE_FORMATS, TIME_FORMATS, WEEK_STARTS, formatTodayAs, formatWeekday,
  type DateFormatChoice, type TimeFormatChoice, type WeekStartChoice,
} from '../formatDate';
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
  // APP — this installation's own; they open with no vault at all. Every setting in them is a device one.
  // The language on top (`SECTION_INTRO`: `LanguageCard`), then start, date and time.
  {
    id: 'general', icon: Sun, labelKey: 'settings.sectionGeneral', group: 'app',
    rows: [{ key: 'language', labelKey: 'settings.language', helpKey: 'settings.languageHint' }],
  },
  // The themes first (`SECTION_INTRO`), then the interface's font, size and motion.
  { id: 'design', icon: SwatchBook, labelKey: 'start.design', group: 'app' },
  // The app-wide keyboard shortcuts (`ShortcutsPage`), kept in `device.json`.
  {
    id: 'shortcuts', icon: Keyboard, labelKey: 'shortcuts.title', own: true, group: 'app',
    // One row per command, so the search finds "close tab" too.
    rows: SHORTCUT_COMMANDS.map((c) => ({ key: `shortcuts.${c.id}`, labelKey: `shortcuts.commands.${c.id}` })),
  },
  // The automatic backup's plan, shared by every vault backed up (`BackupPlan`); whether a
  // vault is one of them is its own Backup page's. Its values live in `auto-backup.json`.
  {
    id: 'backupPlan', icon: CalendarClock, labelKey: 'autoBackup.planTitle', helpKey: 'autoBackup.planHint', own: true, group: 'app',
    rows: [
      { key: 'backupPlan.interval', labelKey: 'autoBackup.interval', helpKey: 'autoBackup.intervalHint' },
      { key: 'backupPlan.weekday', labelKey: 'autoBackup.weekday', helpKey: 'autoBackup.weekdayHint' },
      { key: 'backupPlan.keep', labelKey: 'autoBackup.keep', helpKey: 'autoBackup.keepHint' },
      // The search knows the tip; with a folder of one's own the row's "?" says `folderHint` instead.
      { key: 'backupPlan.folder', labelKey: 'autoBackup.folder', helpKey: 'autoBackup.folderTip' },
      { key: 'backupPlan.background', labelKey: 'autoBackup.background', helpKey: 'autoBackup.backgroundHint' },
    ],
  },
  // The installed version, the check and install, the check on start, the source (`UpdatesSection`).
  {
    id: 'updates', icon: RefreshCw, labelKey: 'settings.updates', own: true, group: 'app',
    rows: [
      { key: 'updates.version', labelKey: 'settings.installedVersion' },
      { key: 'updates.check', labelKey: 'settings.updateCheckLabel', helpKey: 'settings.updateCheckHint' },
      { key: 'updates.autoCheck', labelKey: 'settings.updateAutoCheck', helpKey: 'settings.updateAutoCheckHint' },
      { key: 'updates.source', labelKey: 'start.updateServer', helpKey: 'settings.updateSourceHint' },
    ],
  },
  // VAULT — the open vault's: shown only while one is open.
  { id: 'editor', icon: PenLine, labelKey: 'settings.sectionEditor', helpKey: 'settings.sectionEditorHint', group: 'vault' },
  { id: 'entries', icon: FileText, labelKey: 'settings.sectionEntries', group: 'vault' },
  // Its own part: cleaning up pictures nothing uses any more (`StorageCleanup`).
  { id: 'images', icon: Image, labelKey: 'settings.sectionImages', helpKey: 'settings.imagesHint', own: true, group: 'vault' },
  { id: 'areas', icon: Columns2, labelKey: 'settings.sectionAreas', group: 'vault' },
  // The buttons at the bottom of the left rail: order, groups, hidden (`RailSettings`).
  {
    id: 'rail', icon: PanelLeft, labelKey: 'settings.sectionRail', own: true, group: 'vault',
    rows: [{ key: 'rail.layout', labelKey: 'settings.railCard', helpKey: 'settings.railHelp' }],
  },
  { id: 'security', icon: ShieldCheck, labelKey: 'settings.pageSecurity', own: true, group: 'vault' },
  // This vault's automatic backup (`VaultBackup`); the plan it follows is General's.
  { id: 'backup', icon: Archive, labelKey: 'start.backup', own: true, group: 'vault' },
  // Comes with a later version: listed, not yet to open (`SECTION_SOON`).
  { id: 'sync', icon: Cloud, labelKey: 'settings.pageSync', group: 'vault' },
  // Removing and deleting the vault (`DangerSection`).
  { id: 'danger', icon: TriangleAlert, labelKey: 'settings.dangerZone', own: true, group: 'vault' },
  // Shown elsewhere: the templates have their default. Exists only so its `own` setting can say where it is shown.
  { id: 'templates', icon: FileText, labelKey: 'settings.groupTemplates', group: 'elsewhere' },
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
  { id: 'rail', labelKey: 'settings.groupRail' },
  { id: 'tasks', labelKey: 'settings.groupTasks' },
  { id: 'export', labelKey: 'settings.groupExport' },
  { id: 'security', labelKey: 'settings.groupSecurity' },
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

function normalizeEmojiList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const valid = raw.filter((e): e is string => typeof e === 'string' && e.length > 0 && e.length <= MAX_EMOJI_LENGTH);
  // Empty would mean: every picker opens without a selection. Better the built-in one then.
  return valid.length ? [...new Set(valid)].slice(0, MAX_EMOJI_DEFAULTS) : null;
}

/** How an existing entry opens: to read, or straight into editing. */
export const ENTRY_OPEN_MODES = ['view', 'edit'] as const;
export type EntryOpenMode = (typeof ENTRY_OPEN_MODES)[number];

/** What a new tab (the plus, a split's new area) shows: the start view, or the view of the tab worked in. */
export const NEW_TAB_VIEWS = ['startView', 'currentView'] as const;
export type NewTabView = (typeof NEW_TAB_VIEWS)[number];

/** Where a click on a row of a view opens: in that tab, or in a new tab beside it. */
export const LIST_CLICK_TARGETS = ['sameTab', 'newTab'] as const;
export type ListClickTarget = (typeof LIST_CLICK_TARGETS)[number];

/** The paper of a PDF export. */
export const PDF_PAPERS = ['a4', 'letter'] as const;
export type PdfPaper = (typeof PDF_PAPERS)[number];

/** Minutes without input until the vault locks itself; `null` = never. */
export const AUTO_LOCK_MINUTES = [null, 5, 15, 30, 60] as const;
export type AutoLockMinutes = (typeof AUTO_LOCK_MINUTES)[number];

/** What the app shows when it starts: the vault open last, or the settings page. */
export const STARTUP_CHOICES = ['lastVault', 'settings'] as const;
export type StartupChoice = (typeof STARTUP_CHOICES)[number];

/** Options whose labels are translations, one key per value. */
function labelledOptions<const V extends string>(values: readonly V[], keyOf: (value: V) => string): ChoiceOption<V>[] {
  return values.map((value) => ({ value, label: (t) => t(keyOf(value)) }));
}

/** `currentView` → `CurrentView`: a value as the end of its label's key. */
const keyPart = (value: string) => value.charAt(0).toUpperCase() + value.slice(1).replace(/-(\w)/g, (_, c: string) => c.toUpperCase());

const megabytes = (mb: number, t: (key: string) => string) => `${mb} ${t('common.megabytes')}`;

export const VAULT_SETTINGS = [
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
  // Opening and reading.
  // An existing entry opened anywhere — a list, a link, the search — opens so (`withEntryOpenMode`).
  choiceSetting({
    key: 'editor.openEntriesIn', section: 'editor', scope: 'vault', icon: BookOpen, card: 'settings.cardOpening',
    labelKey: 'settings.openEntriesIn', helpKey: 'settings.openEntriesInHint', default: 'view' as EntryOpenMode,
    options: labelledOptions(ENTRY_OPEN_MODES, (v) => `settings.openEntriesIn${keyPart(v)}`),
  }),
  // An entry's page (title, tags, blocks) and a library page (title, body) as a centred column of a readable
  // width (`.entry-column`), and views and lists (`ListPage`) in a wider one; off: the area's full width.
  switchSetting({
    key: 'editor.readableLineLength', section: 'editor', scope: 'vault', icon: AlignHorizontalJustifyCenter, card: 'settings.cardOpening',
    labelKey: 'settings.readableLineLength', helpKey: 'settings.readableLineLengthHint', default: true,
  }),
  // The words and characters under the text while editing.
  switchSetting({
    key: 'editor.wordCount', section: 'editor', scope: 'vault', icon: WholeWord, card: 'settings.cardOpening',
    labelKey: 'settings.wordCount', helpKey: 'settings.wordCountHint', default: true,
  }),
  // A click on a web address in a text asks before the browser opens it.
  switchSetting({
    key: 'editor.confirmExternalLinks', section: 'editor', scope: 'vault', icon: ExternalLink, card: 'settings.cardOpening',
    labelKey: 'settings.confirmExternalLinks', helpKey: 'settings.confirmExternalLinksHint', default: false,
  }),

  // Entries — one card without a title: each topic has a single setting.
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
  // What a new task starts with — the task dialog and every other way one is made.
  choiceSetting({
    key: 'tasks.defaultPriority', section: 'entries', scope: 'vault', icon: Flag,
    labelKey: 'settings.defaultPriority', helpKey: 'settings.defaultPriorityHint', default: 'medium' as TaskPriority,
    options: TASK_PRIORITIES.map((value) => ({ value, label: (t) => t(`tasks.priority.${value}`) })),
  }),
  // The page of every PDF export, on Windows and macOS alike.
  choiceSetting({
    key: 'export.pdfPaper', section: 'entries', scope: 'vault', icon: FileText,
    labelKey: 'settings.pdfPaper', helpKey: 'settings.pdfPaperHint', default: 'a4' as PdfPaper,
    options: labelledOptions(PDF_PAPERS, (v) => `settings.pdfPaper${keyPart(v)}`),
  }),
  // Days until a trashed item is deleted for good when the vault opens; `null` = never.
  choiceSetting({
    key: 'trash.retentionDays', section: 'entries', scope: 'vault', icon: Trash2,
    labelKey: 'settings.trashRetention', helpKey: 'settings.trashRetentionHint', default: 30,
    options: sizedOptions([7, 14, 30, 60, 90, null], (count, t) => t('settings.trashRetentionDays', { count }), 'settings.trashRetentionNever'),
    // Out of its row, "30 days" alone does not say what of.
    summary: (value, t) => (value === null ? t('settings.trashSummaryNever') : t('settings.trashSummary', { count: value })),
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
  // Off: a vault opened — at the start or by a switch — begins without its tabs; locking keeps them.
  switchSetting({
    key: 'tabs.restoreOnStart', section: 'areas', scope: 'vault', icon: History,
    labelKey: 'settings.restoreTabs', helpKey: 'settings.restoreTabsHint', default: true,
  }),
  choiceSetting({
    key: 'tabs.newTabShows', section: 'areas', scope: 'vault', icon: SquarePlus,
    labelKey: 'settings.newTabShows', helpKey: 'settings.newTabShowsHint', default: 'currentView' as NewTabView,
    options: labelledOptions(NEW_TAB_VIEWS, (v) => `settings.newTabShows${keyPart(v)}`),
  }),
  choiceSetting({
    key: 'tabs.listClickOpens', section: 'areas', scope: 'vault', icon: MousePointerClick,
    labelKey: 'settings.listClickOpens', helpKey: 'settings.listClickOpensHint', default: 'sameTab' as ListClickTarget,
    options: labelledOptions(LIST_CLICK_TARGETS, (v) => `settings.listClickOpens${keyPart(v)}`),
  }),

  // The rail's buttons at the bottom (`lib/railLayout.ts`), arranged in their section (`RailSettings`).
  ownSetting<'rail.layout', RailLayout>({
    key: 'rail.layout', section: 'rail', scope: 'vault', icon: PanelLeft,
    labelKey: 'settings.sectionRail', default: defaultRailLayout(), normalize: normalizeRailLayout,
  }),

  // Security — drawn among an encrypted vault's access rows (`SecurityPage`):
  // a vault without a password has nothing to lock.
  choiceSetting({
    key: 'security.autoLockMinutes', section: 'security', scope: 'vault', icon: Timer, drawnBy: 'section',
    labelKey: 'settings.autoLock', helpKey: 'settings.autoLockHint', default: null as AutoLockMinutes,
    options: sizedOptions(AUTO_LOCK_MINUTES, (count, t) => t('settings.autoLockMinutes', { count }), 'settings.autoLockOff'),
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
  // General — they apply before any vault is open.
  choiceSetting({
    key: 'startup', section: 'general', scope: 'device', icon: Play, card: 'settings.cardStart',
    labelKey: 'settings.startup', helpKey: 'settings.startupHint', default: 'lastVault' as StartupChoice,
    options: labelledOptions(STARTUP_CHOICES, (v) => `settings.startup${keyPart(v)}`),
  }),
  // How dates, times and weeks are written, laid over the language (`setDateOptions`).
  choiceSetting({
    key: 'dateFormat', section: 'general', scope: 'device', icon: Calendar, card: 'settings.cardDateTime',
    labelKey: 'settings.dateFormat', helpKey: 'settings.dateFormatHint', default: 'language' as DateFormatChoice,
    display: 'menu', sample: (value) => formatTodayAs(value),
    options: labelledOptions(DATE_FORMATS, (v) => `settings.dateFormat${keyPart(v)}`),
  }),
  choiceSetting({
    key: 'timeFormat', section: 'general', scope: 'device', icon: Clock, card: 'settings.cardDateTime',
    labelKey: 'settings.timeFormat', helpKey: 'settings.timeFormatHint', default: 'language' as TimeFormatChoice,
    options: TIME_FORMATS.map((value) => ({
      value, label: (t) => (value === 'language' ? t('settings.byLanguage') : t('settings.timeFormatHours', { value })),
    })),
  }),
  choiceSetting({
    key: 'weekStart', section: 'general', scope: 'device', icon: CalendarDays, card: 'settings.cardDateTime',
    labelKey: 'settings.weekStart', helpKey: 'settings.weekStartHint', default: 'language' as WeekStartChoice,
    options: WEEK_STARTS.map((value) => ({
      value, label: (t) => (value === 'language' ? t('settings.byLanguage') : formatWeekday(value, 'long')),
    })),
  }),

  // Design — the interface itself, the same for every vault. (Until 0.2.0 the font and size
  // were each vault's, as `appearance.uiFont`/`uiScale` in `settings.json`; an installation
  // without them in `device.json` takes them from the start mirror, which held the last vault's.)
  fontSetting({
    key: 'uiFont', section: 'design', scope: 'device', icon: Type,
    labelKey: 'settings.uiFont', helpKey: 'settings.uiFontHint',
    default: DEFAULT_UI_FONT_ID, normalize: normalizeUIFont, fallback: 'sans',
  }),
  choiceSetting({
    key: 'uiScale', section: 'design', scope: 'device', icon: ALargeSmall,
    labelKey: 'settings.uiScale', helpKey: 'settings.uiScaleHint',
    default: DEFAULT_UI_SCALE, numeric: true,
    options: UI_SCALE_OPTIONS.map((value) => ({ value, label: (t) => t('common.percentValue', { value }) })),
  }),
  switchSetting({
    key: 'reduceMotion', section: 'design', scope: 'device', icon: Wind,
    labelKey: 'settings.reduceMotion', helpKey: 'settings.reduceMotionHint', default: false,
  }),
  // The colours a tab's menu and a vault's sign offer (`lib/tabColors.ts`) — for every vault.
  listSetting<'tabColors', TabColorDef[]>({
    key: 'tabColors', section: 'design', scope: 'device', icon: Paintbrush,
    labelKey: 'settings.tabColors', helpKey: 'settings.tabColorsHint',
    default: defaultTabColors(), normalize: normalizeTabColors, view: 'tabColors',
    summary: (value, t) => (isDefaultTabColors(value) ? t('settings.tabColorsBuiltIn') : String(value.length)),
  }),

  ownSetting<'language', AppLanguage>({
    key: 'language', section: 'general', scope: 'device', icon: Languages, labelKey: 'settings.language',
    default: 'en',
    normalize: (raw) => {
      const value = asString(raw);
      return value && (LANGUAGE_CODES as readonly string[]).includes(value) ? (value as AppLanguage) : 'en';
    },
    summary: (value) => LANGUAGE_OPTIONS.find((o) => o.code === value)?.label ?? value,
  }),
  // The selection checks against the custom themes beside it in the file.
  // `system`: the light or the dark one below, as the operating system is set.
  ownSetting<'theme', ThemeChoice>({
    key: 'theme', section: 'design', scope: 'device', icon: Palette, labelKey: 'start.design',
    default: DEFAULT_THEME_ID,
    normalize: (raw, file) => normalizeThemeChoice(asString(raw), normalizeCustomThemes(file.customThemes)),
  }),
  // The light and the dark theme chosen last: what "like the system" shows.
  ownSetting<'lightTheme', ThemeSelection>({
    key: 'lightTheme', section: 'design', scope: 'device', icon: Sun, labelKey: 'start.design',
    default: DEFAULT_LIGHT_THEME_ID,
    normalize: (raw, file) => normalizeBaseTheme(asString(raw), normalizeCustomThemes(file.customThemes), 'light'),
  }),
  ownSetting<'darkTheme', ThemeSelection>({
    key: 'darkTheme', section: 'design', scope: 'device', icon: Moon, labelKey: 'start.design',
    default: DEFAULT_THEME_ID,
    normalize: (raw, file) => normalizeBaseTheme(asString(raw), normalizeCustomThemes(file.customThemes), 'dark'),
  }),
  ownSetting<'customThemes', CustomTheme[]>({
    key: 'customThemes', section: 'design', scope: 'device', icon: SwatchBook, labelKey: 'start.design',
    default: [], normalize: normalizeCustomThemes,
  }),
  // Which drawing the interface's symbols take (`lib/iconPacks.ts`); checked against the imported packs beside it.
  ownSetting<'iconPack', IconPackSelection>({
    key: 'iconPack', section: 'design', scope: 'device', icon: Shapes, labelKey: 'settings.iconPacks',
    default: DEFAULT_ICON_PACK_ID,
    normalize: (raw, file) => normalizeIconPackChoice(asString(raw), normalizeCustomIconPacks(file.customIconPacks)),
  }),
  ownSetting<'customIconPacks', CustomIconPack[]>({
    key: 'customIconPacks', section: 'design', scope: 'device', icon: Shapes, labelKey: 'settings.iconPacks',
    default: [], normalize: normalizeCustomIconPacks,
  }),
  // The app-wide keyboard shortcuts the user changed (`lib/shortcuts.ts`); a command not listed keeps its default.
  ownSetting<'shortcuts', ShortcutOverrides>({
    key: 'shortcuts', section: 'shortcuts', scope: 'device', icon: Keyboard, labelKey: 'shortcuts.title',
    default: {}, normalize: normalizeShortcuts,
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

/** The settings page's APP sections, in order: this installation's, open without a vault. */
export const APP_SECTIONS = SETTINGS_SECTIONS.filter((s) => s.group === 'app');

/** The settings page's VAULT sections, in order: the open vault's. */
export const VAULT_SECTIONS = SETTINGS_SECTIONS.filter((s) => s.group === 'vault');

/** Whether a section is one of the app's — every setting in it must then be a device one (`catalog.test.ts`). */
export function isAppSection(section: SectionId): boolean {
  return APP_SECTIONS.some((s) => s.id === section);
}
