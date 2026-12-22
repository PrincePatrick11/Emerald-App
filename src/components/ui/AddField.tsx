import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Plus } from '../../lib/emeraldIconSet';
import { isImeComposing } from '../../lib/helpers';
import { registerPendingAdd } from '../../lib/pendingAdds';
import { ListRow, RENAME_INPUT_CLASS } from './ListItem';

/**
 * A field that creates something by its name: type, Enter adds it and
 * empties the field. In the sidebar's inset look (`.sidebar-add-field`), like
 * the tag and link fields beside it. A task's subtasks in its dialog and in
 * the task list, an entry's tasks in the sidebar. A name still in the field
 * when the vault locks or the window closes is added first (`pendingAdds`).
 */
export default function AddField({ onAdd, placeholder, icon, className = '', autoFocus, onDone, asRow, titleSpacer }: {
  /** The trimmed name; never called with an empty one. Resolves once it is written —
   *  locking and closing wait for that — and handles its own failure. */
  onAdd: (name: string) => void | Promise<unknown>;
  placeholder: string;
  /** Default "+" — 14 in the inset look, 16 (the tick's size) as a row. */
  icon?: ReactNode;
  /** Appended — the inset per place. */
  className?: string;
  autoFocus?: boolean;
  /**
   * For a field that is shown only while something is being added: called on
   * Escape and when the field loses focus (a name left in it is added first;
   * after a click elsewhere, once the click is over). It must remove the field.
   */
  onDone?: () => void;
  /**
   * Looks like a task row beside it (`ListRow`) instead of the sidebar's
   * inset: the "+" in the tick's column, the text where the titles start.
   * The subtasks in the task list and in the task dialog.
   */
  asRow?: boolean;
  /** As a row: the chevron's room between the tick column and the text, where the rows beside it have one. */
  titleSpacer?: boolean;
}) {
  const [draft, setDraft] = useState('');
  // For the lock and the close (`pendingAdds`), which ask outside a render.
  const latest = useRef({ draft, onAdd });
  latest.current = { draft, onAdd };
  // The trimmed name, the field emptied at once — in the ref too, so the blur
  // a lock causes, or a lock before the next render, does not add it again.
  const takeDraft = () => {
    const name = latest.current.draft.trim();
    latest.current.draft = '';
    setDraft('');
    return name;
  };
  useEffect(() => registerPendingAdd(() => {
    const name = takeDraft();
    return name ? latest.current.onAdd(name) : undefined;
  }), []);
  // Escape leaves without adding; the blur that follows must not add what was typed.
  const discarded = useRef(false);
  // Whether a mouse button is held: the blur it causes must not close the field
  // before the click is over, or the rows below move up and the click misses its target.
  const pointerDown = useRef(false);
  useEffect(() => {
    if (!onDone) return;
    const down = () => { pointerDown.current = true; };
    const up = () => { pointerDown.current = false; };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, [onDone !== undefined]);
  const input = (
    <input
      autoFocus={autoFocus}
      value={draft}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && onDone) {
          e.preventDefault();
          e.stopPropagation();
          discarded.current = true;
          onDone();
          return;
        }
        if (e.key !== 'Enter' || isImeComposing(e)) return;
        e.preventDefault();
        const name = takeDraft();
        if (name) void onAdd(name);
      }}
      onFocus={() => { discarded.current = false; }}
      onBlur={() => {
        if (!onDone || discarded.current) return;
        const name = takeDraft();
        if (name) void onAdd(name);
        if (!pointerDown.current) { onDone(); return; }
        // After the click has been delivered.
        const finish = () => {
          window.removeEventListener('pointerup', finish);
          window.removeEventListener('pointercancel', finish);
          window.setTimeout(onDone, 0);
        };
        window.addEventListener('pointerup', finish);
        window.addEventListener('pointercancel', finish);
      }}
      placeholder={placeholder}
      aria-label={placeholder}
      className={asRow ? `${RENAME_INPUT_CLASS} add-row-input text-sm text-soft` : 'selectable'}
    />
  );
  if (asRow) {
    return (
      <ListRow className={className}>
        <span className="text-muted flex-shrink-0">{icon ?? <Plus size={16} />}</span>
        {titleSpacer && <span className="w-3.5 flex-shrink-0" />}
        <div className="flex-1 min-w-0">{input}</div>
      </ListRow>
    );
  }
  return (
    <div className={`sidebar-add-field${className ? ` ${className}` : ''}`}>
      {icon ?? <Plus size={14} />}
      {input}
    </div>
  );
}
