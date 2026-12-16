import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Zap } from 'lucide-react';
import Button from '../ui/Button';
import Dropdown from '../ui/Dropdown';
import InlineConfirm from '../ui/InlineConfirm';
import { linkFromSlot } from '../../lib/blocks/toolkit';
import { sigilTextKey } from '../../lib/blocks/sigil';
import {
  chargeConceals, parseSigilCharge, serializeSigilCharge, type SigilChargeData, type SigilLockScope,
} from '../../lib/blocks/sigilCharge';
import type { BlockInstance } from '../../lib/blocks/types';
import { formatIsoDateLong } from '../../lib/formatDate';
import { localIsoDay } from '../../lib/helpers';
import { OP_PROP_SELECT_CLASSES } from '../../lib/styleClasses';
import { LinkEditor, LinkTarget } from './BlockLink';
import BlockFieldRow from './BlockFieldRow';
import DateField from '../ui/DateField';

/** Which of the parts loading hides the block shows — the load confirmation names only those. */
export interface SigilChargeHides { calc: boolean; drawing: boolean }

/**
 * The sigil's charge: target date, charging technique (a link chip) and what
 * "loaded" locks. Charging and discharging work in read mode, with
 * confirmation; loaded, the sigil's calculator and drawing are locked and
 * concealed until the date (without a date until unloaded), and with the lock
 * "whole entry" the entry too (`sigilEffect`). While editing, a loaded charge
 * keeps date and lock fixed and can be unloaded.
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
  if (isEditing) return <ChargeEditor charge={charge} onChange={(next) => onChange(write(next))} />;
  return <ChargeReader charge={charge} hides={hides} onPersist={onPersist && ((next) => onPersist(write(next)))} />;
}

function Technique({ html, onChange }: { html: string | null; onChange?: (html: string | null) => void }) {
  const { t } = useTranslation();
  const target = linkFromSlot(html ?? undefined);
  return (
    <BlockFieldRow label={t(sigilTextKey('technique'))}>
      {onChange
        ? <LinkEditor slot={html ?? undefined} onChange={onChange} />
        : target ? <LinkTarget target={target} /> : <span className="block-field-hint">—</span>}
    </BlockFieldRow>
  );
}

/** The status line: charged or not, and how long the sigil stays concealed. */
function chargeStatus(t: TFunction, charge: SigilChargeData, dateText: string | null): string {
  if (!charge.loaded) return t(sigilTextKey('notLoaded'));
  const detail = !dateText
    ? t(sigilTextKey('hiddenUntilUnloaded'))
    : chargeConceals(charge, localIsoDay())
      ? t(sigilTextKey('targetDateValue'), { date: dateText })
      : t(sigilTextKey('revealedSince'), { date: dateText });
  return `${t(sigilTextKey('loaded'))} · ${detail}`;
}

function ChargeReader({ charge, hides, onPersist }: {
  charge: SigilChargeData;
  hides: SigilChargeHides;
  onPersist?: (next: SigilChargeData) => void;
}) {
  const { t } = useTranslation();
  const dateText = charge.revealDate ? formatIsoDateLong(charge.revealDate) : null;

  return (
    <div className="block-fields">
      <BlockFieldRow label={t(sigilTextKey('targetDate'))}>
        {dateText ?? <span className="block-field-hint">{t(sigilTextKey('noTargetDate'))}</span>}
      </BlockFieldRow>
      <Technique html={charge.technique} />
      <p className={`block-sigil-status type-caption ${charge.loaded ? 'block-sigil-status--loaded' : ''}`}>
        <Zap size={12} className="flex-shrink-0" />
        <span>{chargeStatus(t, charge, dateText)}</span>
      </p>
      {onPersist && <ChargeActions charge={charge} dateText={dateText} hides={hides} onPersist={onPersist} />}
    </div>
  );
}

/** The load confirmation's texts by what it hides, with and without the target date. */
const LOAD_CONFIRM = {
  both: { date: 'loadConfirm', noDate: 'loadConfirmNoDate' },
  calc: { date: 'loadConfirmCalc', noDate: 'loadConfirmCalcNoDate' },
  drawing: { date: 'loadConfirmDrawing', noDate: 'loadConfirmDrawingNoDate' },
} as const;

/** The confirmation's question: it names only the shown parts loading hides, with or without the date. */
function loadConfirmText(t: TFunction, hides: SigilChargeHides, dateText: string | null): string {
  if (!hides.calc && !hides.drawing) return t(sigilTextKey('loadConfirmPlain'));
  const keys = LOAD_CONFIRM[hides.calc && hides.drawing ? 'both' : hides.calc ? 'calc' : 'drawing'];
  return dateText ? t(sigilTextKey(keys.date), { date: dateText }) : t(sigilTextKey(keys.noDate));
}

