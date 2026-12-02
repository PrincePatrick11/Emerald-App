import type { Editor } from '@tiptap/core';
import { hasLiveView } from './liveEditor';

/**
 * The widths the image menu offers, in percent of the editor's width. Stored
 * like a resize: in pixels at the width of the moment, full width as `100%`.
 */
export const IMAGE_WIDTHS = [25, 50, 100] as const;

/** A preset as the image's stored width; `null` without a view to measure (see `hasLiveView`). */
export function presetWidth(editor: Editor, percent: number): string | null {
  if (percent === 100) return '100%';
  if (!hasLiveView(editor)) return null;
  return `${Math.round((editor.view.dom.getBoundingClientRect().width * percent) / 100)}px`;
}

/** Whether a stored width counts as the preset: at the current width, to the pixel. */
export function isPresetWidth(editor: Editor, percent: number, stored: string | undefined): boolean {
  const preset = presetWidth(editor, percent);
  if (preset === null) return false;
  if (!stored || !preset.endsWith('px') || !stored.endsWith('px')) return stored === preset;
  return Math.abs(parseFloat(stored) - parseFloat(preset)) <= 1;
}
