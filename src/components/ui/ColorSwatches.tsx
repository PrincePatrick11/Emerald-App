import { useState, type KeyboardEvent } from 'react';
import { gridStep } from '../../lib/menuKeys';

export interface SwatchOption<T extends string> {
  value: T;
  /** What the swatch is filled with — a theme token such as `var(--vault-color-rose)`, or a colour value. */
  fill: string;
  label: string;
}

interface Props<T extends string> {
  options: readonly SwatchOption<T>[];
  /** The chosen colour; `null` = none. */
  current: T | null;
  onPick: (value: T | null) => void;
  /**
   * Tooltip and name of the first swatch, "no colour" (struck through).
   * Without it there is no such swatch — a choice that always has a colour.
   */
  noneLabel?: string;
  /**
   * For swatches inside a menu: they are menu radio items and one tab stop,
   * moved along by the arrow keys (roving tabindex); the menu's ↑/↓ reach
   * them there. Without it every swatch is a tab stop of its own.
   */
  roving?: boolean;
  /**
   * Lay the swatches out in rows of this many ("no colour" counts) instead of
   * one line — so a menu keeps its usual width. With `roving`, ↑/↓ move
   * between the rows and leave the row block at its top and bottom edge.
   */
  columns?: number;
}

/**
 * Round colour swatches in a row, or in rows of `columns`, with "no colour"
 * in front (where it has a `noneLabel`) and a ring around the chosen one: the
 * editor's text colours, a tab's colour, a vault's colour.
 */
export default function ColorSwatches<T extends string>({
  options, current, onPick, noneLabel, roving = false, columns,
}: Props<T>) {
  const swatches: { value: T | null; fill?: string; label: string }[] = noneLabel === undefined
    ? [...options]
    : [{ value: null, label: noneLabel }, ...options];
  const [focused, setFocused] = useState(() => Math.max(0, swatches.findIndex((swatch) => swatch.value === current)));

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (!roving) return;
    const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('.color-swatch')];
    const next = gridStep(buttons.indexOf(document.activeElement as HTMLButtonElement), event.key, buttons.length, columns ?? buttons.length);
    // `null`: not an arrow, or ↑/↓ at the edge — the menu moves on to its entries.
    if (next === null) return;
    event.preventDefault();
    event.stopPropagation();
    buttons[next]?.focus();
  };

  return (
    <div
      className={`color-swatches${columns ? ' color-swatches--grid' : ''}`}
      style={columns ? { gridTemplateColumns: `repeat(${columns}, max-content)` } : undefined}
      onKeyDown={onKeyDown}
    >
      {swatches.map(({ value, fill, label }, index) => (
        <button
          key={value ?? ''}
          type="button"
          role={roving ? 'menuitemradio' : undefined}
          aria-checked={roving ? current === value : undefined}
          aria-label={label}
          title={label}
          tabIndex={roving ? (index === focused ? 0 : -1) : undefined}
          onFocus={() => setFocused(index)}
          className={`color-swatch${value === null ? ' color-swatch--none' : ''}${current === value ? ' color-swatch--active' : ''}`}
          style={fill ? { background: fill } : undefined}
          onClick={() => onPick(value)}
        />
      ))}
    </div>
  );
}
