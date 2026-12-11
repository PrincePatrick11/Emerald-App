import { useTranslation } from 'react-i18next';
import { openUrl } from '@tauri-apps/plugin-opener';
import Modal from '../../ui/Modal';
import Button from '../../ui/Button';

/** Opens a web address in the browser, without asking. */
export function openExternalUrl(href: string): void {
  openUrl(href).catch((err: unknown) => console.error('[link] open failed:', err));
}

/**
 * "Open this link?" before a web address in a text goes to the browser — with
 * "Ask before opening web links" on (Settings → Editor). It shows the whole
 * address, so a link whose text says something else is seen for what it is.
 */
export default function ExternalLinkQuestion({ url, onClose }: { url: string; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <Modal
      title={t('editor.openLinkTitle')}
      onClose={onClose}
      widthClassName="w-[420px]"
      footer={(
        <>
          <Button tone="neutral" onClick={onClose}>{t('common.cancel')}</Button>
          <Button tone="jade" onClick={() => { openExternalUrl(url); onClose(); }}>{t('editor.openLinkConfirm')}</Button>
        </>
      )}
    >
      <p className="text-sm text-secondary mb-2">{t('editor.openLinkQuestion')}</p>
      <p className="text-xs text-muted break-all select-text" data-external-url>{url}</p>
    </Modal>
  );
}
