import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../auth/session';
import { PageHeader } from '../../components/PageHeader';
import { ThemeToggle } from '../../components/theme/ThemeToggle';
import { Button, SelectButton, SignOutIcon } from '../../components/ui';
import { LOCALES, useLocale } from '../../i18n';
import { AiCard } from './AiCard';
import s from './SettingsPage.module.css';

/**
 * This device's theme and language, the family's AI assistant, and signing
 * out. Below 1024px this is the only place to change the theme (the sidebar
 * has the other toggle), and at every width the only place to change the
 * language.
 */
export function SettingsPage(): JSX.Element {
  const { t } = useTranslation();
  const { locale, setLocale } = useLocale();
  const { signOut } = useSession();
  const [leaving, setLeaving] = useState(false);

  // No confirmation: signing in again undoes it. Once it works this page is gone.
  const leave = async (): Promise<void> => {
    setLeaving(true);
    try {
      await signOut();
    } catch {
      // Still signed in: the button comes back to try again.
    } finally {
      setLeaving(false);
    }
  };

  return (
    <div>
      <PageHeader title={t('settings.title')} />

      <div className={s.layout}>
        {/* Theme and language belong to this device, which the heading says for both. */}
        <section className={s.card} aria-labelledby="device-title">
          <h2 id="device-title" className={s.cardTitle}>
            {t('settings.device')}
          </h2>
          <div className={s.setting}>
            <span className={s.settingLabel}>{t('theme.label')}</span>
            <ThemeToggle />
          </div>
          {/* A build with a single language has nothing to choose. */}
          {LOCALES.length > 1 && (
            <div className={s.setting}>
              <span className={s.settingLabel}>{t('locale.title')}</span>
              <SelectButton
                label={t('locale.label')}
                value={locale}
                onChange={setLocale}
                options={LOCALES.map((option) => ({ value: option.code, label: option.name }))}
              />
            </div>
          )}
        </section>

        <AiCard />
      </div>

      <div className={s.signOut}>
        <Button icon={SignOutIcon} disabled={leaving} onClick={() => void leave()}>
          {t('common.signOut')}
        </Button>
      </div>
    </div>
  );
}
