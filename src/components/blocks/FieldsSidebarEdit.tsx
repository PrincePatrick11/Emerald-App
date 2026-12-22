import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { EyeOff, Lock, Type } from '../../lib/emeraldIconSet';
import {
  canBeEmpty, canUse, elementLabel, elementKindLabelKey, elementUses, parseFields, serializeFields, withFieldUse,
  FIELD_USE_SETTINGS, FIELD_USES, type ElementDef, type FieldsModel,
} from '../../lib/blocks/fields';
import { useFieldFallbackText } from './useFieldFallbackText';
import { fieldKindView } from './fieldKindViews';
import SettingsSection, { SettingsRow, SettingsSwitchRow } from '../layout/settings/SettingsSection';
import type { BlockSidebarEditProps } from './blockSidebarViews';

/**
 * The settings of a field block in its settings field, as cards of rows like
 * the settings page's: per element its label, the settings of its own kind
 * (a choice's options, a card of their own), and where it shows outside the
 * block ("Show": in lists, in the properties, for filtering); then whether an
 * empty element is hidden while reading and whether the block is read-only.
 * With several elements each one's cards are titled by its name, and its
 * "hide when empty" stands on its first card. Every change rewrites the block
 * (JSON + fallback) via the stack, and Cancel rolls it back.
 */
export default function FieldsSidebarEdit({ block, update }: BlockSidebarEditProps) {
  const { t } = useTranslation();
  const text = useFieldFallbackText();
  const model = parseFields(block);

  const write = (next: FieldsModel) => update(serializeFields(block, next, text));
  const patchElement = (id: string, patch: Partial<ElementDef>) =>
    write({ ...model, elements: model.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)) });
  const elements = model.elements;
  const several = elements.length > 1;

  const hideEmptyRow = (element: ElementDef) => canBeEmpty(element.kind) && (
    <SettingsSwitchRow
      icon={EyeOff}
      label={t('blocks.fields.hideEmpty')}
      checked={element.hideWhenEmpty ?? model.display.readHideEmpty}
      onChange={(checked) => patchElement(element.id, {
        // Same as the block rule: no value of its own; the block's rule applies.
        hideWhenEmpty: checked === model.display.readHideEmpty ? undefined : checked,
      })}
    />
  );

  return (
    <>
      {elements.map((element) => {
        const Settings = fieldKindView(element)?.Settings;
        const uses = elementUses(element);
        return (
          <div key={element.id} className="block-settings-field-cards">
            <SettingsSection title={several ? elementLabel(t, element) : undefined}>
              <LabelRow element={element} onChange={(label) => patchElement(element.id, { label })} />
              {several && hideEmptyRow(element)}
            </SettingsSection>

            {Settings && <Settings element={element} variant="panel" onPatch={(patch) => patchElement(element.id, patch)} />}

            <SettingsSection title={t('blocks.placement.heading')} description={t('blocks.fields.uses.label')}>
              {FIELD_USES.map((use) => {
                const available = canUse(element.kind, use);
                const { icon, labelKey, hintKey } = FIELD_USE_SETTINGS[use];
                return (
                  <SettingsSwitchRow
                    key={use}
                    icon={icon}
                    label={t(labelKey)}
                    help={t(available ? hintKey : 'blocks.fields.uses.unavailable')}
                    checked={uses[use]}
                    disabled={!available}
                    onChange={(on) => patchElement(element.id, { uses: withFieldUse(element, use, on).uses })}
                  />
                );
              })}
            </SettingsSection>
          </div>
        );
      })}

      <SettingsSection>
        {/* One element: its "hide when empty" beside the block's "read-only", as both are about reading. */}
        {!several && elements[0] && hideEmptyRow(elements[0])}
        <SettingsSwitchRow
          icon={Lock}
          label={t('blocks.fields.readOnly')}
          help={t('blocks.fields.readOnlyHint')}
          checked={model.display.readOnly}
          onChange={(readOnly) => write({ ...model, display: { ...model.display, readOnly } })}
        />
      </SettingsSection>
    </>
  );
}

/** An element's label, typed in at the right of its row. */
function LabelRow({ element, onChange }: { element: ElementDef; onChange: (label: string) => void }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <SettingsRow icon={Type} label={t('blocks.fields.label')} htmlFor={id}>
      <input
        id={id}
        className="input-field settings-field selectable block-settings-field-input"
        value={element.label}
        placeholder={t(elementKindLabelKey(element.kind))}
        onChange={(e) => onChange(e.target.value)}
      />
    </SettingsRow>
  );
}
