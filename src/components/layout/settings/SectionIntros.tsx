import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from '../../../lib/emeraldIconSet';
import { useSettingsStore } from '../../../store/settingsStore';
import { fontStack } from '../../../themes/theme';
import SettingsSection, { SettingsCardBody } from './SettingsSection';

/** The editor section's sample: a line in the editor's font and size, as an entry shows it. */
export function EditorSample() {
  const { t } = useTranslation();
  const appearance = useSettingsStore((s) => s.settings.appearance);
  return (
    <SettingsSection title={t('settings.editorSample')}>
      <SettingsCardBody>
        <p
          className="settings-editor-sample"
          style={{ fontFamily: fontStack(appearance.editorFont, 'serif'), fontSize: appearance.editorFontSize }}
        >
          {t('settings.editorSampleText')}
        </p>
      </SettingsCardBody>
    </SettingsSection>
  );
}

/**
 * The images section's chain: what happens to a picture on the way in — a
 * photo becomes JPEG, the longest edge shrinks, a file still too large is
 * turned away — each step as the rows below set it.
 */
export function ImageFlow() {
  const { t } = useTranslation();
  const images = useSettingsStore((s) => s.settings.images);
  const steps = [
    {
      on: images.optimizePhotos,
      value: t('settings.flowPhoto'),
      note: images.optimizePhotos ? t('settings.flowPhotoJpeg') : t('settings.flowPhotoKept'),
    },
    {
      on: images.maxEdge !== null,
      value: images.maxEdge === null ? t('settings.imageMaxEdgeOriginal') : t('common.pixelValue', { value: images.maxEdge }),
      note: images.maxEdge === null ? t('settings.flowEdgeKept') : t('settings.flowEdge'),
    },
    {
      on: images.maxSizeMb !== null,
      value: images.maxSizeMb === null
        ? t('settings.imageMaxSizeUnlimited')
        : t('settings.flowMax', { size: `${images.maxSizeMb} ${t('common.megabytes')}` }),
      note: images.maxSizeMb === null ? t('settings.flowMaxNone') : t('settings.flowMaxRejected'),
    },
  ];
  return (
    <SettingsSection title={t('settings.flowTitle')}>
      <SettingsCardBody>
        <ol className="settings-flow">
          {steps.map((step, i) => (
            <Fragment key={i}>
              {i > 0 && <ChevronRight size={14} aria-hidden className="shrink-0 text-subtle" />}
              <li className={`settings-flow-step${step.on ? ' settings-flow-step-on' : ''}`}>
                <b>{step.value}</b>
                <span>{step.note}</span>
              </li>
            </Fragment>
          ))}
        </ol>
      </SettingsCardBody>
    </SettingsSection>
  );
}
