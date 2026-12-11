import { describe, expect, it } from 'vitest';
import { blockLinkStatements, descriptionLinksOf, taskLinkStatements } from './linkDirectory';
import { internalLinkChipHtml } from './internalLinkHtml';
import type { BlockInstance } from './blocks/types';

const E1 = '11111111-1111-4111-8111-111111111111';
const E2 = '22222222-2222-4222-8222-222222222222';
const T1 = '33333333-3333-4333-8333-333333333333';
const chip = (id: string, targetKind: 'entry' | 'task' = 'entry') => internalLinkChipHtml({ id, targetKind, label: 'X' });
const text = (html: string, attrs: Record<string, string> = {}): BlockInstance => ({ id: 'b1', type: 'core.text', html, attrs });

describe('the link directory', () => {
  it('takes a description\'s chips with their kind, each once, without invalid ones and the task itself', () => {
    const html = `<p>${chip(E1)} ${chip(E1)} ${chip(T1, 'task')} ${chip(E2, 'task')} ${chip('not-an-id')}</p>`;
    expect(descriptionLinksOf(T1, html)).toEqual([{ id: E1, targetKind: 'entry' }, { id: E2, targetKind: 'task' }]);
    expect(descriptionLinksOf(T1, null)).toEqual([]);
  });

  it('rewrites a task\'s rows: its hand-set links and its description', () => {
    const statements = taskLinkStatements(T1, `<p>${chip(E1)}</p>`);
    expect(statements[0][0]).toMatch(/DELETE FROM links WHERE source_kind = 'task'/);
    expect(statements[1][0]).toMatch(/FROM task_links/);
    expect(statements[2][1]).toEqual(['entry', E1, T1]);
  });

  it('writes an entry block\'s links with their kind, not a link to the entry itself', () => {
    const block = text(`<p>${chip(E2, 'task')} ${chip(E1)}</p>`);
    const statements = blockLinkStatements({ kind: 'entry', id: E1 }, block);
    expect(statements).toHaveLength(2);
    expect(statements[1][1]).toEqual(['task', E2, E1, 'b1']);
  });

  it('writes nothing for a template\'s block', () => {
    expect(blockLinkStatements({ kind: 'template', id: 'tpl' }, text(`<p>${chip(E1)}</p>`))).toEqual([]);
  });

  it('clears a hidden block\'s links without writing them', () => {
    const statements = blockLinkStatements({ kind: 'entry', id: E2 }, text(`<p>${chip(E1)}</p>`, { 'data-block-hidden': '1' }));
    expect(statements).toHaveLength(1);
    expect(statements[0][0]).toMatch(/^DELETE FROM links/);
  });
});
