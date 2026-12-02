import type { Editor } from '@tiptap/core';

/**
 * Whether the editor is still the live one — checked before an effect or a
 * render reads `editor.view` or hands the editor on (to the host). The same
 * as `!editor.isDestroyed`: TipTap reports an editor without a view as
 * destroyed. Event handlers and async callbacks test that directly.
 *
 * `useEditor` can hand out an editor and throw it away before the effects of
 * that render run: on a slow render (a tab restored on startup) its 1 ms
 * destroy timer fires first, and a replacement follows on the next render.
 * The effects of the earlier render still hold the discarded editor; reading
 * its view throws, and the block shows its "cannot be read" notice although
 * the content is whole. Skipping it is enough: the replacement changes the
 * effects' `editor` dependency, and they run again with it.
 */
export function hasLiveView(editor: Editor): boolean {
  return !editor.isDestroyed;
}
