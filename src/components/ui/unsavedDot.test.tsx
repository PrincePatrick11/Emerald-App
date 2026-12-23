import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// The stores behind these components read it when they load.
vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }));

import { EditActionButtons } from './EditActions';
import EditDialogFooter from './EditDialogFooter';

const DOT = 'unsaved-dot';
const actions = (unsaved: boolean) => renderToStaticMarkup(
  <EditActionButtons onDone={() => {}} onDelete={() => {}} onCancel={() => {}} unsaved={unsaved} />,
);

describe('the dot for unsaved changes', () => {
  it('stands at the left of Done, once, and only with changes', () => {
    const html = actions(true);
    expect(html.split(DOT)).toHaveLength(2);
    expect(html.indexOf(DOT)).toBeLessThan(html.indexOf('edit-bar-done'));
    expect(actions(false)).not.toContain(DOT);
  });

  it('stands in a window beside Save, hidden but in its place without changes', () => {
    const footer = (unsaved?: boolean) => renderToStaticMarkup(<EditDialogFooter onCancel={() => {}} onSave={() => {}} unsaved={unsaved} />);
    expect(footer()).not.toContain(DOT);
    expect(footer(false)).toMatch(/Cancel.*unsaved-dot mx-1 invisible.*Save/);
    expect(footer(true)).toMatch(/Cancel.*unsaved-dot mx-1".*Save/);
  });
});
