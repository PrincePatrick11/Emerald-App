/**
 * Every name the conversion writes into the new vault, frozen from Emerald
 * 0.1.3.6's own locale files (`git show v0.1.3.6:src/i18n/locales/<lang>.json`)
 * — the names the old installation showed. They become ordinary text of the
 * vault; the app's locale files gain nothing from the converter.
 */

export interface LegacyStrings {
  /** `nav.journal`, `nav.altar` — the names a built-in category carries in an `.emerald` file (the import finds it by its ID). */
  journal: string;
  altar: string;
  /** `wiki.categories.<id>` */
  wikiCategories: Record<string, string>;
  /** `operations.categories.<id>` */
  operationCategories: Record<string, string>;
  /** `journal.mood` */
  mood: string;
  /** `filters.status`, `operations.active`, `operations.inactive`, `operations.endDate`, `operations.version` */
  status: { name: string; active: string; inactive: string; endDate: string; version: string };
  /** `properties.paradigma`, `.bannung`, `.meditation`, `.meditationDuration`, `.linkedOperations`, `.linkedWikiArticles`, `creation.description` — the old sidebar's names. */
  fields: { paradigm: string; bannung: string; meditation: string; duration: string; operations: string; wiki: string; notes: string };
  /** The first line of a description for a task that had a due date, `{date}` in it; and the language the date is written in. Not a name of 0.1.x. */
  due: string;
  dateLocale: string;
  /** `common.yes`, `common.no` — the readable fallback of a yes/no field. */
  yes: string;
  no: string;
}

const STRINGS: Record<'de' | 'en' | 'es' | 'fr', LegacyStrings> = {
  de: {
    journal: 'Journal',
    altar: 'Altar',
    wikiCategories: {
      ritual: 'Ritual', deity: 'Gottheit', herb: 'Kraut', symbol: 'Symbol', tool: 'Werkzeug', concept: 'Konzept', // lang-ok
      spell: 'Zauber', paradigm: 'Paradigma', bannung: 'Bannung', meditation: 'Meditation', // lang-ok
      sigil_charging: 'Sigillen-Ladetechnik', other: 'Sonstiges', // lang-ok
    },
    operationCategories: { sigils: 'Sigillen', servitors: 'Servitoren' }, // lang-ok
    mood: 'Stimmung', // lang-ok
    status: { name: 'Status', active: 'Aktiv', inactive: 'Inaktiv', endDate: 'Enddatum', version: 'Version' }, // lang-ok
    fields: { paradigm: 'Paradigma', bannung: 'Bannung', meditation: 'Meditation', duration: 'Dauer (min)', operations: 'Operationen', wiki: 'Wiki-Artikel', notes: 'Notizen' }, // lang-ok
    due: 'Fällig: {date}', // lang-ok
    dateLocale: 'de',
    yes: 'Ja', // lang-ok
    no: 'Nein', // lang-ok
  },
  en: {
    journal: 'Journal',
    altar: 'Altar',
    wikiCategories: {
      ritual: 'Ritual', deity: 'Deity', herb: 'Herb', symbol: 'Symbol', tool: 'Tool', concept: 'Concept',
      spell: 'Spell', paradigm: 'Paradigm', bannung: 'Banishing', meditation: 'Meditation',
      sigil_charging: 'Sigil Charging', other: 'Other',
    },
    operationCategories: { sigils: 'Sigils', servitors: 'Servitors' },
    mood: 'Mood',
    status: { name: 'Status', active: 'Active', inactive: 'Inactive', endDate: 'End Date', version: 'Version' },
    fields: { paradigm: 'Paradigm', bannung: 'Banishing', meditation: 'Meditation', duration: 'Duration (min)', operations: 'Operations', wiki: 'Wiki Articles', notes: 'Notes' },
    due: 'Due: {date}',
    dateLocale: 'en',
    yes: 'Yes',
    no: 'No',
  },
  es: {
    journal: 'Diario',
    altar: 'Altar',
    wikiCategories: {
      ritual: 'Ritual', deity: 'Deidad', herb: 'Hierba', symbol: 'Símbolo', tool: 'Herramienta', concept: 'Concepto', // lang-ok
      spell: 'Hechizo', paradigm: 'Paradigma', bannung: 'Destierro', meditation: 'Meditación', // lang-ok
      sigil_charging: 'Carga de sigilos', other: 'Otro', // lang-ok
    },
    operationCategories: { sigils: 'Sigilos', servitors: 'Servidores' }, // lang-ok
    mood: 'Estado de ánimo', // lang-ok
    status: { name: 'Estado', active: 'Activa', inactive: 'Inactiva', endDate: 'Fecha de fin', version: 'Versión' }, // lang-ok
    fields: { paradigm: 'Paradigma', bannung: 'Destierro', meditation: 'Meditación', duration: 'Duración (min)', operations: 'Operaciones', wiki: 'Artículos wiki', notes: 'Notas' }, // lang-ok
    due: 'Vence: {date}', // lang-ok
    dateLocale: 'es',
    yes: 'Sí', // lang-ok
    no: 'No',
  },
  fr: {
    journal: 'Journal',
    altar: 'Autel',
    wikiCategories: {
      ritual: 'Rituel', deity: 'Divinité', herb: 'Herbe', symbol: 'Symbole', tool: 'Outil', concept: 'Concept', // lang-ok
      spell: 'Sort', paradigm: 'Paradigme', bannung: 'Bannissement', meditation: 'Méditation', // lang-ok
      sigil_charging: 'Chargement de sigils', other: 'Autre', // lang-ok
    },
    operationCategories: { sigils: 'Sigils', servitors: 'Serviteurs' }, // lang-ok
    mood: 'Humeur', // lang-ok
    status: { name: 'Statut', active: 'Active', inactive: 'Inactive', endDate: 'Date de fin', version: 'Version' }, // lang-ok
    fields: { paradigm: 'Paradigme', bannung: 'Bannissement', meditation: 'Méditation', duration: 'Durée (min)', operations: 'Opérations', wiki: 'Articles wiki', notes: 'Notes' }, // lang-ok
    due: 'Échéance : {date}', // lang-ok
    dateLocale: 'fr',
    yes: 'Oui', // lang-ok
    no: 'Non', // lang-ok
  },
};

/** The strings in `language` (its first part, `de-AT` → `de`), English for any other. */
export function legacyStrings(language: string): LegacyStrings {
  const base = (language || '').toLowerCase().split(/[-_]/)[0];
  return base in STRINGS ? STRINGS[base as keyof typeof STRINGS] : STRINGS.en;
}

/** A `t` for the fields' readable fallback (`fieldFallbackText`): yes and no from the frozen strings, any other key as it is. */
export function fallbackT(strings: LegacyStrings): (key: string) => string {
  return (key) => (key === 'blocks.fields.yes' ? strings.yes : key === 'blocks.fields.no' ? strings.no : key);
}
