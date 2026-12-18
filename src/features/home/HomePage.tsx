import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useWarm } from '../../app/Nav';
import { useRecentPages } from '../../app/navPrefs';
import { pageAt } from '../../app/sections';
import type { SectionPage } from '../../app/sections';
import { PageHeader } from '../../components/PageHeader';
import { formatDate } from '../../i18n';
import { Everything } from './Everything';
import { NeedsYou } from './NeedsYou';
import s from './Home.module.css';

/**
 * The first screen: what needs doing, the pages this device visited last, and
 * every page in the app, where the phone's bar is edited. It does not wait for
 * the kitchen: each card waits for its own rows.
 */
export function HomePage(): JSX.Element {
  const { t } = useTranslation();
  const warm = useWarm();
  const recent = useRecentPages()
    .map((path) => pageAt(path))
    .filter((page): page is SectionPage => page !== undefined);

  return (
    <div className={s.home}>
      <p className={s.date}>{formatDate(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <PageHeader title={t('nav.homePage')} />

      <NeedsYou />

      {recent.length > 0 && (
        <section aria-labelledby="recent-title" className={s.block}>
          <h2 id="recent-title" className={s.blockTitle}>
            {t('home.recent')}
          </h2>
          <ul className={s.recent}>
            {recent.map((page) => (
              <li key={page.path}>
                <Link to={page.path} className={s.recentLink} {...warm(page.path)}>
                  <page.icon size={18} strokeWidth={2} aria-hidden />
                  {t(page.labelKey)}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Everything />
    </div>
  );
}
