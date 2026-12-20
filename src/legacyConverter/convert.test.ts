import { describe, expect, it, vi } from 'vitest';

// The app's stores read the browser's storage on loading.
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
const tauri = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock('@tauri-apps/api/core', () => tauri);

import { convertLegacyFile, releaseConverted } from './convert';

describe('letting go of a converted file', () => {
  it('waits for a conversion under way: its scratch databases are not closed under it', async () => {
    const calls: string[] = [];
    let finishReading: (text: string) => void = () => {};
    tauri.invoke.mockImplementation((command: string) => {
      calls.push(command);
      if (command === 'legacy_read_source') return new Promise<string>((resolve) => { finishReading = resolve; });
      return Promise.resolve(undefined);
    });

    // A second old file being converted …
    const converting = convertLegacyFile('C:/old/second.emerald').catch(() => undefined);
    await Promise.resolve();
    // … while the window lets go of the first one's converted file.
    const released = releaseConverted('C:/scratch/converted-first.emerald');
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(calls).toEqual(['legacy_read_source']);

    // Not a file of 0.1: the conversion ends before it writes anything.
    finishReading('not json');
    await converting;
    await released;
    expect(calls[calls.length - 1]).toBe('legacy_cleanup');
    expect(calls.indexOf('legacy_cleanup')).toBeGreaterThan(calls.indexOf('legacy_read_source'));
  });
});
