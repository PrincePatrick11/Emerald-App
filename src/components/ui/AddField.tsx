import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { isImeComposing } from '../../lib/helpers';
import { DashboardRow, RENAME_INPUT_CLASS } from './DashboardItem';

/**
 * A field that creates something by its name: type, Enter adds it and
 * empties the field. In the sidebar's inset look (`.sidebar-add-field`), like
 * the tag and link fields beside it. A task's subtasks in its dialog and in
 * the task list, an entry's tasks in the sidebar.
 */
export default function AddField({ onAdd, placeholder, icon, className = '', autoFocus, onDone, asRow, titleSpacer }: {
  /** The trimmed name; never called with an empty one. */
  onAdd: (name: string) => void;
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
   * Looks like a task row beside it (`DashboardRow`) instead of the sidebar's
   * inset: the "+" in the tick's column, the text where the titles start.
   * The subtasks in the task list and in the task dialog.
   */
  asRow?: boolean;
  /** As a row: the chevron's room between the tick column and the text, where the rows beside it have one. */
  titleSpacer?: boolean;
}) {
  const [draft, setDraft] = useState('');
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
        const name = draft.trim();
        if (!name) return;
        setDraft('');
        onAdd(name);
      }}
      onFocus={() => { discarded.current = false; }}
      onBlur={() => {
        if (!onDone || discarded.current) return;
        const name = draft.trim();
        if (name) { setDraft(''); onAdd(name); }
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
      <DashboardRow className={className}>
        <span className="text-muted flex-shrink-0">{icon ?? <Plus size={16} />}</span>
        {titleSpacer && <span className="w-3.5 flex-shrink-0" />}
        <div className="flex-1 min-w-0">{input}</div>
      </DashboardRow>
    );
  }
  return (
    <div className={`sidebar-add-field${className ? ` ${className}` : ''}`}>
      {icon ?? <Plus size={14} />}
      {input}
    </div>
  );
}
