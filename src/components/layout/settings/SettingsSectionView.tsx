import { useTranslation } from 'react-i18next';
import { settingsInSection, type SETTINGS_SECTIONS } from '../../../lib/settings/catalog';
import { hasGenericRow, type SettingDef } from '../../../lib/settings/define';
import { settingSummary } from '../../../lib/settings/summary';
import { useSettingValue } from '../../../hooks/useSettingValue';
import SettingRow from './SettingRow';
import SettingsSection from './SettingsSection';
import { SECTION_CONTENT, SECTION_INTRO, SECTION_VALUE, type CockpitVaultProps, type SectionContentProps } from './settingViews';

export type Section = (typeof SETTINGS_SECTIONS)[number];

/** The settings a section draws as rows, in catalog order. */
function rowsOf(section: Section): SettingDef[] {
  return settingsInSection(section.id).filter(hasGenericRow);
}

/** The rows on their cards: rows that follow each other with the same `card` share one. */
function cardsOf(rows: SettingDef[]): { title?: string; rows: SettingDef[] }[] {
  const cards: { title?: string; rows: SettingDef[] }[] = [];
  for (const def of rows) {
    const last = cards[cards.length - 1];
    if (last && last.title === def.card) last.rows.push(def);
    else cards.push({ title: def.card, rows: [def] });
  }
  return cards;
}

/**
 * One section of the settings, opened in the cockpit: its intro card if it has
 * one (a sample, a chain), its rows from the catalog on their cards, then —
 * for a section with content of its own — that content's cards.
 */
export default function SettingsSectionView({ section, ...contentProps }: { section: Section } & SectionContentProps) {
  const { t } = useTranslation();
  const cards = cardsOf(rowsOf(section));
  const Intro = SECTION_INTRO[section.id];
  const Own = 'own' in section && section.own ? SECTION_CONTENT[section.id] : null;

  return (
    <>
      {Intro && <Intro />}
      {cards.map((card) => (
        <SettingsSection key={card.rows[0].key} title={card.title && t(card.title)}>
          {card.rows.map((def) => <SettingRow key={def.key} def={def} />)}
        </SettingsSection>
      ))}
      {Own && <Own {...contentProps} />}
    </>
  );
}

/** Settings whose value alone says what the section is set to: a switch's "on" says nothing out of its row. */
const SUMMARY_KINDS = new Set<SettingDef['kind']>(['choice', 'number', 'font']);
/** How many values the cockpit's list shows per section. */
const SUMMARY_COUNT = 2;

/**
 * The grey value of a section in the cockpit's list: its own (`SECTION_VALUE`)
 * or the values of its first settings that say something on their own,
 * joined by a dot — "Inter · 100 %".
 */
export function SectionSummary({ section, ...vault }: { section: Section } & CockpitVaultProps) {
  const Own = SECTION_VALUE[section.id];
  if (Own) return <Own {...vault} />;
  const defs = rowsOf(section).filter((def) => SUMMARY_KINDS.has(def.kind)).slice(0, SUMMARY_COUNT);
  return (
    <>
      {defs.map((def, i) => (
        <span key={def.key}>
          {i > 0 && ' · '}
          <SettingValueText def={def} />
        </span>
      ))}
    </>
  );
}

function SettingValueText({ def }: { def: SettingDef }) {
  const { t } = useTranslation();
  const [value] = useSettingValue(def);
  return <>{settingSummary(def, value, t)}</>;
}
