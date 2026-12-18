import { useCallback, useEffect, useState } from 'react';
import { KeyRound, RefreshCw, Trash2 } from 'lucide-react';
import { Trans, useTranslation } from 'react-i18next';
import { aiErrorMessage, saveFamilyKey } from '../../ai/client';
import type { SaveKeyOutcome } from '../../ai/client';
import { useSession } from '../../auth/session';
import { Button, Segmented, Sheet, TextField } from '../../components/ui';
import type { AiStatus } from '../../domain/types';
import { formatDate } from '../../i18n';
import s from './SettingsPage.module.css';

/**
 * The family's AI reading: free reads left, or the family's own OpenRouter
 * key (its last four characters, who added it) and the model. The key field
 * is write-only: it is sent once and cleared, and nothing shows it again.
 */

// The same pattern the server and the database check (server/ai/openrouter.ts, supabase/schema.sql).
const MODEL_ID = /^[a-z0-9][a-z0-9-]*\/[a-z0-9][a-z0-9._-]*(:free)?$/;
const isModelId = (id: string): boolean => id.length <= 100 && MODEL_ID.test(id) && !id.startsWith('openrouter/');

/** What the card knows: nothing yet, that the read failed, or the family's AI settings. A failed read is never "no key". */
type View = { kind: 'loading' } | { kind: 'failed' } | { kind: 'ready'; status: AiStatus };

