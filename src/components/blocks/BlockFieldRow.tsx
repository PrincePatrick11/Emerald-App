import type { ReactNode } from 'react';

/**
 * One named value inside a block (`.block-field`), shared by every block that
 * shows values — the fields block, astrology, the moon phase, a sigil's
 * calculator and charge, an own moment — so all of them read alike and none
 * draws its own. Its look comes from the list around it (`BlockFields`):
 * reading, the name small in capitals over the value in the text's type, the
 * values of one block in columns; editing, the name beside its input.
 *
 * `wide`: the value needs the whole width (a text, a checklist, a picture) —
 * a line of its own, the name above it in both looks. `apart`: a line of its
 * own, set off from the values above by a hairline (astrology's weekday
 * planet). `symbol`: a glyph that stands quietly before the value (☉, 🌓).
 */
export default function BlockFieldRow({ label, wide = false, apart = false, symbol, children }: {
  label: ReactNode;
  wide?: boolean;
  apart?: boolean;
  symbol?: string;
  children: ReactNode;
}) {
  const className = ['block-field', wide && 'block-field--wide', apart && 'block-field--apart'].filter(Boolean).join(' ');
  return (
    <div className={className}>
      <div className="block-field-label type-caption">{label}</div>
      <div className="block-field-value type-body">
        {symbol ? <span className="block-field-symbol" aria-hidden="true">{symbol}</span> : null}
        {children}
      </div>
    </div>
  );
}

/**
 * The list a block's named values stand in: `edit` for rows that hold an
 * input (name beside it), else the reading form — the name over the value,
 * several values in columns as the block's width allows (index.css). The
 * outer element is the size container the columns break by; both forms keep
 * the same elements, so a value's content stays mounted across the modes (a
 * text field's editor).
 */
export function BlockFields({ edit = false, children }: { edit?: boolean; children: ReactNode }) {
  return (
    <div className="block-fields-wrap">
      <div className={edit ? 'block-fields block-fields--edit' : 'block-fields'}>{children}</div>
    </div>
  );
}
