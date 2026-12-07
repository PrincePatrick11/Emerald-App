import { useRef, useState, useSyncExternalStore, type ChangeEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronRight, MonitorCog, Plus, X } from 'lucide-react';
import { useDeviceStore } from '../../../store/deviceStore';
import { shownTheme } from '../../../lib/deviceSettings';
import { openCockpitPage } from '../../../store/vaultPickerStore';
import noctisCss from '../../../themes/emerald-noctis.css?raw';
import parchmentCss from '../../../themes/emerald-parchment.css?raw';
import {
  SYSTEM_THEME, THEME_OPTIONS, customThemeSelection, systemPrefersDark, watchSystemDark, type ThemeId, type ThemeSelection,
} from '../../../themes/theme';
import {
  MAX_CUSTOM_THEMES, MAX_CUSTOM_THEME_FILE_BYTES, customThemeContrastProblems, parseCustomThemeFile,
} from '../../../themes/customTheme';
import SettingsSection, { SettingsCardBody, SettingsStatus } from '../settings/SettingsSection';
import StartSection from './StartSection';
import { DESIGN_PAGE } from './cockpitPages';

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
 *  and two lines of text. `large`: the design card's, with a list on the frame. */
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
 * The cockpit's design card: the theme of this installation (`deviceStore`)
 * large, a dot per theme to switch, the plus to import one; its name opens
 * the design page, where imported themes can be removed.
 */
export function StartDesignCard() {
  const { t } = useTranslation();
  const theme = useDeviceStore((s) => s.settings.theme);
  const setTheme = useDeviceStore((s) => s.setTheme);
  const themes = useThemes();
  const shown = useShownTheme();
  const system = useSystemPreview();
  const { pick, input, status } = useThemeImport();
  const current = themes.find((th) => th.selection === shown) ?? themes[0];
  const followsSystem = theme === SYSTEM_THEME;
  const page = DESIGN_PAGE;

  return (
    <StartSection id="start-design-heading" icon={<page.icon size={12} />} label={t(page.labelKey)}>
      <div className="cockpit-card">
        <ThemePreview {...current.preview} large />
        <div className="start-theme-dots" role="group" aria-label={t(page.labelKey)}>
          <button
            type="button"
            className={`start-theme-dot${followsSystem ? ' start-theme-dot-active' : ''}`}
            aria-pressed={followsSystem}
            title={t('start.themeSystem')}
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
          <button type="button" className="start-theme-name" onClick={() => openCockpitPage(page.id)}>
            {followsSystem ? t('start.themeSystemShowing', { name: current.label }) : current.label}
            <ChevronRight size={14} />
          </button>
        </div>
        {input}
        <ImportStatus status={status} />
      </div>
    </StartSection>
  );
}

/**
 * The design page: every theme as a card that shows it in small, imported
 * ones with a cross to remove them, and the last card to import one.
 */
export default function StartAppearance() {
  const { t } = useTranslation();
  const theme = useDeviceStore((s) => s.settings.theme);
  const setTheme = useDeviceStore((s) => s.setTheme);
  const removeCustomTheme = useDeviceStore((s) => s.removeCustomTheme);
  const themes = useThemes();
  const system = useSystemPreview();
  const { pick, input, status, setStatus } = useThemeImport();
  const followsSystem = theme === SYSTEM_THEME;

  return (
    <SettingsSection title={t('start.themes')}>
      <SettingsCardBody>
        <ul className="start-themes">
          <li className="relative group">
            <button
              type="button"
              className={`start-theme${followsSystem ? ' start-theme-active' : ''}`}
              aria-pressed={followsSystem}
              title={t('start.themeSystemHint')}
              onClick={() => setTheme(SYSTEM_THEME)}
            >
              <span className="start-theme-system" aria-hidden>
                <ThemePreview {...system.light} />
                <ThemePreview {...system.dark} />
              </span>
              <span className="flex items-center gap-1.5 truncate px-0.5">
                <MonitorCog size={12} className="shrink-0" />
                {t('start.themeSystem')}
              </span>
            </button>
          </li>
          {themes.map(({ selection, label, preview, customId }) => (
            <li key={selection} className="relative group">
              <button
                type="button"
                className={`start-theme${theme === selection ? ' start-theme-active' : ''}`}
                aria-pressed={theme === selection}
                onClick={() => setTheme(selection)}
              >
                <ThemePreview {...preview} />
                <span className="block truncate px-0.5">{label}</span>
              </button>
              {customId && (
                <button
                  type="button"
                  className="start-theme-remove"
                  title={t('settings.customThemeRemove', { name: label })}
                  aria-label={t('settings.customThemeRemove', { name: label })}
                  onClick={() => {
                    removeCustomTheme(customId);
                    setStatus(null);
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </li>
          ))}
          <li>
            <button type="button" className="start-theme-new" onClick={pick}>
              <Plus size={14} />
              {t('settings.customThemeImport')}
            </button>
          </li>
        </ul>
        {input}
        <ImportStatus status={status} />
      </SettingsCardBody>
    </SettingsSection>
  );
}