export function AiCard(): JSX.Element {
  const { t } = useTranslation();
  const { ai } = useSession();
  const [view, setView] = useState<View>({ kind: 'loading' });
  const [sheet, setSheet] = useState<'key' | 'remove' | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modelMode, setModelMode] = useState<'free' | 'chosen'>('free');
  const [modelId, setModelId] = useState('');

  const refresh = useCallback(async (): Promise<void> => {
    if (ai === undefined) return;
    try {
      const next = await ai.status();
      setView({ kind: 'ready', status: next });
      setModelMode(next.key?.model !== undefined ? 'chosen' : 'free');
      setModelId(next.key?.model ?? '');
    } catch {
      setView({ kind: 'failed' });
    }
  }, [ai]);

  // Not in realtime: another member's change shows on the next visit.
  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (ai === undefined) {
    return (
      <section className={s.card} aria-labelledby="ai-title">
        <h2 id="ai-title" className={s.cardTitle}>
          {t('settings.ai.title')}
        </h2>
        <p className={s.muted}>{t('settings.ai.demo')}</p>
      </section>
    );
  }

  const saveKey = async (): Promise<void> => {
    const typed = key;
    setKey(''); // Write-only: gone from the field and from state before the answer.
    setBusy(true);
    setError(null);
    let outcome: SaveKeyOutcome | null = null;
    try {
      outcome = await saveFamilyKey(ai, typed);
    } catch {
      // Not expected: saveFamilyKey() answers in outcomes, a token that cannot be had included
      // (unauthorized). Should it throw all the same, saying so in words is all there is to do.
    }
    setBusy(false);
    if (outcome === null) {
      setError(t('settings.ai.failed'));
      return;
    }
    if (outcome.kind === 'error') {
      setError(aiErrorMessage(outcome.code, { input: 'key' }).message);
      return;
    }
    setKey(''); // Not left to the dialog's close event.
    setSheet(null);
    await refresh();
  };

  const remove = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      await ai.clearKey();
      setSheet(null);
      await refresh();
    } catch {
      // Never the server's own words: they can carry more than the member should see.
      setError(t('settings.ai.failed'));
    } finally {
      setBusy(false);
    }
  };

  const chosen = modelId.trim();
  const modelValid = modelMode === 'free' || isModelId(chosen);
  const saveModel = async (): Promise<void> => {
    if (!modelValid) return;
    setError(null);
    try {
      await ai.setModel(modelMode === 'free' ? null : chosen);
      await refresh();
    } catch {
      setError(t('settings.ai.failed'));
    }
  };

  const familyKey = view.kind === 'ready' ? view.status.key : undefined;
  return (
    <section className={s.card} aria-labelledby="ai-title">
      <h2 id="ai-title" className={s.cardTitle}>
        {t('settings.ai.title')}
      </h2>
      {view.kind === 'loading' && <p className={s.muted}>{t('common.loading')}</p>}
      {view.kind === 'failed' && (
        <>
          <p className={s.muted}>{t('settings.ai.failed')}</p>
          <div>
            <Button
              icon={RefreshCw}
              onClick={() => {
                setView({ kind: 'loading' });
                void refresh();
              }}
            >
              {t('settings.ai.retry')}
            </Button>
          </div>
        </>
      )}
      {view.kind === 'ready' && familyKey === undefined && (
        <>
          <p className={s.muted}>{t('settings.ai.free', { left: view.status.free.left, limit: view.status.free.limit })}</p>
          <div>
            <Button
              variant="primary"
              icon={KeyRound}
              onClick={() => {
                setError(null);
                setSheet('key');
              }}
            >
              {t('settings.ai.add')}
            </Button>
          </div>
        </>
      )}
      {view.kind === 'ready' && familyKey !== undefined && (
        <>
          <p className={s.muted}>
            {t('settings.ai.keyLine', {
              hint: familyKey.hint,
              name: familyKey.setByName ?? t('settings.ai.formerMember'),
              date: formatDate(familyKey.updatedAt, { day: 'numeric', month: 'short' }),
            })}
          </p>
          <div className={s.aiModel}>
            <Segmented
              wrap
              label={t('settings.ai.model')}
              value={modelMode}
              onChange={setModelMode}
              options={[
                { value: 'free', label: t('settings.ai.modelFree') },
                { value: 'chosen', label: t('settings.ai.modelChosen') },
              ]}
            />
            {modelMode === 'chosen' && (
              <>
                <TextField
                  label={t('settings.ai.modelId')}
                  showLabel
                  dir="ltr"
                  // i18n: an example model id, not words.
                  placeholder="google/gemini-2.5-flash"
                  value={modelId}
                  onChange={(event) => setModelId(event.target.value)}
                  aria-invalid={!modelValid && chosen !== ''}
                />
                <p className={s.muted}>
                  <Trans
                    i18nKey="settings.ai.modelHelp"
                    components={{ a: <a href="https://openrouter.ai/models?supported_parameters=structured_outputs" target="_blank" rel="noreferrer" /> }}
                  />
                </p>
                {!modelValid && chosen !== '' && (
                  <p className={s.error} role="alert">
                    {t('settings.ai.modelInvalid')}
                  </p>
                )}
              </>
            )}
            <div>
              <Button onClick={() => void saveModel()} disabled={!modelValid}>
                {t('settings.ai.saveModel')}
              </Button>
            </div>
          </div>
          <div className={s.linkActions}>
            <Button
              icon={RefreshCw}
              onClick={() => {
                setError(null);
                setSheet('key');
              }}
            >
              {t('settings.ai.replace')}
            </Button>
            <Button
              variant="ghost"
              icon={Trash2}
              onClick={() => {
                setError(null);
                setSheet('remove');
              }}
            >
              {t('settings.ai.remove')}
            </Button>
          </div>
        </>
      )}
      {error !== null && sheet === null && (
        <p className={s.error} role="alert">
          {error}
        </p>
      )}

      <Sheet
        open={sheet === 'key'}
        onClose={() => {
          if (!busy) {
            setKey('');
            setSheet(null);
          }
        }}
        title={t('settings.ai.keySheet.title')}
        footer={
          <>
            <Button
              size="lg"
              disabled={busy}
              onClick={() => {
                setKey('');
                setSheet(null);
              }}
            >
              {t('settings.ai.keySheet.cancel')}
            </Button>
            <Button variant="primary" size="lg" icon={KeyRound} disabled={busy || key.trim() === ''} onClick={() => void saveKey()}>
              {busy ? t('settings.ai.keySheet.saving') : t('settings.ai.keySheet.save')}
            </Button>
          </>
        }
      >
        <TextField
          label={t('settings.ai.keySheet.label')}
          showLabel
          type="password"
          disabled={busy}
          autoComplete="off"
          spellCheck={false}
          dir="ltr"
          value={key}
          onChange={(event) => setKey(event.target.value)}
        />
        <p className={s.sheetText}>
          <Trans i18nKey="settings.ai.keySheet.get" components={{ a: <a href="https://openrouter.ai/keys" target="_blank" rel="noreferrer" /> }} />
        </p>
        <p className={s.sheetText}>{t('settings.ai.keySheet.limit')}</p>
        {error !== null && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </Sheet>

      <Sheet
        open={sheet === 'remove'}
        onClose={() => {
          if (!busy) setSheet(null);
        }}
        title={t('settings.ai.removeSheet.title')}
        footer={
          <>
            <Button size="lg" disabled={busy} onClick={() => setSheet(null)}>
              {t('settings.ai.removeSheet.keep')}
            </Button>
            <Button variant="primary" size="lg" icon={Trash2} disabled={busy} onClick={() => void remove()}>
              {busy ? t('settings.ai.removeSheet.removing') : t('settings.ai.remove')}
            </Button>
          </>
        }
      >
        <p className={s.sheetText}>{t('settings.ai.removeSheet.body')}</p>
        {error !== null && (
          <p className={s.error} role="alert">
            {error}
          </p>
        )}
      </Sheet>
    </section>
  );
}
