import { afterEach, describe, expect, it } from 'vitest';
import { hasDirtyDialog, keepOpenDialogs, registerOpenDialog, resolveOpenDialogs } from './openDialogs';

const open: (() => void)[] = [];
afterEach(() => open.splice(0).forEach((close) => close()));

/** A dialog answering `answer`; discarded, it closes. */
function dialog(name: string, dirty: boolean, answer: boolean, asked: string[]) {
  const close = registerOpenDialog({
    isDirty: () => dirty,
    ask: async () => { asked.push(name); if (answer) close(); return answer; },
    keep: () => {},
  });
  open.push(close);
}

describe('open dialogs before everything closes', () => {
  it('without changes ask nothing', async () => {
    const asked: string[] = [];
    dialog('a', false, false, asked);
    expect(hasDirtyDialog()).toBe(false);
    expect(await resolveOpenDialogs()).toBe(true);
    expect(asked).toEqual([]);
  });

  it('are asked from the top, and keeping one stops there', async () => {
    const asked: string[] = [];
    dialog('a', true, true, asked);
    dialog('b', true, false, asked);
    dialog('c', true, true, asked);
    expect(hasDirtyDialog()).toBe(true);
    expect(await resolveOpenDialogs()).toBe(false);
    expect(asked).toEqual(['c', 'b']);
  });

  it('a question nobody answers is kept when the vault locks itself', async () => {
    let answer = (_leave: boolean) => {};
    open.push(registerOpenDialog({ isDirty: () => true, ask: () => new Promise((resolve) => { answer = resolve; }), keep: () => answer(false) }));
    const leaving = resolveOpenDialogs();
    keepOpenDialogs();
    expect(await leaving).toBe(false);
  });

  it('all discarded let go', async () => {
    const asked: string[] = [];
    dialog('a', true, true, asked);
    dialog('b', true, true, asked);
    expect(await resolveOpenDialogs()).toBe(true);
    expect(hasDirtyDialog()).toBe(false);
  });
});