/** Charging (optionally after a timer) and discharging, each with confirmation. */
function ChargeActions({ charge, dateText, hides, onPersist }: {
  charge: SigilChargeData;
  /** The target date as shown, or `null`. */
  dateText: string | null;
  hides: SigilChargeHides;
  onPersist: (next: SigilChargeData) => void;
}) {
  const { t } = useTranslation();
  const [confirming, setConfirming] = useState(false);
  const [delayInput, setDelayInput] = useState('0');
  const [countdown, setCountdown] = useState<number | null>(null);

  // Via refs: block and handler are new on every render, and the timer should not restart because of that.
  const latest = useRef({ charge, onPersist });
  latest.current = { charge, onPersist };
  const setLoaded = (loaded: boolean) => latest.current.onPersist({ ...latest.current.charge, loaded });

  useEffect(() => {
    if (countdown == null) return;
    if (countdown <= 0) {
      setCountdown(null);
      setLoaded(true);
      return;
    }
    const timer = window.setTimeout(() => setCountdown((n) => (n == null ? null : n - 1)), 1000);
    return () => window.clearTimeout(timer);
  }, [countdown]);

  const confirm = () => {
    setConfirming(false);
    if (charge.loaded) {
      setLoaded(false);
      return;
    }
    const seconds = Math.max(0, Number.parseInt(delayInput || '0', 10) || 0);
    if (seconds > 0) setCountdown(seconds);
    else setLoaded(true);
  };

  if (confirming) {
    // Loading and unloading change the sigil, they delete nothing: the jade confirmation.
    return (
      <InlineConfirm
        tone="jade"
        small
        wrap
        message={charge.loaded ? t(sigilTextKey('unloadConfirm')) : loadConfirmText(t, hides, dateText)}
        confirmLabel={t(sigilTextKey(charge.loaded ? 'unload' : 'load'))}
        onConfirm={confirm}
        onCancel={() => setConfirming(false)}
      />
    );
  }
  if (charge.loaded) {
    // In a row of its own: alone in the column of `.block-fields` the button would stretch across the full width.
    return (
      <div className="flex items-center gap-2">
        <Button tone="neutral" small onClick={() => setConfirming(true)}>{t(sigilTextKey('unload'))}</Button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2">
      <label className="block-sigil-timer">
        <span>{t(sigilTextKey('timerLabel'))}</span>
        <input
          type="number"
          min="0"
          value={delayInput}
          onChange={(e) => setDelayInput(e.target.value)}
          placeholder={t(sigilTextKey('timerSeconds'))}
          aria-label={t(sigilTextKey('timerSeconds'))}
        />
      </label>
      <Button tone="jade" small disabled={countdown != null} onClick={() => setConfirming(true)}>
        {countdown != null ? `${countdown}s` : t(sigilTextKey('load'))}
      </Button>
    </div>
  );
}

/**
 * Date, technique and lock while editing. Unloading here needs no
 * confirmation: it is an ordinary edit, undone by Cancel.
 */
function ChargeEditor({ charge, onChange }: {
  charge: SigilChargeData;
  onChange: (next: SigilChargeData) => void;
}) {
  const { t } = useTranslation();
  // Charged: date and lock are fixed; a date in the past would end the concealing.
  const fixed = charge.loaded;
  return (
    <div className="block-fields block-fields--edit">
      <BlockFieldRow label={t(sigilTextKey('targetDate'))}>
        <DateField
          className={OP_PROP_SELECT_CLASSES}
          value={charge.revealDate}
          disabled={fixed}
          onChange={(iso) => onChange({ ...charge, revealDate: iso || null })}
          ariaLabel={t(sigilTextKey('targetDate'))}
        />
      </BlockFieldRow>
      <Technique html={charge.technique} onChange={(technique) => onChange({ ...charge, technique })} />
      <BlockFieldRow label={t(sigilTextKey('lockScope'))}>
        {fixed ? (
          <span>{t(sigilTextKey(charge.lock === 'sigil' ? 'lockSigil' : 'lockEntry'))}</span>
        ) : (
          <Dropdown<SigilLockScope>
            portal
            value={charge.lock}
            onChange={(lock) => onChange({ ...charge, lock })}
            options={[
              { value: 'entry', label: t(sigilTextKey('lockEntry')) },
              { value: 'sigil', label: t(sigilTextKey('lockSigil')) },
            ]}
          />
        )}
      </BlockFieldRow>
      {fixed && (
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">{t(sigilTextKey('loaded'))}</span>
          <Button tone="neutral" small onClick={() => onChange({ ...charge, loaded: false })}>{t(sigilTextKey('unload'))}</Button>
        </div>
      )}
    </div>
  );
}
