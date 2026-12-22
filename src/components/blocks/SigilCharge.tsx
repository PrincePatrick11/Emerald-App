import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { Sparkles } from '../../lib/emeraldIconSet';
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
import BlockFieldRow, { BlockFields } from './BlockFieldRow';
import DateField from '../ui/DateField';

/** Which of the parts loading hides the block shows — the load confirmation names only those. */
export interface SigilChargeHides { calc: boolean; drawing: boolean }

/**
 * The sigil's charge: target date, charging technique (a link chip) and what
 * "loaded" locks. Charging and discharging work in read mode, with
 * confirmation (`SigilChargeValues`, `SigilChargeActions`, which the sigil
 * shows among its values); loaded, the sigil's calculator and drawing are
 * locked and concealed until the date (without a date until unloaded), and
 * with the lock "whole entry" the entry too (`sigilEffect`). This is the
 * charge while editing: a loaded charge keeps date and lock fixed and can be
 * unloaded.
 */
export default function SigilCharge({ value, onChange }: {
  /** The charge's block-shaped value (`sigilPartBlock(block, 'charge')`). */
  value: BlockInstance;
  onChange: (next: BlockInstance) => void;
}) {
  const { broken: _broken, ...charge } = parseSigilCharge(value);
  return <ChargeEditor charge={charge} onChange={(next) => onChange(serializeSigilCharge(value, next))} />;
}

function Technique({ html, onChange }: { html: string | null; onChange?: (html: string | null) => void }) {
  const { t } = useTranslation();
  const target = linkFromSlot(html ?? undefined);
  return (
    <BlockFieldRow label={t(sigilTextKey('technique'))}>
      {onChange
        ? <LinkEditor slot={html ?? undefined} onChange={onChange} />
        : target ? <LinkTarget target={target} /> : <span className="block-field-empty">{t(sigilTextKey('noTechniqueShort'))}</span>}
    </BlockFieldRow>
  );
}

/** "Loaded: yes", and how long it stays concealed where the target date beside it does not say so already. */
function loadedText(t: TFunction, charge: SigilChargeData, dateText: string | null): string {
  const yes = t('blocks.fields.yes');
  if (!dateText) return `${yes} · ${t(sigilTextKey('hiddenUntilUnloaded'))}`;
  if (chargeConceals(charge, localIsoDay())) return yes;
  return `${yes} · ${t(sigilTextKey('revealedSince'), { date: dateText })}`;
}

/**
 * Reading: the charge's values for the sigil's list of values — target
 * date, charging technique, and whether it is loaded.
 */
export function SigilChargeValues({ value }: { value: BlockInstance }) {
  const { t } = useTranslation();
  const { broken: _broken, ...charge } = parseSigilCharge(value);
  const dateText = charge.revealDate ? formatIsoDateLong(charge.revealDate) : null;
  return (
    <>
      <BlockFieldRow label={t(sigilTextKey('targetDate'))}>
        {dateText ?? <span className="block-field-empty">{t(sigilTextKey('noTargetDate'))}</span>}
      </BlockFieldRow>
      <Technique html={charge.technique} />
      <BlockFieldRow label={t(sigilTextKey('loaded'))}>
        {charge.loaded
          ? <span className="block-sigil-loaded">{loadedText(t, charge, dateText)}</span>
          : <span className="block-field-empty">{t(sigilTextKey('notLoadedShort'))}</span>}
      </BlockFieldRow>
    </>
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

/**
 * Reading: charging (optionally after a timer) and discharging, each with
 * confirmation — for the sigil's list of values: the timer as a value in a
 * line of its own, "Load sigil" under it, as large as "Edit"; loaded,
 * "Unload" in its place.
 */
export function SigilChargeActions({ value, hides, onPersist }: {
  /** The charge's block-shaped value (`sigilPartBlock(block, 'charge')`). */
  value: BlockInstance;
  hides: SigilChargeHides;
  onPersist: (next: BlockInstance) => void;
}) {
  const { t } = useTranslation();
  const { broken: _broken, ...charge } = parseSigilCharge(value);
  const dateText = charge.revealDate ? formatIsoDateLong(charge.revealDate) : null;
  const [confirming, setConfirming] = useState(false);
  const [delayInput, setDelayInput] = useState('0');
  const [countdown, setCountdown] = useState<number | null>(null);

  // Via refs: block and handler are new on every render, and the timer should not restart because of that.
  const latest = useRef({ charge, value, onPersist });
  latest.current = { charge, value, onPersist };
  const setLoaded = (loaded: boolean) => latest.current.onPersist(serializeSigilCharge(latest.current.value, { ...latest.current.charge, loaded }));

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

  const seconds = t(sigilTextKey('timerSeconds'));
  return (
    <>
      {!charge.loaded && (
        <BlockFieldRow label={t(sigilTextKey('timerLabel'))} wide>
          <span className="block-sigil-timer">
            <input
              type="number"
              min="0"
              value={delayInput}
              disabled={countdown != null}
              onChange={(e) => setDelayInput(e.target.value)}
              aria-label={seconds}
            />
            <span className="block-field-unit">{seconds}</span>
          </span>
        </BlockFieldRow>
      )}
      <div className="block-sigil-actions">
        {confirming ? (
          // Loading and unloading change the sigil, they delete nothing: the jade confirmation.
          <InlineConfirm
            tone="jade"
            small
            wrap
            message={charge.loaded ? t(sigilTextKey('unloadConfirm')) : loadConfirmText(t, hides, dateText)}
            confirmLabel={t(sigilTextKey(charge.loaded ? 'unload' : 'load'))}
            onConfirm={confirm}
            onCancel={() => setConfirming(false)}
          />
        ) : charge.loaded ? (
          <Button tone="neutral" onClick={() => setConfirming(true)}>{t(sigilTextKey('unload'))}</Button>
        ) : (
          <Button tone="jade" disabled={countdown != null} onClick={() => setConfirming(true)}>
            <Sparkles size={14} />
            {countdown != null ? `${countdown}s` : t(sigilTextKey('load'))}
          </Button>
        )}
      </div>
    </>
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
    <BlockFields edit>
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
    </BlockFields>
  );
}
