import { useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { MonitorCog, Plus, X } from 'lucide-react';
import { useDeviceStore } from '../../../store/deviceStore';
import { shownTheme } from '../../../lib/deviceSettings';
import noctisCss from '../../../themes/emerald-noctis.css?raw';
import parchmentCss from '../../../themes/emerald-parchment.css?raw';
import {
  SYSTEM_THEME, THEME_OPTIONS, customThemeSelection, systemPrefersDark, watchSystemDark, type ThemeId, type ThemeSelection,
} from '../../../themes/theme';
import {
  MAX_CUSTOM_THEMES, MAX_CUSTOM_THEME_FILE_BYTES, customThemeContrastProblems, parseCustomThemeFile,
} from '../../../themes/customTheme';
import SettingsSection, { SettingsCardBody, SettingsStatus } from '../settings/SettingsSection';

/** What a theme's preview draws: its frame, its sheet, a line of its accent and
 *  two of its edge colour. Custom themes give theirs in their file. */
interface Preview { frame: string; sheet: string; accent: string; line: string }

/** A built-in theme's preview, read from its own stylesheet: a preview shows
 *  another theme than the one around it, so its tokens cannot be asked for. */
function previewOf(css: string): Preview {
  const token = (name: string) => css.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1].trim() ?? 'transparent';
  return { frame: token('shell-bg'), sheet: token('sheet-bg'), accent: token('accent'), line: token('border-strong') };
}

const BUILT_IN_PREVIEWS: Record<ThemeId, Preview> = {
  'emerald-noctis': previewOf(noctisCss),
  'emerald-parchment': previewOf(parchmentCss),
};

/** A theme in small: the frame with the sheet on it, a heading in the accent
 *  and lines of text, a list on the frame. `large`: the size the design section shows. */
function ThemePreview({ frame, sheet, accent, line, large = false }: Preview & { large?: boolean }) {
  return (
    <span className={`start-theme-preview${large ? ' start-theme-preview-large' : ''}`} style={{ background: frame }} aria-hidden>
      {large && (
        <span className="start-theme-list">
          <span style={{ background: line, width: '70%' }} />
          <span style={{ background: accent, width: '85%' }} />
          <span style={{ background: line, width: '60%' }} />
        </span>
      )}
      <span className="start-theme-sheet" style={{ background: sheet }}>
        <span style={{ background: accent, width: '50%', height: large ? 6 : 4 }} />
        <span style={{ background: line, width: '80%', height: 3 }} />
        <span style={{ background: line, width: '62%', height: 3 }} />
        {large && <span style={{ background: line, width: '70%', height: 3 }} />}
      </span>
    </span>
  );
}

/** Every theme to choose from: the built-in ones, then the imported ones. */
function useThemes(): { selection: ThemeSelection; label: string; preview: Preview; customId?: string }[] {
  const customThemes = useDeviceStore((s) => s.settings.customThemes);
  return [
    ...THEME_OPTIONS.map(({ id, label }) => ({ selection: id as ThemeSelection, label: label.replace(/^Emerald /, ''), preview: BUILT_IN_PREVIEWS[id] })),
    ...customThemes.map((theme) => ({
      selection: customThemeSelection(theme.id),
      label: theme.name,
      preview: { frame: theme.colors.frame, sheet: theme.colors.sheet, accent: theme.colors.accent, line: theme.colors.border },
      customId: theme.id,
    })),
  ];
}

/** Whether the system is set to dark, kept current while it changes. */
function useSystemDark(): boolean {
  return useSyncExternalStore(watchSystemDark, systemPrefersDark);
}

/** The theme shown now — for "like the system" the light or dark one remembered. */
function useShownTheme(): ThemeSelection {
  return shownTheme(useDeviceStore((s) => s.settings), useSystemDark());
}

/** "Like the system" in small: the light theme remembered, the dark one across it. */
function useSystemPreview(): { light: Preview; dark: Preview } {
  const { lightTheme, darkTheme } = useDeviceStore((s) => s.settings);
  const themes = useThemes();
  const previewOf = (selection: ThemeSelection) => (themes.find((th) => th.selection === selection) ?? themes[0]).preview;
  return { light: previewOf(lightTheme), dark: previewOf(darkTheme) };
}

type Status = { tone: 'error' | 'muted'; text: string } | null;

/**
 * Importing a theme from a JSON file: `pick` opens the file dialog, `input`
 * is the hidden field to render, `status` what came of it.
 */
