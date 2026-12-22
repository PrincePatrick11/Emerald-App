import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, ChevronRight, RotateCcw, X } from '../../../lib/emeraldIconSet';
import Button from '../../ui/Button';
import {
  RAIL_VIEW_COUNT, SHORTCUT_COMMANDS, SHORTCUT_GROUPS, chordOfEvent, chordProblem, conflictOf, defaultShortcut,
  bindingModifierNames, formatShortcut, railViewChord, shortcutOf, withShortcut, type ChordProblem, type ShortcutId,
} from '../../../lib/shortcuts';
import { useDeviceStore } from '../../../store/deviceStore';
import CanvasShortcutList from '../../editors/canvas/CanvasShortcutList';
import SettingsSection, { SettingsCardBody, SettingsDescription, SettingsRow } from './SettingsSection';

/** The key or "none", as one button that records a new one. */
function ShortcutButton({ chord, recording, conflict, onClick }: {
  chord: string | null;
  recording: boolean;
  conflict: boolean;
  onClick: () => void;
}) {
  const { t } = useTranslation();
  let content;
  if (recording) content = <span>{t('shortcuts.pressKey')}</span>;
  else if (chord) content = <kbd>{formatShortcut(chord)}</kbd>;
  else content = <span className="shortcut-none">{t('shortcuts.none')}</span>;
  return (
    <button
      type="button"
      className={`shortcut-key${recording ? ' is-recording' : ''}${conflict ? ' is-conflict' : ''}`}
      title={t('shortcuts.change')}
      aria-pressed={recording}
      onClick={onClick}
    >
      {content}
    </button>
  );
}

/** A key that cannot be changed, without the button's frame. */
function FixedKeys({ children }: { children: ReactNode }) {
  return (
    <span className="shortcut-control">
      <span className="shortcut-key is-fixed">{children}</span>
      <span className="shortcut-actions" />
    </span>
  );
}

/**
 * Settings → Keyboard shortcuts: every app-wide command with its key. A click on the
 * key records the next one pressed (Esc, a click elsewhere or leaving the
 * button ends the recording without a change); a key that cannot be bound
 * says why and keeps recording. Two commands on one key are marked, and the
 * key works for neither until one of them changes. Below the fixed keys and,
 * folded, the canvas's — only to look at.
 */
export default function ShortcutsPage() {
  const { t } = useTranslation();
  const overrides = useDeviceStore((s) => s.settings.shortcuts);
  const setValue = useDeviceStore((s) => s.setValue);
  const [recording, setRecording] = useState<ShortcutId | null>(null);
  const [problem, setProblem] = useState<ChordProblem | null>(null);
  const [canvasOpen, setCanvasOpen] = useState(false);

  const startRecording = (id: ShortcutId) => { setProblem(null); setRecording(id); };
  const stopRecording = () => { setRecording(null); setProblem(null); };
  // From the store, not the render: a change may come between two presses.
  const set = (id: ShortcutId, chord: string | null) => {
    setValue('shortcuts', withShortcut(useDeviceStore.getState().settings.shortcuts, id, chord));
  };

  useEffect(() => {
    if (!recording) return;
    // Capture, and nothing after it: the press is the new key, not a command —
    // neither the app's shortcuts nor the settings page's Esc see it.
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      const plain = !e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey;
      if (plain && e.key === 'Escape') { stopRecording(); return; }
      const chord = chordOfEvent(e);
      if (!chord) return;
      const why = chordProblem(chord);
      if (why) { setProblem(why); return; }
      set(recording, chord);
      stopRecording();
    };
    const onPointerDown = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.shortcut-key.is-recording')) stopRecording();
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('blur', stopRecording);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('blur', stopRecording);
    };
    // `set` and `stopRecording` only set state and the store.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recording]);

  const anyChanged = Object.keys(overrides).length > 0;

  return (
    <>
      <SettingsSection>
        <SettingsCardBody className="flex items-start gap-4">
          <SettingsDescription className="flex-1">{t('shortcuts.intro')}</SettingsDescription>
          <Button variant="secondary" className="shrink-0" disabled={!anyChanged} onClick={() => setValue('shortcuts', {})}>
            <RotateCcw size={14} />
            {t('shortcuts.resetAll')}
          </Button>
        </SettingsCardBody>
      </SettingsSection>

      {SHORTCUT_GROUPS.map((group) => (
        <SettingsSection key={group} title={t(`shortcuts.groups.${group}`)}>
          {SHORTCUT_COMMANDS.filter((c) => c.group === group).map((command) => {
            const chord = shortcutOf(overrides, command.id);
            const changed = chord !== defaultShortcut(command.id);
            const isRecording = recording === command.id;
            const other = isRecording ? undefined : conflictOf(overrides, command.id);
            let note: string | null = null;
            if (isRecording && problem) note = t(`shortcuts.problem.${problem}`, { keys: bindingModifierNames().join(', ') });
            else if (other) note = t('shortcuts.conflict', { name: t(`shortcuts.commands.${other}`) });
            return (
              <SettingsRow key={command.id} label={t(`shortcuts.commands.${command.id}`)} setting={`shortcuts.${command.id}`}>
                <span className="shortcut-control" data-shortcut={command.id}>
                  {note && <span className="shortcut-note" role={isRecording ? 'alert' : undefined}>{note}</span>}
                  <ShortcutButton
                    chord={chord}
                    recording={isRecording}
                    conflict={!!other}
                    onClick={() => (isRecording ? stopRecording() : startRecording(command.id))}
                  />
                  <span className="shortcut-actions">
                    {changed && (
                      <Button tone="neutral" small compact title={t('shortcuts.reset')} aria-label={t('shortcuts.reset')} onClick={() => set(command.id, defaultShortcut(command.id))}>
                        <RotateCcw size={12} />
                      </Button>
                    )}
                    {chord && (
                      <Button tone="neutral" small compact title={t('shortcuts.clear')} aria-label={t('shortcuts.clear')} onClick={() => set(command.id, null)}>
                        <X size={12} />
                      </Button>
                    )}
                  </span>
                </span>
              </SettingsRow>
            );
          })}
          {group === 'tabs' && (
            <SettingsRow label={t('shortcuts.fixedKeys.railView')}>
              <FixedKeys><kbd>{formatShortcut(railViewChord(1))}</kbd> … <kbd>{formatShortcut(railViewChord(RAIL_VIEW_COUNT))}</kbd></FixedKeys>
            </SettingsRow>
          )}
        </SettingsSection>
      ))}

      <SettingsSection title={t('shortcuts.groups.fixed')} description={t('shortcuts.fixedHint')}>
        <SettingsRow label={t('shortcuts.fixedKeys.escape')}>
          <FixedKeys><kbd>Esc</kbd></FixedKeys>
        </SettingsRow>
        <SettingsRow label={t('shortcuts.fixedKeys.mouseBackForward')}>
          <FixedKeys><kbd>{t('shortcuts.mouseButtons')}</kbd></FixedKeys>
        </SettingsRow>
      </SettingsSection>

      <SettingsSection
        title={t('shortcuts.groups.canvas')}
        description={t('shortcuts.canvasHint')}
        aside={(
          <button type="button" className="shortcut-expand" aria-expanded={canvasOpen} onClick={() => setCanvasOpen((o) => !o)}>
            {canvasOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            {t(canvasOpen ? 'shortcuts.hide' : 'shortcuts.show')}
          </button>
        )}
      >
        {canvasOpen && <SettingsCardBody><CanvasShortcutList /></SettingsCardBody>}
      </SettingsSection>
    </>
  );
}
