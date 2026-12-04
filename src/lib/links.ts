import { isValidLinkTarget } from './internalLinkHtml';
import type { LinkTargetKind } from '../types';

/** What the sidebar's linking field sends to the editor. Matches
 *  `SuggestionItem` (where `label` is required), but stays
 *  self-contained here: `lib/` imports no components. */
export interface EntryLinkRequest {
  id: string;
  targetKind: LinkTargetKind;
  label: string;
  icon?: string | null;
  /** Heading above the appended link — see `SuggestionItem.categoryLabel`. */
  categoryLabel?: string;
  /**
   * Removing a link to a gone target, whose category is no longer known: the
   * headings an appended link block could have been given (every category's
   * label). Only consulted where `categoryLabel` would be.
   */
  headingLabels?: readonly string[];
  entry_number?: number | null;
}

// Lives in `internalLinkHtml.ts`, because the pure block modules need it too.
export { isValidLinkTarget };

/** The area a request comes from — only that area's editor answers it. */
interface AreaScoped { areaId: string }

/**
 * The sidebar does not know the TipTap editor — it asks it via an event
 * to append a link at the bottom. The same pattern as `internal-link-navigate`:
 * the editor of the open view listens as long as it is editable.
 */

export const APPEND_ENTRY_LINK_EVENT = 'entry-link-append';

/** `true` if an editable editor accepted the request (it acknowledges
 *  with `preventDefault`). `false` means: nobody is listening right now — the caller
 *  must then not treat the link as inserted. */
export function requestEntryLinkAppend(item: EntryLinkRequest, areaId: string): boolean {
  const event = new CustomEvent<EntryLinkRequest & AreaScoped>(APPEND_ENTRY_LINK_EVENT, {
    detail: { ...item, areaId },
    cancelable: true,
  });
  return !document.dispatchEvent(event);
}

/**
 * Request to the open editor to jump to a link in the content and briefly
 * highlight it. Counterpart to appending — with the same acknowledgement rule:
 * `false` means the link is not (or no longer) in the entry, and the caller may
 * navigate to the target instead.
 */
export const REVEAL_ENTRY_LINK_EVENT = 'entry-link-reveal';

export function requestEntryLinkReveal(target: { id: string; targetKind: LinkTargetKind }, areaId: string): boolean {
  const event = new CustomEvent(REVEAL_ENTRY_LINK_EVENT, {
    detail: { ...target, areaId },
    cancelable: true,
  });
  return !document.dispatchEvent(event);
}

/**
 * Request to the editor to remove the link from the content. With the same
 * acknowledgement rule: `false` means no editable editor is listening or the
 * link is not in the text.
 *
 * `categoryLabel` is part of it, even though it is not needed to find the link:
 * the editor only clears an appended link block together with its heading
 * if the heading's text is exactly this category. Without it, the heading
 * would stay. For a gone target, whose category is unknown, `headingLabels`
 * stands in.
 */
export const REMOVE_ENTRY_LINK_EVENT = 'entry-link-remove';

export function requestEntryLinkRemove(
  target: Pick<EntryLinkRequest, 'id' | 'targetKind' | 'categoryLabel' | 'headingLabels'>,
  areaId: string,
): boolean {
  const event = new CustomEvent(REMOVE_ENTRY_LINK_EVENT, {
    detail: { ...target, areaId },
    cancelable: true,
  });
  return !document.dispatchEvent(event);
}

/**
 * The other side of the three `requestEntryLink*` requests: checks the target and
 * acknowledges via `preventDefault` if `handler` accepted the request.
 * Returns the unsubscribe function.
 *
 * Together with the request functions, the whole protocol lives here —
 * before, the receiver side stood in the text editor three times, almost identical.
 */
export function subscribeEntryLinkRequest(
  eventName: string,
  handler: (target: EntryLinkRequest) => boolean,
  areaId: string,
): () => void {
  const listener = (e: Event) => {
    const detail = (e as CustomEvent<EntryLinkRequest & AreaScoped>).detail;
    if (!isValidLinkTarget(detail)) return;
    // Every area has its own editor: a request from one area's properties is not for the other's.
    if (detail.areaId !== areaId) return;
    if (handler(detail)) e.preventDefault();
  };
  document.addEventListener(eventName, listener);
  return () => document.removeEventListener(eventName, listener);
}
