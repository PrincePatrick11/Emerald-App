import { describe, expect, it } from 'vitest';
import { serialized, serializedAll } from './serialize';

const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('serializedAll', () => {
  it('waits for earlier tasks on each key and holds them until done', async () => {
    const log: string[] = [];
    const a = serialized('t:a', async () => { await tick(); log.push('a'); });
    const all = serializedAll(['t:a', 't:b', 't:a'], async () => { log.push('all'); await tick(); log.push('all-done'); });
    const b = serialized('t:b', async () => { log.push('b'); });
    await Promise.all([a, all, b]);
    expect(log).toEqual(['a', 'all', 'all-done', 'b']);
  });

  it('runs at once with no keys', async () => {
    expect(await serializedAll([], async () => 7)).toBe(7);
  });
});
