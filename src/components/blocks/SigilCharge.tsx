import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Flame, Link2 } from 'lucide-react';
import Button from '../ui/Button';
import InlineConfirm from '../ui/InlineConfirm';
import SegmentedControl from '../ui/SegmentedControl';
import { linkFromSlot } from '../../lib/blocks/toolkit';
import { sigilTextKey } from '../../lib/blocks/sigil';
import {
  parseSigilCharge, serializeSigilCharge, type SigilChargeData, type SigilLockScope,
} from '../../lib/blocks/sigilCharge';
import type { BlockInstance } from '../../lib/blocks/types';
import { formatIsoDateLong } from '../../lib/formatDate';
import { LinkEditor, LinkTarget } from './BlockLink';

/** Which of the parts loading hides the block shows — the load confirmation names only those. */
export interface SigilChargeHides { calc: boolean; drawing: boolean }

/**
 * The sigil's charge: target date, charging technique (a link chip) and what
 * "loaded" locks. Editing an unloaded charge sets them in two quiet rows.
 * Otherwise it shows "Load" — only in read mode, with a short confirmation and
 * an optional delay — or, loaded, "Unload", and a quiet line with the date and
 * the lock. Loaded, the sigil's calculator and drawing are locked and
 * concealed until the date (without a date until unloaded), and with the lock
 * "whole entry" the entry too (`sigilEffect`); the cover itself is
 * `SigilConcealed`.
 */
export default function SigilCharge({ value, isEditing, onChange, onPersist, hides }: {
  /** The charge's block-shaped value (`sigilPartBlock(block, 'charge')`). */
  value: BlockInstance;
  isEditing: boolean;
  onChange: (next: BlockInstance) => void;
  /** Read mode: write at once; absent if the entry allows no change. */
  onPersist?: (next: BlockInstance) => void;
  hides: SigilChargeHides;
}) {
  const { broken: _broken, ...charge } = parseSigilCharge(value);
  const write = (next: SigilChargeData) => serializeSigilCharge(value, next);
  if (isEditing && !charge.loaded) return <ChargeEditor charge={charge} onChange={(next) => onChange(write(next))} />;
  // Loaded while editing (lock "only this sigil", or its date reached): unloading is an edit like any other.
  const commit = isEditing ? onChange : onPersist;
  return <ChargeReader charge={charge} hides={hides} onCommit={commit && ((next) => commit(write(next)))} />;
}

/** "Target date 5 Dec 2026 · Sigil locked" — or without a date. */
function chargeLine(t: TFunction, charge: Pick<SigilChargeData, 'revealDate' | 'lock'>): string {
  const date = charge.revealDate
    ? t(sigilTextKey('targetDateValue'), { date: formatIsoDateLong(charge.revealDate) })
    : t(sigilTextKey('noTargetDate'));
  return `${date} · ${t(sigilTextKey(charge.lock === 'sigil' ? 'lockedSigil' : 'lockedEntry'))}`;
}

function ChargeReader({ charge, hides, onCommit }: {
  charge: SigilChargeData;
  hides: SigilChargeHides;
  /** Absent if the entry allows no change. */
  onCommit?: (next: SigilChargeData) => void;
}) {
  const { t } = useTranslation();
  const technique = linkFromSlot(charge.technique ?? undefined);
  return (
    <div className="block-sigil-charge-read">
      {onCommit && (charge.loaded
        ? <UnloadAction onUnload={() => onCommit({ ...charge, loaded: false })} />
        : <LoadAction revealDate={charge.revealDate} hides={hides} onLoad={() => onCommit({ ...charge, loaded: true })} />)}
      <p className="block-sigil-quiet">
        {charge.loaded && `${t(sigilTextKey('loaded'))} · `}
        {chargeLine(t, charge)}
      </p>
      {technique && (
        <p className="block-sigil-quiet block-sigil-technique">
          <span>{t(sigilTextKey('technique'))}</span>
          <LinkTarget target={technique} />
        </p>
      )}
    </div>
  );
}

/** "Unload" with a short confirmation — also the cover's (`SigilConcealed`). */
export function UnloadAction({ onUnload }: { onUnload: () => void }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  if (confirming) {
    // Unloading changes the sigil, it deletes nothing: the jade confirmation.
    return (
      <InlineConfirm
        tone="jade"
        small
        wrap
        message={t(sigilTextKey('unloadConfirm'))}
        confirmLabel={t(sigilTextKey('unload'))}
        onConfirm={() => { setConfirming(false); onUnload(); }}
        onCancel={() => setConfirming(false)}
      />
    );
  }
  return <Button variant="secondary" onClick={() => setConfirming(true)}>{t(sigilTextKey('unload'))}</Button>;
}

