import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Pin } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useWarm } from '../../app/Nav';
import { usePins } from '../../app/navPrefs';
import { MAX_PINS, homeGroups, togglePin } from '../../app/sections';
import type { PinRefusal } from '../../app/sections';
import { Button, cx } from '../../components/ui';
import { useIsDesktop } from '../../hooks/useMediaQuery';
import s from './Home.module.css';

const GROUPS = homeGroups();

/**
 * Every page but Home's, by section. On phones, Edit bar turns the tiles into
 * pin toggles for the bar; each saves at once through usePins(), so the bar
 * under the page changes with it.
 */
export function Everything(): JSX.Element {
  const { t } = useTranslation();
  const warm = useWarm();
  const desktop = useIsDesktop();
  const [pins, setPins] = usePins();
  const [editingWanted, setEditing] = useState(false);
  const [refused, setRefused] = useState<PinRefusal | undefined>(undefined);
  // Desktop has no bar to edit.
  const editing = editingWanted && !desktop;

  const toggle = (path: string): void => {
    const result = togglePin(pins, path);
    // A refused pin saves nothing: a device on the defaults would otherwise freeze them.
    if (result.refused === undefined) setPins(result.pins);
    setRefused(result.refused);
  };

  let status = '';
  if (editing) status = refused === undefined ? t('nav.pinnedCount', { pinned: pins.length, max: MAX_PINS }) : t(`nav.${refused}`);

  return (
    <section aria-labelledby="everything-title" className={s.block}>
      <div className={s.blockHead}>
        <h2 id="everything-title" className={s.blockTitle}>
          {t('home.everything')}
        </h2>
        {!desktop && (
          <Button
            variant="ghost"
            onClick={() => {
              setEditing(!editing);
              setRefused(undefined);
            }}
          >
            {editing ? t('nav.done') : t('nav.editBar')}
          </Button>
        )}
      </div>
      <p className={s.status} aria-live="polite">
        {status}
      </p>
      {GROUPS.map((group) => (
        <div key={group.pages[0]?.path} className={s.group}>
          {group.titleKey !== undefined && <h3 className={s.groupTitle}>{t(group.titleKey)}</h3>}
          <ul className={s.tiles}>
            {group.pages.map((page) => {
              const pinned = pins.includes(page.path);
              const face = (
                <>
                  <page.icon size={22} strokeWidth={2} aria-hidden />
                  <span>{t(page.labelKey)}</span>
                  {editing && pinned && <Pin size={14} strokeWidth={2} aria-hidden className={s.pin} />}
                </>
              );
              return (
                <li key={page.path}>
                  {editing ? (
                    <button type="button" className={cx(s.tile, pinned && s.tileOn)} aria-pressed={pinned} onClick={() => toggle(page.path)}>
                      {face}
                    </button>
                  ) : (
                    <Link to={page.path} className={s.tile} {...warm(page.path)}>
                      {face}
                    </Link>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </section>
  );
}
