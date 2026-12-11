import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDLE_CHECK_MS, idleExpired, watchIdle } from './autoLock';

describe('locking after a while without input', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('counts the minutes from the last input', () => {
    expect(idleExpired(0, 5 * 60_000 - 1, 5)).toBe(false);
    expect(idleExpired(0, 5 * 60_000, 5)).toBe(true);
  });

  it('locks once the time passes without input, and only once', () => {
    const target = new EventTarget();
    const onIdle = vi.fn();
    watchIdle(target, 5, onIdle, () => Date.now());
    vi.advanceTimersByTime(5 * 60_000 - IDLE_CHECK_MS);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(IDLE_CHECK_MS);
    expect(onIdle).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(30 * 60_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('starts counting again with every key and mouse move', () => {
    const target = new EventTarget();
    const onIdle = vi.fn();
    watchIdle(target, 5, onIdle, () => Date.now());
    vi.advanceTimersByTime(4 * 60_000);
    target.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(4 * 60_000);
    target.dispatchEvent(new Event('pointermove'));
    vi.advanceTimersByTime(4 * 60_000);
    expect(onIdle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(60_000 + IDLE_CHECK_MS);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('locks on the first input after the time ran out unchecked — a sleeping computer, a throttled window', () => {
    const target = new EventTarget();
    const onIdle = vi.fn();
    let clock = 0;
    watchIdle(target, 5, onIdle, () => clock);
    // No timer ran meanwhile: the clock jumps past the time.
    clock = 6 * 60_000;
    target.dispatchEvent(new Event('pointermove'));
    expect(onIdle).toHaveBeenCalledTimes(1);
    target.dispatchEvent(new Event('keydown'));
    vi.advanceTimersByTime(30 * 60_000);
    expect(onIdle).toHaveBeenCalledTimes(1);
  });

  it('does nothing once stopped — the vault closed, the setting changed', () => {
    const onIdle = vi.fn();
    const stop = watchIdle(new EventTarget(), 5, onIdle, () => Date.now());
    stop();
    vi.advanceTimersByTime(60 * 60_000);
    expect(onIdle).not.toHaveBeenCalled();
  });
});

describe('withoutAutoLock', () => {
  it('holds the lock while its work runs, also when it fails', async () => {
    const { autoLockHeld, withoutAutoLock } = await import('./autoLock');
    expect(autoLockHeld()).toBe(false);
    let during = false;
    await withoutAutoLock(async () => { during = autoLockHeld(); });
    expect(during).toBe(true);
    await expect(withoutAutoLock(async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(autoLockHeld()).toBe(false);
  });
});
