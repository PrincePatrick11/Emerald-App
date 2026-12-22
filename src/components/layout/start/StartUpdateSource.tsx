import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { RotateCcw } from '../../../lib/emeraldIconSet';
import Button from '../../ui/Button';
import { asUpdateError, setUpdateSettings } from '../../../lib/updates';

/** Saving the source has codes of its own: the same words mean something else there. */
const SOURCE_ERROR_KEYS: Record<string, string> = {
  'invalid-url': 'settings.updateSourceInvalid',
  'write-failed': 'settings.updateErrorWrite',
};

type Feedback = { kind: 'saved' } | { kind: 'error'; code: string } | null;

/**
 * The update server's address on the Updates section's source card. Empty is
 * the built-in source. Saving goes through the updater (`set_update_settings`),
 * which accepts only a complete https address; the check on start is passed
 * along unchanged (`autoCheck`), as `update.json` holds both.
 */
export default function StartUpdateSource({ savedEndpoint, autoCheck, onSaved }: {
  savedEndpoint: string;
  autoCheck: boolean;
  /** The address as saved — a change of source drops an earlier check's result. */
  onSaved: (endpoint: string) => void;
}) {
  const { t } = useTranslation();
  const [endpoint, setEndpoint] = useState(savedEndpoint);
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function save(nextEndpoint: string) {
    setFeedback(null);
    try {
      const saved = await setUpdateSettings(nextEndpoint, autoCheck);
      setEndpoint(saved.endpoint);
      setFeedback({ kind: 'saved' });
      onSaved(saved.endpoint);
    } catch (e: unknown) {
      const err = asUpdateError(e);
      console.error('[updates] saving the source failed:', err.detail);
      setFeedback({ kind: 'error', code: err.code });
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <input
          type="text"
          value={endpoint}
          onChange={(e) => { setEndpoint(e.target.value); setFeedback(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter' && endpoint.trim() !== savedEndpoint) void save(endpoint); }}
          placeholder={t('settings.updateSourcePlaceholder')}
          aria-label={t('settings.updateSource')}
          spellCheck={false}
          className="input-field settings-field flex-1 min-w-0"
        />
        <Button
          tone="neutral"
          compact
          title={t('settings.updateSourceReset')}
          aria-label={t('settings.updateSourceReset')}
          onClick={() => save('')}
          disabled={savedEndpoint === '' && endpoint === ''}
        >
          <RotateCcw size={12} />
        </Button>
        <Button tone="jade" className="shrink-0" onClick={() => save(endpoint)} disabled={endpoint.trim() === savedEndpoint}>
          {t('common.save')}
        </Button>
      </div>
      {feedback?.kind === 'saved' && <p className="text-xs px-0.5 text-subtle">{t('settings.updateSourceSaved')}</p>}
      {feedback?.kind === 'error' && (
        <p className="text-xs px-0.5 text-danger">{t(SOURCE_ERROR_KEYS[feedback.code] ?? 'settings.updateSourceInvalid')}</p>
      )}
    </div>
  );
}
