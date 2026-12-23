import { closePreview, usePreviewStore } from '../../store/previewStore';
import TagPreview from './TagPreview';

/** Shows the preview window while one is open (`openPreview`). Mounted once, in the shell. */
export default function PreviewHost() {
  const target = usePreviewStore((s) => s.target);
  const opening = usePreviewStore((s) => s.opening);
  if (!target) return null;
  // Remounted on each opening: a chip clicked in the window
  // itself replaces it.
  return <TagPreview key={opening} id={target.id} onClose={closePreview} />;
}
