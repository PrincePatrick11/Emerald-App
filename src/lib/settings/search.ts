import { SETTINGS_SECTIONS, settingsInSection, type SectionId } from './catalog';
import type { SectionDef, Translate } from './define';

/**
 * The settings page's search over the catalog: every section by its name and every
 * setting the settings page shows by its name and its help text, in the user's
 * language. A hit leads to its section — and, for a setting, to its row.
 */
export interface SettingsHit {
  section: SectionId;
  /** The setting's key, as its row's `data-setting`; absent for a section's own hit. */
  setting?: string;
  label: string;
}

/** Lower case, accents gone ("Größe" finds "grosse" and "größe"), spaces collapsed. lang-ok */
export function foldForSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/ß/g, 'ss')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/** At most this many hits: the navigation is narrow, a longer list is no help. */
const MAX_HITS = 12;

/**
 * Hits for `query` among the sections `canOpen` lets through, a section's own
 * hit first, then names before help texts, each in catalog order.
 */
export function searchSettings(query: string, t: Translate, canOpen: (section: SectionId) => boolean): SettingsHit[] {
  const q = foldForSearch(query);
  if (!q) return [];
  const sections = SETTINGS_SECTIONS.filter((s) => s.group !== 'elsewhere' && canOpen(s.id));
  const byName: SettingsHit[] = [];
  const byHelp: SettingsHit[] = [];
  for (const section of sections) {
    if (foldForSearch(t(section.labelKey)).includes(q)) byName.push({ section: section.id, label: t(section.labelKey) });
    const rows: NonNullable<SectionDef['rows']> = 'rows' in section ? section.rows : [];
    for (const row of rows) {
      const label = t(row.labelKey);
      if (foldForSearch(label).includes(q)) byName.push({ section: section.id, setting: row.key, label });
      else if (row.helpKey && foldForSearch(t(row.helpKey)).includes(q)) byHelp.push({ section: section.id, setting: row.key, label });
    }
    for (const def of settingsInSection(section.id)) {
      // Settings without a row of their own are found through their section's name.
      if (def.kind === 'own') continue;
      const label = t(def.labelKey);
      if (foldForSearch(label).includes(q)) byName.push({ section: section.id, setting: def.key, label });
      else if (def.helpKey && foldForSearch(t(def.helpKey)).includes(q)) byHelp.push({ section: section.id, setting: def.key, label });
    }
  }
  return [...byName, ...byHelp].slice(0, MAX_HITS);
}
