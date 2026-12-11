import { useTranslation } from 'react-i18next';
import { settingsInSection, type SETTINGS_SECTIONS } from '../../../lib/settings/catalog';
import { hasGenericRow, type SettingDef } from '../../../lib/settings/define';
import SettingRow from './SettingRow';
import SettingsSection from './SettingsSection';
import { SECTION_CONTENT, SECTION_INTRO, type SectionContentProps } from './settingViews';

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
 * One section of the settings, opened on the settings page: its intro card if it has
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
