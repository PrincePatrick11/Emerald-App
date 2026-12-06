import { useTranslation } from 'react-i18next';
import { ALargeSmall, Columns2, PanelTop, Type } from 'lucide-react';
import { useSettingsStore } from '../../../store/settingsStore';
import { AREA_FOCUS_OPTIONS, type AreaFocus } from '../../../lib/vaultSettings';
import { EDITOR_FONT_SIZE_OPTIONS, UI_SCALE_OPTIONS } from '../../../themes/theme';
import FontPicker from '../../ui/FontPicker';
import { SwitchRow } from '../../ui/Switch';
import SettingsChoiceButton, { SettingsChoiceRow } from './SettingsChoiceButton';
import SettingsSection, { SettingsDescription } from './SettingsSection';

const AREA_FOCUS_LABELS: Record<AreaFocus, string> = {
  frame: 'settings.areaFocusFrame',
  recede: 'settings.areaFocusRecede',
};

/** The vault's fonts and sizes, how the area worked in stands out and how its tabs open. Language and theme belong to the device, on the start page. */
export default function GeneralPage() {
  const { t } = useTranslation();

  const appearance = useSettingsStore((s) => s.settings.appearance);
  const openInBackground = useSettingsStore((s) => s.settings.tabs.openInBackground);
  const update = useSettingsStore((s) => s.update);

  return (
    <>
      <SettingsSection icon={<Type size={14} />} title={t('settings.text')}>
        <div className="space-y-3">
          <div>
            <label htmlFor="settings-ui-font" className="label-xs flex items-center gap-2 mb-1">
              {t('settings.uiFont')}
            </label>
            <SettingsDescription>{t('settings.uiFontHint')}</SettingsDescription>
            <FontPicker
              id="settings-ui-font"
              value={appearance.uiFont}
              onChange={(uiFont) => update('appearance', { uiFont })}
              fallback="sans"
              triggerClassName="input-field settings-field"
            />
          </div>
          <div>
            <p className="label-xs flex items-center gap-2 mb-1">
              <ALargeSmall size={14} />
              {t('settings.uiScale')}
            </p>
            <SettingsDescription>{t('settings.uiScaleHint')}</SettingsDescription>
            <SettingsChoiceRow>
              {UI_SCALE_OPTIONS.map((scale) => (
                <SettingsChoiceButton
                  key={scale}
                  active={appearance.uiScale === scale}
                  onClick={() => update('appearance', { uiScale: scale })}
                  className="tabular-nums"
                >
                  {t('common.percentValue', { value: scale })}
                </SettingsChoiceButton>
              ))}
            </SettingsChoiceRow>
          </div>
          <div>
            <label htmlFor="settings-editor-font" className="label-xs flex items-center gap-2 mb-1">
              {t('settings.editorFont')}
            </label>
            <SettingsDescription>{t('settings.editorFontHint')}</SettingsDescription>
            <FontPicker
              id="settings-editor-font"
              value={appearance.editorFont}
              onChange={(editorFont) => update('appearance', { editorFont })}
              fallback="serif"
              triggerClassName="input-field settings-field"
            />
          </div>
          <div>
            <p className="label-xs flex items-center gap-2 mb-1">
              <ALargeSmall size={14} />
              {t('settings.editorFontSize')}
            </p>
            <SettingsDescription>{t('settings.editorFontSizeHint')}</SettingsDescription>
            <SettingsChoiceRow>
              {EDITOR_FONT_SIZE_OPTIONS.map((size) => (
                <SettingsChoiceButton
                  key={size}
                  active={appearance.editorFontSize === size}
                  onClick={() => update('appearance', { editorFontSize: size })}
                  className="tabular-nums"
                >
                  {t('common.pixelValue', { value: size })}
                </SettingsChoiceButton>
              ))}
            </SettingsChoiceRow>
          </div>
        </div>
      </SettingsSection>
      <SettingsSection icon={<Columns2 size={14} />} title={t('settings.areasSection')} description={t('settings.areasSectionHint')}>
        <SettingsChoiceRow>
          {AREA_FOCUS_OPTIONS.map((focus) => (
            <SettingsChoiceButton
              key={focus}
              active={appearance.areaFocus === focus}
              onClick={() => update('appearance', { areaFocus: focus })}
            >
              {t(AREA_FOCUS_LABELS[focus])}
            </SettingsChoiceButton>
          ))}
        </SettingsChoiceRow>
      </SettingsSection>
      <SettingsSection icon={<PanelTop size={14} />} title={t('settings.tabsSection')} description={t('settings.tabsSectionHint')}>
        <SwitchRow
          variant="panel"
          label={t('settings.openTabsInBackground')}
          hint={t('settings.openTabsInBackgroundHint')}
          checked={openInBackground}
          onChange={(value) => update('tabs', { openInBackground: value })}
        />
      </SettingsSection>
    </>
  );
}