function useThemeImport(): { pick: () => void; input: ReactNode; status: Status; setStatus: (s: Status) => void } {
  const { t } = useTranslation();
  const addCustomTheme = useDeviceStore((s) => s.addCustomTheme);
  const [status, setStatus] = useState<Status>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const importFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // The same file again has to fire `change` again.
    e.target.value = '';
    if (!file) return;
    if (useDeviceStore.getState().settings.customThemes.length >= MAX_CUSTOM_THEMES) {
      setStatus({ tone: 'error', text: t('settings.customThemeTooMany', { count: MAX_CUSTOM_THEMES }) });
      return;
    }
    if (file.size > MAX_CUSTOM_THEME_FILE_BYTES) {
      setStatus({ tone: 'error', text: t('settings.customThemeInvalid') });
      return;
    }
    const result = parseCustomThemeFile(await file.text(), crypto.randomUUID());
    if ('error' in result) {
      setStatus({
        tone: 'error',
        text: t(result.error === 'unreadableText' ? 'settings.customThemeUnreadable' : 'settings.customThemeInvalid'),
      });
      return;
    }
    addCustomTheme(result.theme);
    const problems = customThemeContrastProblems(result.theme);
    setStatus(problems.length ? { tone: 'muted', text: t('settings.customThemeContrast', { pairs: problems.join(', ') }) } : null);
  };

  const input = (
    <input
      ref={fileInput}
      type="file"
      accept=".json,application/json"
      className="hidden"
      onChange={(e) => void importFile(e)}
    />
  );
  return { pick: () => fileInput.current?.click(), input, status, setStatus };
}

function ImportStatus({ status }: { status: Status }) {
  if (!status) return null;
  return <SettingsStatus tone={status.tone} className="mt-2">{status.text}</SettingsStatus>;
}

/**
 * The design section's themes (APP → Design), above its rows: the theme of
 * this installation (`deviceStore`) large, a dot per theme to switch —
 * "like the system" first —, the plus to import one, and its name at the
 * right, with a cross to remove it for an imported one.
 */
export default function DesignThemes() {
  const { t } = useTranslation();
  const theme = useDeviceStore((s) => s.settings.theme);
  const setTheme = useDeviceStore((s) => s.setTheme);
  const removeCustomTheme = useDeviceStore((s) => s.removeCustomTheme);
  const themes = useThemes();
  const shown = useShownTheme();
  const system = useSystemPreview();
  const { pick, input, status, setStatus } = useThemeImport();
  const current = themes.find((th) => th.selection === shown) ?? themes[0];
  const followsSystem = theme === SYSTEM_THEME;
  // Only a theme chosen as itself can be removed here — not one "like the system" shows.
  const removable = !followsSystem ? current.customId : undefined;

  return (
    <SettingsSection title={t('start.themes')}>
      <SettingsCardBody>
        <ThemePreview {...current.preview} large />
        <div className="start-theme-dots" role="group" aria-label={t('start.themes')}>
          <button
            type="button"
            className={`start-theme-dot${followsSystem ? ' start-theme-dot-active' : ''}`}
            aria-pressed={followsSystem}
            title={t('start.themeSystemHint')}
            aria-label={t('start.themeSystem')}
            onClick={() => setTheme(SYSTEM_THEME)}
          >
            <span style={{ background: `linear-gradient(135deg, ${system.light.sheet} 50%, ${system.dark.frame} 50%)` }} />
          </button>
          {themes.map((th) => (
            <button
              key={th.selection}
              type="button"
              className={`start-theme-dot${th.selection === theme ? ' start-theme-dot-active' : ''}`}
              aria-pressed={th.selection === theme}
              title={th.label}
              aria-label={th.label}
              onClick={() => setTheme(th.selection)}
            >
              <span style={{ background: `linear-gradient(135deg, ${th.preview.frame} 50%, ${th.preview.accent} 50%)` }} />
            </button>
          ))}
          <button
            type="button"
            className="start-theme-dot start-theme-dot-add"
            title={t('settings.customThemeImport')}
            aria-label={t('settings.customThemeImport')}
            onClick={pick}
          >
            <Plus size={14} />
          </button>
          <span className="start-theme-name">
            {followsSystem && <MonitorCog size={12} className="shrink-0" />}
            {followsSystem ? t('start.themeSystemShowing', { name: current.label }) : current.label}
            {removable && (
              <button
                type="button"
                className="start-theme-name-remove"
                title={t('settings.customThemeRemove', { name: current.label })}
                aria-label={t('settings.customThemeRemove', { name: current.label })}
                onClick={() => {
                  removeCustomTheme(removable);
                  setStatus(null);
                }}
              >
                <X size={12} />
              </button>
            )}
          </span>
        </div>
        {input}
        <ImportStatus status={status} />
      </SettingsCardBody>
    </SettingsSection>
  );
}
