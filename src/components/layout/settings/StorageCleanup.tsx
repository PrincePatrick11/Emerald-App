import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Image } from '../../../lib/emeraldIconSet';
import Button from '../../ui/Button';
import { deleteImageFiles, findUnusedImages } from '../../../lib/images';
import { deleteIconFiles, findUnusedIcons } from '../../../lib/icons';
import { getDb } from '../../../lib/db';
import { fileNamesHeldByDrafts } from '../../../store/draftStore';
import { useSettingsStore } from '../../../store/settingsStore';
import { railIconFiles } from '../../../lib/railLayout';
import { formatBytes } from '../../../lib/helpers';
import SettingsSection, { SettingsCardBody, SettingsRow, SettingsStatus } from './SettingsSection';

/** The Images section's own part: pictures and icons on the disk that nothing
 *  uses any more, and removing them — it reads the open vault's database. */
export default function StorageCleanup() {
  const { t } = useTranslation();

  // Cleaning up the image store and the icons beside it: count first, then
  // delete on confirmation. One action for both — an icon is a picture too.
  const [unused, setUnused] = useState<{ names: string[]; bytes: number; images: string[]; icons: string[] } | null>(null);
  const [scanning, setScanning] = useState(false);
  const [cleanupFreed, setCleanupFreed] = useState<number | null>(null);
  const byteUnits: [string, string, string] = [
    t('common.bytes'), t('common.kilobytes'), t('common.megabytes'),
  ];

  async function scanUnusedImages() {
    setScanning(true);
    setCleanupFreed(null);
    try {
      const db = await getDb();
      const [found, foundIcons] = await Promise.all([findUnusedImages(db), findUnusedIcons(db)]);
      // A file an unsaved draft of a template or a block already names stays.
      const held = fileNamesHeldByDrafts();
      const images = found.names.filter((name) => !held.has(name));
      // The rail's groups name their pictures in the vault's settings, not in the database.
      const ofRail = new Set(railIconFiles(useSettingsStore.getState().settings.rail.layout));
      const icons = foundIcons.names.filter((name) => !held.has(name) && !ofRail.has(name));
      const sizes = new Map([...found.sizes, ...foundIcons.sizes]);
      const bytes = [...images, ...icons].reduce((total, name) => total + (sizes.get(name) ?? 0), 0);
      setUnused({ names: [...images, ...icons], bytes, images, icons });
    } catch (e) {
      console.error('[images] scan failed', e);
      setUnused({ names: [], bytes: 0, images: [], icons: [] });
    } finally {
      setScanning(false);
    }
  }

  async function removeUnusedImages() {
    if (!unused?.names.length) return;
    try {
      const [images, iconBytes] = await Promise.all([
        unused.images.length ? deleteImageFiles(unused.images) : Promise.resolve(0),
        unused.icons.length ? deleteIconFiles(unused.icons) : Promise.resolve(0),
      ]);
      setCleanupFreed(images + iconBytes);
      setUnused(null);
    } catch (e) {
      console.error('[images] cleanup failed', e);
    }
  }

  return (
    <SettingsSection title={t('settings.cleanupTitle')} description={t('settings.storageHint')}>
      <SettingsRow icon={Image} label={t('settings.cleanupImages')}>
        {unused === null ? (
          <Button onClick={scanUnusedImages} disabled={scanning} tone="neutral">
            {scanning ? t('settings.cleanupScanning') : t('settings.cleanupScan')}
          </Button>
        ) : unused.names.length === 0 ? (
          <span className="text-xs text-muted">{t('settings.cleanupNone')}</span>
        ) : (
          <span className="flex items-center gap-2">
            <span className="text-xs text-secondary">
              {t('settings.cleanupFound', { count: unused.names.length, size: formatBytes(unused.bytes, byteUnits) })}
            </span>
            <Button onClick={removeUnusedImages} tone="danger">
              {t('settings.cleanupDelete')}
            </Button>
          </span>
        )}
      </SettingsRow>
      {cleanupFreed !== null && (
        <SettingsCardBody>
          <SettingsStatus tone="success">
            {t('settings.cleanupDone', { size: formatBytes(cleanupFreed, byteUnits) })}
          </SettingsStatus>
        </SettingsCardBody>
      )}
    </SettingsSection>
  );
}
