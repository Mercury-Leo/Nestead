import type { TFunction } from 'i18next';
import { CloudOff } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useShowingSavedSince } from '../data/useCollection';
import { daysFromToday, formatDate } from '../i18n';
import s from './OfflineBanner.module.css';

/** "from 14:32", "from yesterday, 21:10", "from 3 Dec": when the copy on show was read. */
export function savedWhen(t: TFunction, savedAt: number, now: Date = new Date()): string {
  const saved = new Date(savedAt);
  const day = `${saved.getFullYear()}-${String(saved.getMonth() + 1).padStart(2, '0')}-${String(saved.getDate()).padStart(2, '0')}`;
  const days = daysFromToday(day, now);
  const time = formatDate(saved, { hour: 'numeric', minute: '2-digit' });
  if (days === 0) return t('offline.at', { time });
  if (days === -1) return t('offline.yesterdayAt', { time });
  return t('offline.on', { date: formatDate(saved, { day: 'numeric', month: 'short' }) });
}

/**
 * A line at the top of the page while this device's saved rows stand in for
 * reads that failed or are slow (../data/cache.ts showingSavedSince()). It
 * goes by itself once fresh rows land; a quick launch never shows it.
 */
export function OfflineBanner(): JSX.Element | null {
  const { t } = useTranslation();
  const since = useShowingSavedSince();
  if (since === null) return null;
  return (
    <p className={s.banner} role="status">
      <CloudOff aria-hidden="true" size={16} />
      <span>{t('offline.banner', { when: savedWhen(t, since) })}</span>
    </p>
  );
}
