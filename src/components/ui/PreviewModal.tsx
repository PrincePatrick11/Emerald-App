import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { PanelTopOpen } from 'lucide-react';
import Modal from './Modal';
import Button from './Button';

/**
 * The preview window: a look at one thing without leaving the page — a tag
 * (`TagPreview`), later a link's target. A `Modal` of fixed size whose sheet
 * starts with `head` (what it is: name, colour, how often it is used) and
 * scrolls `children` below; the footer holds "Open in New Tab": the caller's
 * `onOpenInTab` brings the same overview into a tab of its own and closes the window. Opened app-wide
 * through `previewStore`, shown by `PreviewHost`.
 */
export default function PreviewModal({ title, head, onOpenInTab, onClose, children }: {
  /** The modal's heading: what kind of thing it previews. */
  title: string;
  head: ReactNode;
  onOpenInTab: () => void;
  onClose: () => void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <Modal
      title={title}
      onClose={onClose}
      widthClassName="w-full max-w-[560px]"
      // A fixed height, like the task dialog: the window stays put whatever it lists; the body scrolls.
      maxHeightClassName="h-[min(560px,90vh)]"
      bodyClassName="preview-body"
      footer={(
        <Button tone="jade" onClick={onOpenInTab}>
          <PanelTopOpen size={14} /> {t('contextMenu.openInNewTab')}
        </Button>
      )}
    >
      <div className="preview-head">{head}</div>
      <div className="preview-content">{children}</div>
    </Modal>
  );
}
