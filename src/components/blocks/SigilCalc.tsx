import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import SegmentedControl from '../ui/SegmentedControl';
import {
  extractUniqueLetters, implementedIn, parseSigilCalc, serializeSigilCalc, type SigilCalcData,
} from '../../lib/blocks/sigilCalc';
import { sigilTextKey } from '../../lib/blocks/sigil';
import type { BlockInstance } from '../../lib/blocks/types';

type LetterMode = 'auto' | 'manual';

/**
 * The sigil calculator as a building block: the statement of intent and the
 * letter bank reduced from it — automatically (each letter of the statement
 * once, as it is typed) or by hand — and which letters the drawing already
 * holds. It reads and writes a block-shaped value (`lib/blocks/sigilCalc.ts`)
 * whose logic knows nothing of the block that carries it; its texts are the
 * sigil type's. Whoever carries it decides whether it is locked or concealed.
 *
 * While editing: the statement as a line in the editor's font, under it the
 * letters as small chips (a click marks a letter as drawn) with the switch
 * Auto/Manual at the row's end. While reading (and locked): the statement in
 * quotation marks and the letters spaced out, centred by the carrier.
 */
export default function SigilCalc({ value, isEditing, locked, onChange }: {
  value: BlockInstance;
  isEditing: boolean;
  /** Read-only even while editing (a loaded sigil). */
  locked: boolean;
  onChange: (next: BlockInstance) => void;
}) {
  const calc = parseSigilCalc(value);
  if (isEditing && !locked) return <CalcEditor calc={calc} onChange={(next) => onChange(serializeSigilCalc(value, next))} />;
  return <CalcReader calc={calc} />;
}

function CalcReader({ calc }: { calc: SigilCalcData }) {
  const { t } = useTranslation();
  const done = new Set(calc.implemented);
  const statement = calc.intention.trim();
  if (!statement && !calc.letters.length) return null;
  return (
    <div className="block-sigil-calc-read">
      {statement && <p className="block-sigil-statement">{t(sigilTextKey('quoted'), { text: statement })}</p>}
      {calc.letters.length > 0 && (
        <p className="block-sigil-spaced" aria-label={t(sigilTextKey('letterBank'))}>
          {calc.letters.map((l) => (
            <span key={l} className={done.has(l) ? 'block-sigil-spaced--done' : undefined}>{l}</span>
          ))}
        </p>
      )}
    </div>
  );
}

/** A textarea that grows with its text, one line to start with. */
function useAutoHeight(text: string) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [text]);
  return ref;
}

function CalcEditor({ calc, onChange }: { calc: SigilCalcData; onChange: (next: SigilCalcData) => void }) {
  const { t } = useTranslation();
  // Not stored: a bank that is what the statement reduces to was made automatically.
  const [mode, setMode] = useState<LetterMode>(() => (
    calc.letters.join('') === extractUniqueLetters(calc.intention).join('') ? 'auto' : 'manual'
  ));
  const [manual, setManual] = useState(() => calc.letters.join(''));
  const intentionRef = useAutoHeight(calc.intention);
  // Every letter ticked during this edit, so one that drops out of the bank
  // while typing (a typo deleted and retyped) comes back ticked.
  const tickedThisEdit = useRef(new Set(calc.implemented));
  // The hand-made bank as it was when Auto took over, for a way back to Manual.
  const handMade = useRef<string | null>(null);

  // A new bank: whatever was drawn during this edit and is in it again stays drawn.
  const withLetters = (next: SigilCalcData, letters: string[]): SigilCalcData => (
    { ...next, letters, implemented: implementedIn(letters, [...tickedThisEdit.current]) }
  );
  const setIntention = (intention: string) => {
    const next = { ...calc, intention };
    onChange(mode === 'auto' ? withLetters(next, extractUniqueLetters(intention)) : next);
  };
  const switchMode = (next: LetterMode) => {
    if (next === mode) return;
    setMode(next);
    if (next === 'auto') {
      handMade.current = calc.letters.join('');
      onChange(withLetters(calc, extractUniqueLetters(calc.intention)));
    } else if (handMade.current !== null) {
      setManual(handMade.current);
      onChange(withLetters(calc, extractUniqueLetters(handMade.current)));
    } else {
      setManual(calc.letters.join(''));
    }
  };
  const setManualLetters = (text: string) => {
    setManual(text.toUpperCase());
    onChange(withLetters(calc, extractUniqueLetters(text)));
  };
  const toggle = (letter: string) => {
    const on = !calc.implemented.includes(letter);
    if (on) tickedThisEdit.current.add(letter);
    else tickedThisEdit.current.delete(letter);
    onChange({
      ...calc,
      implemented: on ? [...calc.implemented, letter] : calc.implemented.filter((l) => l !== letter),
    });
  };
  const done = new Set(calc.implemented);

  return (
    <div className="block-sigil-calc">
      <label className="block-sigil-field">
        <span className="block-field-label">{t(sigilTextKey('intention'))}</span>
        <textarea
          ref={intentionRef}
          rows={1}
          value={calc.intention}
          onChange={(e) => setIntention(e.target.value)}
          placeholder={t(sigilTextKey('intentionPlaceholder'))}
          className="block-sigil-intention-input selectable"
        />
      </label>
      <div className="block-sigil-letters">
        <div className="block-sigil-chips" role="group" aria-label={t(sigilTextKey('letterBank'))}>
          {/* Toggles in the content, not actions: a letter is open or drawn. */}
          {calc.letters.map((letter) => (
            <button
              key={letter}
              type="button"
              onClick={() => toggle(letter)}
              aria-pressed={done.has(letter)}
              className={`block-sigil-chip${done.has(letter) ? ' block-sigil-chip--on' : ''}`}
            >
              {letter}
            </button>
          ))}
          {mode === 'manual' ? (
            <input
              value={manual}
              onChange={(e) => setManualLetters(e.target.value)}
              placeholder={t(sigilTextKey('manualLettersPlaceholder'))}
              aria-label={t(sigilTextKey('letterBank'))}
              className="block-sigil-manual selectable"
            />
          ) : calc.letters.length === 0 && (
            <span className="block-field-hint">{t(sigilTextKey('noLetters'))}</span>
          )}
        </div>
        <SegmentedControl<LetterMode>
          options={[
            { value: 'auto', label: t(sigilTextKey('reduceAuto')) },
            { value: 'manual', label: t(sigilTextKey('reduceManual')) },
          ]}
          value={mode}
          onChange={switchMode}
          ariaLabel={t(sigilTextKey('letterBank'))}
          className="block-sigil-segments"
        />
      </div>
    </div>
  );
}
