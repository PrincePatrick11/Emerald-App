import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// The stores behind these components read it when they load.
vi.hoisted(() => vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {}, removeItem: () => {} }));

import { EditActionButtons } from './EditActions';
import PageHead from './PageHead';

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

  it('stands in a head only where the page asks for it', () => {
    expect(renderToStaticMarkup(<PageHead isEditing title="t" />)).not.toContain(DOT);
    expect(renderToStaticMarkup(<PageHead isEditing title="t" unsaved />)).toContain(DOT);
  });
});
