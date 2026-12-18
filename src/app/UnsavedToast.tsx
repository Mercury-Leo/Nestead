import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Toast } from '../components/ui';
import type { ToastNotice } from '../components/ui';
import { onUnsaved } from '../data/useCollection';

/** "Not saved: you're offline", each time a write is undone for want of a connection (../data/cache.ts onUnsaved()). */
export function UnsavedToast(): JSX.Element {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  useEffect(() => onUnsaved(() => setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: t('offline.unsaved') }))), [t]);

  const gone = useCallback(() => setNotice(null), []);
  return <Toast notice={notice} onGone={gone} />;
}
