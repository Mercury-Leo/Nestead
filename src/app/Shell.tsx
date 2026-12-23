import { useLocation } from 'react-router-dom';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { cx } from '../components/ui';
import { TimerHost } from '../features/larder/timers/TimerHost';
import { AppRoutes } from './AppRoutes';
import { PagePills, Sidebar, TabBar } from './Nav';
import { useRememberPage } from './navPrefs';
import { OfflineBanner } from './OfflineBanner';
import { usePageTitle } from './pageTitle';
import s from './Shell.module.css';
import { UnsavedToast } from './UnsavedToast';

/** The frame around every screen: sidebar or tab bar, the page, and cook-mode timers. */
export function Shell(): JSX.Element {
  const { pathname } = useLocation();
  // Home lists the pages visited last.
  useRememberPage(pathname);
  usePageTitle();
  const cooking = /^\/recipe\/[^/]+\/cook/.test(pathname);
  // Recipe pages have their own sticky actions, so the tab bar steps aside.
  const noTabBar = cooking || pathname.startsWith('/recipe/');

  return (
    <div className={cx(s.shell, cooking && s.fullscreen, noTabBar && s.noTabBar)}>
      {!cooking && <Sidebar />}
      <main className={s.main} id="main">
        <OfflineBanner />
        {/* Where the tab bar shows, so do the pills; CSS hides them on desktop. */}
        {!noTabBar && <PagePills />}
        <ErrorBoundary resetKey={pathname}>
          <AppRoutes />
        </ErrorBoundary>
      </main>
      {!noTabBar && <TabBar />}
      <UnsavedToast />
      <TimerHost />
    </div>
  );
}
