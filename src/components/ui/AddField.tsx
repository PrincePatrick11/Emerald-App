import { useState, type ReactNode } from 'react';
import { Plus } from 'lucide-react';
import { isImeComposing } from '../../lib/helpers';

/**
 * A field that creates something by its name: type, Enter adds it and
 * empties the field. In the sidebar's inset look (`.sidebar-add-field`), like
 * the tag and link fields beside it. A task's subtasks in its dialog, an
 * entry's tasks in the sidebar.
 */
export default function AddField({ onAdd, placeholder, icon = <Plus size={14} />, className = '' }: {
  /** The trimmed name; never called with an empty one. */
  onAdd: (name: string) => void;
  placeholder: string;
  icon?: ReactNode;
  /** Appended — the inset per place. */
  className?: string;
}) {
  const [draft, setDraft] = useState('');
  return (
    <div className={`sidebar-add-field${className ? ` ${className}` : ''}`}>
      {icon}
      <input
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || isImeComposing(e)) return;
          e.preventDefault();
          const name = draft.trim();
          if (!name) return;
          setDraft('');
          onAdd(name);
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="selectable"
      />
    </div>
  );
}
