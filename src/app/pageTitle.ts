import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { matchPath, useLocation } from 'react-router-dom';
import { useKitchen } from '../features/larder/KitchenContext';
import { HOME_PATH, locate } from './sections';

const APP = 'Nestead';

/**
 * The browser's title for the page on screen: "Board · Nestead", a recipe's
 * own title on its pages, and plain "Nestead" on Home and once signed out. It
 * is what a tab, the history and a screen reader call the page.
 */
export function usePageTitle(): void {
  const { t } = useTranslation();
  const { pathname, search } = useLocation();
  const { findRecipe } = useKitchen();

  let title: string | undefined;
  const recipeId = matchPath('/recipe/:id/*', pathname)?.params.id;
  const page = locate(pathname)?.page;
  if (recipeId !== undefined) title = findRecipe(recipeId)?.title;
  else if (pathname === '/add') title = new URLSearchParams(search).has('edit') ? t('add.headingEdit') : t('add.headingNew');
  else if (pathname === '/import') title = t('import.title');
  if (title === undefined && page !== undefined && page.path !== HOME_PATH) title = t(page.labelKey);

  useEffect(() => {
    document.title = title === undefined ? APP : `${title} · ${APP}`;
    return () => {
      document.title = APP;
    };
  }, [title]);
}
