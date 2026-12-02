import { describe, expect, it } from 'vitest';
import type { Task } from '../types';
import { searchCorpus, type SearchCorpus } from './globalSearch';

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id, title: id, category_id: null, parent_task_id: null, priority: 'medium', completed: false,
    description: '', due_date: null, tags: [], created_at: '', updated_at: '', deleted_at: null, ...fields,
  };
}

function corpus(tasks: Task[]): SearchCorpus {
  return {
    entries: [], tasks, images: [], categories: [], languages: [], lexiconEntries: [],
    tags: [{ id: 'tg', name: 'Garden', color: '#00e699' }],
  };
}

describe('the search over tasks', () => {
  it('finds a task by its description, with a snippet of the plain text', () => {
    const [hit] = searchCorpus(corpus([task('Buy', { description: '<p>Ask about <b>moonstone</b> prices</p>' })]), 'moonstone');
    expect(hit).toMatchObject({ kind: 'task', id: 'Buy', matchedIn: 'content' });
    expect(hit.snippet?.match).toBe('moonstone');
    expect(hit.snippet?.before).not.toContain('<');
  });

  it('finds a task by the name of its tag', () => {
    const hits = searchCorpus(corpus([task('Water', { tags: ['tg'] })]), 'garden');
    expect(hits.find((h) => h.kind === 'task')).toMatchObject({ id: 'Water', matchedIn: 'tag' });
  });

  it('does not find a task in the trash, nor markup of the description', () => {
    expect(searchCorpus(corpus([task('Gone', { description: '<p>moonstone</p>', deleted_at: 'x' })]), 'moonstone')).toEqual([]);
    expect(searchCorpus(corpus([task('Plain', { description: '<p>text</p>' })]), 'p>')).toEqual([]);
  });
});
