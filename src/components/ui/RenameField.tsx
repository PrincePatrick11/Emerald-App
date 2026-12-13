/**
 * The field for renaming in place: Enter and leaving save,
 * Escape cancels. The content of a `ListItem` with `editing`; the
 * caller supplies the font so that the field looks like the title
 * it replaces.
 */
export default function RenameField({ value, onChange, onCommit, onCancel, className, placeholder, ariaLabel }: {
  value: string;
  onChange: (value: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  className: string;
  /** Shown while the field is empty — e.g. what the thing is called without a name of its own. */
  placeholder?: string;
  ariaLabel?: string;
}) {
  return (
    <input
      autoFocus
      value={value}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onCommit}
      onKeyDown={(event) => {
        if (event.key === 'Enter') onCommit();
        if (event.key === 'Escape') {
          // Only the renaming ends: a surrounding `Modal` or floating area listens on the document.
          event.preventDefault();
          event.stopPropagation();
          onCancel();
        }
      }}
      className={className}
    />
  );
}
