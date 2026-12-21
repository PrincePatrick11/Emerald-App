import { useTranslation } from 'react-i18next';
import IconSwitchGroup from './IconSwitchGroup';
import { canUse, elementUses, FIELD_USE_SETTINGS, FIELD_USES, type ElementDef, type FieldUse } from '../../lib/blocks/fields';

/**
 * A field's three settings of how it shows outside its block — info line,
 * properties panel, filter and sort (`FieldUse`) — as three small switches
 * in a shared frame (`IconSwitchGroup`), each a short word ("List",
 * "Properties", "Filter") like the choices beside it, with its tooltip. The
 * builder's look; the block's settings field shows the uses as switch rows
 * (`FieldsSidebarEdit`). A use the field's kind
 * cannot have stays in its place, greyed out, so the rows line up.
 *
 * A change names the one use and its new state; the caller applies it to
 * the field as it is then (`withFieldUse`), so two quick clicks both hold.
 */
export default function FieldUseToggles({ element, onChange }: { element: ElementDef; onChange: (use: FieldUse, on: boolean) => void }) {
  const { t } = useTranslation();
  const uses = elementUses(element);
  return (
    <IconSwitchGroup
      label={t('blocks.fields.uses.label')}
      switches={FIELD_USES.map((use) => {
        const { shortKey, hintKey } = FIELD_USE_SETTINGS[use];
        const available = canUse(element.kind, use);
        return {
          key: use,
          text: t(shortKey),
          title: `${t(shortKey)} — ${t(available ? hintKey : 'blocks.fields.uses.unavailable')}`,
          on: uses[use],
          disabled: !available,
        };
      })}
      onToggle={(use, on) => onChange(use as FieldUse, on)}
    />
  );
}