/** The load confirmation's texts by what it hides, with and without the target date. */
const LOAD_CONFIRM = {
  both: { date: 'loadConfirm', noDate: 'loadConfirmNoDate' },
  calc: { date: 'loadConfirmCalc', noDate: 'loadConfirmCalcNoDate' },
  drawing: { date: 'loadConfirmDrawing', noDate: 'loadConfirmDrawingNoDate' },
} as const;

/** The confirmation's question: it names only the shown parts loading hides, with or without the date. */
function loadConfirmText(t: TFunction, hides: SigilChargeHides, date: string | null): string {
  if (!hides.calc && !hides.drawing) return t(sigilTextKey('loadConfirmPlain'));
  const keys = LOAD_CONFIRM[hides.calc && hides.drawing ? 'both' : hides.calc ? 'calc' : 'drawing'];
  return date ? t(sigilTextKey(keys.date), { date }) : t(sigilTextKey(keys.noDate));
}

/** "Load", confirmed in place, where an optional delay in seconds can be set first. */
function LoadAction({ revealDate, hides, onLoad }: { revealDate: string | null; hides: SigilChargeHides; onLoad: () => void }) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [delayInput, setDelayInput] = useState('0');
  const [countdown, setCountdown] = useState<number | null>(null);

  // Through a ref: the handler is new on every render, and the timer should not restart because of that.
  const latest = useRef(onLoad);
  latest.current = onLoad;
  useEffect(() => {
    if (countdown == null) return;
    if (countdown <= 0) {
      setCountdown(null);
      latest.current();
      return;
    }
    const timer = window.setTimeout(() => setCountdown((n) => (n == null ? null : n - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const confirm = () => {
    setConfirming(false);
    const seconds = Math.max(0, Number.parseInt(delayInput || '0', 10) || 0);
    if (seconds > 0) setCountdown(seconds);
    else onLoad();
  };

  if (confirming) {
    const date = revealDate ? formatIsoDateLong(revealDate) : null;
    return (
      <InlineConfirm
        tone="jade"
        small
        wrap
        message={(
          <span className="block-sigil-confirm">
            <span>{loadConfirmText(t, hides, date)}</span>
            <label className="block-sigil-delay">
              <span>{t(sigilTextKey('delay'))}</span>
              <input type="number" min="0" className="op-prop-select block-sigil-delay-input" value={delayInput} onChange={(e) => setDelayInput(e.target.value)} />
              <span>{t(sigilTextKey('timerSeconds'))}</span>
            </label>
          </span>
        )}
        confirmLabel={t(sigilTextKey('load'))}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      />
    );
  }
  return (
    <Button variant="primary" className="block-sigil-load" disabled={countdown != null} onClick={() => setConfirming(true)}>
      <Flame size={14} />
      {countdown != null ? `${countdown} s` : t(sigilTextKey('load'))}
    </Button>
  );
}

/** Target date and lock in one quiet row, the charging technique below. */
function ChargeEditor({ charge, onChange }: {
  charge: SigilChargeData;
  onChange: (next: SigilChargeData) => void;
}) {
  const { t } = useTranslation();
  return (
    <div className="block-sigil-charge">
      <div className="block-sigil-row">
        <Flame size={12} className="block-sigil-row-icon" aria-hidden="true" />
        <label className="block-sigil-row-field">
          <span>{t(sigilTextKey('targetDate'))}</span>
          <input
            type="date"
            className="op-prop-select block-sigil-date"
            value={charge.revealDate ?? ''}
            onChange={(e) => onChange({ ...charge, revealDate: e.target.value || null })}
          />
        </label>
        <span className="block-sigil-row-end">
          <span>{t(sigilTextKey('lockScope'))}</span>
          <SegmentedControl<SigilLockScope>
            options={[
              { value: 'sigil', label: t(sigilTextKey('lockSigil')) },
              { value: 'entry', label: t(sigilTextKey('lockEntry')) },
            ]}
            value={charge.lock}
            onChange={(lock) => onChange({ ...charge, lock })}
            ariaLabel={t(sigilTextKey('lockScope'))}
            className="block-sigil-segments"
          />
        </span>
      </div>
      <div className="block-sigil-row">
        <Link2 size={12} className="block-sigil-row-icon" aria-hidden="true" />
        <span className="block-sigil-row-field block-sigil-row-field--grow">
          <span>{t(sigilTextKey('technique'))}</span>
          <LinkEditor slot={charge.technique ?? undefined} onChange={(technique) => onChange({ ...charge, technique })} />
        </span>
      </div>
    </div>
  );
}
