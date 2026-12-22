import { forwardRef, useEffect, useState, type HTMLAttributes, type ImgHTMLAttributes } from 'react';
import { useTranslation } from 'react-i18next';
import { ImageOff } from '../../lib/emeraldIconSet';
import { imageSrc, storedImageName } from '../../lib/images';
import { useImageStore } from '../../store/imageStore';

/**
 * A stored picture as a place keeps it — a text, an image field — and what
 * shows when it is gone: "Image no longer available", where the picture stood, as a gone
 * link stays struck through. Gone is a picture whose details are in the trash
 * (`trashedFiles`), whose file this session removed (`purgedFiles`), or whose
 * file is missing — deleted for good earlier, or not brought along by an
 * import. Nothing is rewritten: restoring the picture brings it back by
 * itself, and the hint stays until someone removes it.
 */

/** Whether the picture `ref` names is gone, and the `onError` that tells when its file is missing. */
export function usePictureGone(ref: string | null | undefined): { gone: boolean; onError: () => void } {
  const file = storedImageName(ref);
  const deleted = useImageStore((s) => (file ? s.trashedFiles.has(file) || s.purgedFiles.has(file) : false));
  // Per file: another picture in the same place loads afresh.
  const [failed, setFailed] = useState<string | null>(null);
  // The file turned up in the folder (stored again, an import): try again.
  const inFolder = useImageStore((s) => (file ? s.files.some((f) => f.name === file) : false));
  useEffect(() => { if (inFolder) setFailed(null); }, [inFolder]);
  return {
    gone: !!file && (deleted || failed === file),
    onError: () => { if (file) setFailed(file); },
  };
}

/** "Image no longer available": muted, with its symbol and a tooltip — the one look for every place. */
export const PictureGoneHint = forwardRef<HTMLSpanElement, HTMLAttributes<HTMLSpanElement>>(
  function PictureGoneHint({ className, ...rest }, ref) {
    const { t } = useTranslation();
    return (
      <span ref={ref} title={t('images.goneHint')} {...rest} className={className ? `picture-gone ${className}` : 'picture-gone'}>
        <ImageOff size={14} aria-hidden />
        <span>{t('images.gone')}</span>
      </span>
    );
  },
);

/** The stored picture `file`, or "Image no longer available" in its place. */
export default function VaultPicture({ file, ...img }: { file: string } & Omit<ImgHTMLAttributes<HTMLImageElement>, 'src' | 'onError'>) {
  const { gone, onError } = usePictureGone(file);
  if (gone) return <PictureGoneHint />;
  return <img {...img} src={imageSrc(file)} onError={onError} />;
}
