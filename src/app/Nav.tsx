import { Link, useLocation } from 'react-router-dom';
import { Leaf } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../auth/session';
import { Brand } from '../components/Brand';
import { ThemeToggle } from '../components/theme/ThemeToggle';
import { ForwardChevron, Tag, cx } from '../components/ui';
import { useCollection } from '../data/useCollection';
import { useKitchen } from '../features/larder/KitchenContext';
import { ruleLabels } from '../features/larder/labels';
import { formatNumber } from '../i18n';
import { usePins } from './navPrefs';
import { HOME_PATH, SECTIONS, litTab, locate, pageAt } from './sections';
import type { Section, SectionPage } from './sections';
import s from './Shell.module.css';
import { warmPage } from './warm';

/**
 * The sidebar on desktop and the phone's bar, both drawn from SECTIONS
 * (sections.ts). Links are plain <Link>s with aria-current set here: NavLink
 * would also mark a section header as the current page.
 *
 * Every link warms its page (warm.ts) when a pointer comes over it, presses
 * it, or focus reaches it: on a phone the press comes a moment before the
 * click, and with a mouse the hover longer still.
 */

type Here = ReturnType<typeof locate>;

type WarmProps = Pick<JSX.IntrinsicElements['a'], 'onPointerEnter' | 'onPointerDown' | 'onFocus'>;

/** Handlers for a link that start loading its page as someone heads for it. Home's links use them too. */
export function useWarm(): (path: string) => WarmProps {
  const { store } = useSession();
  return (path) => {
    const warm = (): void => warmPage(path, store);
    return { onPointerEnter: warm, onPointerDown: warm, onFocus: warm };
  };
}

/** Live counts by page path, beside pages in the sidebar. */
function useSectionCounts(): Record<string, number> {
  const { store } = useSession();
  const tasks = useCollection(store.tasks);
  const kitchen = useKitchen();
  return {
    '/board': tasks.filter((task) => !task.done).length,
    '/lists': kitchen.listItems.filter((item) => !item.checked).length,
    '/library': kitchen.recipes.length,
  };
}

function Count({ value }: { value: number | undefined }): JSX.Element | null {
  if (value === undefined || value === 0) return null;
  return <span className={cx(s.navCount, 'tabular')}>{formatNumber(value)}</span>;
}

/** The rules that filter every search, as one link to the profile. */
function DietCard(): JSX.Element {
  const { t } = useTranslation();
  const { profile } = useKitchen();
  const rules = ruleLabels(t, profile);
  return (
    // The words that name the block and the link stay for screen readers.
    <Link to="/profile" className={s.dietCard}>
      <Leaf size={18} strokeWidth={2} aria-hidden className={s.dietIcon} />
      <span className="visually-hidden">{t('nav.filtering')}</span>
      {rules.length === 0 ? (
        <span className={s.dietNone}>{t('nav.noRules')}</span>
      ) : (
        <span className={s.dietChips}>
          {rules.map((rule) => (
            <Tag key={rule}>
              <bdi>{rule}</bdi>
            </Tag>
          ))}
        </span>
      )}
      <span className="visually-hidden">{t('nav.editDiet')}</span>
      <ForwardChevron size={18} strokeWidth={2} aria-hidden className={s.dietChevron} />
    </Link>
  );
}

/** One section: a single line, or a header that opens to its pages while you're in it. */
function SidebarSection({ section, here, counts }: { section: Section; here: Here; counts: Record<string, number> }): JSX.Element {
  const { t } = useTranslation();
  const warm = useWarm();
  const open = here?.section === section;
  const single = section.pages.length === 1;
  const first = section.pages[0];
  const current = open && single;
  return (
    <li>
      <Link to={first.path} className={cx(s.navItem, current && s.navActive, open && !single && s.navOpen)} aria-current={current ? 'page' : undefined} {...warm(first.path)}>
        <section.icon size={20} strokeWidth={2} aria-hidden />
        <span className={s.navLabel}>{t(section.labelKey)}</span>
        {single && <Count value={counts[first.path]} />}
      </Link>
      {open && !single && (
        <ul className={s.subNav}>
          {section.pages.map((page: SectionPage) => {
            const active = here?.page === page;
            return (
              <li key={page.path}>
                <Link to={page.path} className={cx(s.navItem, s.subItem, active && s.navActive)} aria-current={active ? 'page' : undefined} {...warm(page.path)}>
                  <page.icon size={18} strokeWidth={2} aria-hidden />
                  <span className={s.navLabel}>{t(page.labelKey)}</span>
                  <Count value={counts[page.path]} />
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {open && section.id === 'larder' && <DietCard />}
    </li>
  );
}

export function Sidebar(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const here = locate(pathname);
  const counts = useSectionCounts();
  return (
    <aside className={s.sidebar}>
      <Brand />
      <nav aria-label={t('nav.main')} className={s.sideNav}>
        <ul className={s.nav}>
          {SECTIONS.filter((section) => section.place !== 'foot').map((section) => (
            <SidebarSection key={section.id} section={section} here={here} counts={counts} />
          ))}
        </ul>
        {/* Family and Settings sit at the foot, above the theme. */}
        <ul className={cx(s.nav, s.navFoot)}>
          {SECTIONS.filter((section) => section.place === 'foot').map((section) => (
            <SidebarSection key={section.id} section={section} here={here} counts={counts} />
          ))}
        </ul>
      </nav>
      <ThemeToggle compact className={s.theme} />
    </aside>
  );
}

/** The phone's bar: Home, then this person's pinned pages in list order. Home's Everything edits the pins. */
export function TabBar(): JSX.Element {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const warm = useWarm();
  const [pins] = usePins();
  const lit = litTab(pins, pathname);
  const tabs = [HOME_PATH, ...pins].map((path) => pageAt(path)).filter((page): page is SectionPage => page !== undefined);

  return (
    <nav className={s.tabbar} aria-label={t('nav.main')}>
      {tabs.map((page) => {
        const active = page.path === lit;
        return (
          <Link key={page.path} to={page.path} className={cx(s.tab, active && s.tabActive)} aria-current={active ? 'true' : undefined} {...warm(page.path)}>
            <span className={s.tabIcon}>
              <page.icon size={22} strokeWidth={2} aria-hidden />
            </span>
            <span className={s.tabLabel}>{t(page.labelKey)}</span>
          </Link>
        );
      })}
    </nav>
  );
}

/** On phones, a section's pages as pills at the top of the page. The sidebar lists them on desktop. */
export function PagePills(): JSX.Element | null {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const here = locate(pathname);
  if (here === undefined || here.section.pages.length < 2) return null;
  return (
    <nav className={s.pills} aria-label={t('nav.sectionPages', { section: t(here.section.labelKey) })}>
      {here.section.pages.map((page) => {
        const active = here.page === page;
        return (
          <Link key={page.path} to={page.path} className={cx(s.pill, active && s.pillOn)} aria-current={active ? 'page' : undefined}>
            {t(page.labelKey)}
          </Link>
        );
      })}
    </nav>
  );
}
