import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Toast } from '../components/ui';
import type { ToastNotice } from '../components/ui';
import { onUnsaved } from '../data/useCollection';

/** "Not saved", each time a write is undone: you're offline, or the backend turned it down (../data/cache.ts onUnsaved()). */
export function UnsavedToast(): JSX.Element {
  const { t } = useTranslation();
  const [notice, setNotice] = useState<ToastNotice | null>(null);

  useEffect(
    () =>
      onUnsaved((why) =>
        setNotice((last) => ({ id: (last?.id ?? 0) + 1, text: t(why === 'offline' ? 'offline.unsaved' : 'offline.refused') })),
      ),
    [t],
  );

  const gone = useCallback(() => setNotice(null), []);
  return <Toast notice={notice} onGone={gone} />;
}
