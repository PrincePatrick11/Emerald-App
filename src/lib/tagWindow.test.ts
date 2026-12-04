import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.hoisted(() => {
  const data = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => { data.set(key, value); },
    removeItem: (key: string) => { data.delete(key); },
    clear: () => data.clear(),
    key: (index: number) => [...data.keys()][index] ?? null,
    get length() { return data.size; },
  } as Storage;
});

import { closePreview, openPreview, usePreviewStore } from '../store/previewStore';
import { tagChipHandlers, tagView } from './tagWindow';
import { getActiveView, openTabs, resetTabs } from '../store/tabStore';

const mouse = (button: number) => ({ button, preventDefault: vi.fn() }) as unknown as React.MouseEvent;

describe('the tag window', () => {
  beforeEach(() => {
    resetTabs();
    closePreview();
  });

  it('opens on a click on a tag chip and closes again', () => {
    tagChipHandlers('t1').onClick();
    expect(usePreviewStore.getState().target).toEqual({ kind: 'tag', id: 't1' });
    closePreview();
    expect(usePreviewStore.getState().target).toBeNull();
  });

  it('counts each opening, so the same tag again is a fresh window', () => {
    openPreview({ kind: 'tag', id: 't1' });
    const first = usePreviewStore.getState().opening;
    openPreview({ kind: 'tag', id: 't1' });
    expect(usePreviewStore.getState().opening).toBe(first + 1);
  });

  it('opens the tag\'s overview in a new tab on a middle click, without the window', () => {
    const event = mouse(1);
    tagChipHandlers('t1').onAuxClick(event);
    expect(event.preventDefault).toHaveBeenCalled();
    expect(openTabs().map((tab) => tab.view)).toEqual([tagView('t1')]);
    expect(getActiveView()).toEqual({ type: 'tags', id: 't1' });
    expect(usePreviewStore.getState().target).toBeNull();
  });

  it('leaves other buttons alone', () => {
    tagChipHandlers('t1').onAuxClick(mouse(2));
    expect(openTabs()).toEqual([]);
  });

  it('cancels the middle press, so no autoscroll swallows the click', () => {
    const press = mouse(1);
    tagChipHandlers('t1').onMouseDown(press);
    expect(press.preventDefault).toHaveBeenCalled();
    const left = mouse(0);
    tagChipHandlers('t1').onMouseDown(left);
    expect(left.preventDefault).not.toHaveBeenCalled();
  });
});
