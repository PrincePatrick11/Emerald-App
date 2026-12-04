import { openPreview } from '../store/previewStore';
import { openInNewTab } from '../store/tabStore';
import { middleClickHandlers } from './mouseButtons';
import type { ActiveView } from '../types';

/** The Tags collection with tag `id` expanded — the search's deep link. */
export function tagView(id: string): ActiveView {
  return { type: 'tags', id };
}

/**
 * A pointer on a tag chip: a click opens the tag window, a middle click the
 * tag's overview in a new tab, without the window. Spread onto the chip's button.
 */
export function tagChipHandlers(id: string) {
  return {
    onClick: () => openPreview({ kind: 'tag', id }),
    ...middleClickHandlers(() => openInNewTab(tagView(id))),
  };
}
