import { describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { hasLiveView } from './liveEditor';
import { IMAGE_WIDTHS, isPresetWidth, presetWidth } from './imageWidths';

/** An editor `useEditor` has already thrown away (see `hasLiveView`): reading its view throws. */
function discarded(): Editor {
  // JSON content: parsing HTML would need a DOM this test runs without.
  const editor = new Editor({
    extensions: [StarterKit],
    content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Text' }] }] },
  });
  editor.destroy();
  return editor;
}

describe('a text editor without its view', () => {
  it('is recognised before its view is read', () => {
    const editor = discarded();
    expect(() => editor.view.dom).toThrow();
    expect(hasLiveView(editor)).toBe(false);
  });

  it('gives the image menu no width to measure, and does not throw', () => {
    const editor = discarded();
    for (const percent of IMAGE_WIDTHS) expect(() => presetWidth(editor, percent)).not.toThrow();
    expect(presetWidth(editor, 50)).toBeNull();
    expect(presetWidth(editor, 100)).toBe('100%');
  });

  it('marks no measured preset as set, only full width', () => {
    const editor = discarded();
    expect(isPresetWidth(editor, 25, '120px')).toBe(false);
    expect(isPresetWidth(editor, 50, undefined)).toBe(false);
    expect(isPresetWidth(editor, 100, '100%')).toBe(true);
  });
});
