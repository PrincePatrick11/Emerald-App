import { describe, expect, it, vi } from 'vitest';
import { flushPendingAdds, registerPendingAdd } from './pendingAdds';

/** A stand-in for what `AddField` registers — this tests the registry, not the field. */
function field(initial: string, add: (name: string) => Promise<unknown>) {
  let draft = initial;
  const flush = () => {
    const name = draft.trim();
    if (!name) return;
    draft = '';
    return add(name);
  };
  return { flush, get draft() { return draft; } };
}

describe('flushPendingAdds', () => {
  it('adds what a field holds once and waits until it is written', async () => {
    const written: string[] = [];
    const add = vi.fn((name: string) => new Promise<void>((resolve) => setTimeout(() => { written.push(name); resolve(); }, 5)));
    const f = field('  Buy candles ', add);
    const off = registerPendingAdd(f.flush);
    await flushPendingAdds();
    expect(written).toEqual(['Buy candles']);
    expect(f.draft).toBe('');
    // A second lock adds nothing more.
    await flushPendingAdds();
    expect(add).toHaveBeenCalledTimes(1);
    off();
  });

  it('adds nothing for an empty or blank field', async () => {
    const add = vi.fn(() => Promise.resolve());
    const offs = [registerPendingAdd(field('', add).flush), registerPendingAdd(field('   ', add).flush)];
    await flushPendingAdds();
    expect(add).not.toHaveBeenCalled();
    offs.forEach((off) => off());
  });

  it('skips a field taken off, and one failing add does not stop the others', async () => {
    const written: string[] = [];
    const gone = vi.fn(() => Promise.resolve());
    registerPendingAdd(field('gone', gone).flush)();
    const offs = [
      registerPendingAdd(field('fails', () => Promise.reject(new Error('db closed'))).flush),
      registerPendingAdd(field('works', async (name) => { written.push(name); }).flush),
    ];
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await flushPendingAdds();
    expect(gone).not.toHaveBeenCalled();
    expect(written).toEqual(['works']);
    expect(error).toHaveBeenCalledOnce();
    error.mockRestore();
    offs.forEach((off) => off());
  });
});
