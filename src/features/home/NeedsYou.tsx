import { Fragment } from 'react';
import { Link } from 'react-router-dom';
import { LayoutGrid, ListChecks } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useSession } from '../../auth/session';
import { Button } from '../../components/ui';
import { retryCollections, useCollectionState } from '../../data/useCollection';
import { useKitchen } from '../larder/KitchenContext';
import { boardCounts, itemsToBuy } from './counts';
import s from './Home.module.css';

interface CardProps {
  to: string;
  icon: LucideIcon;
  title: string;
  /** The count, then any notes; undefined until the rows have been read. */
  lines: readonly string[] | undefined;
  failed: boolean;
  onRetry: () => void;
}

/**
 * One card: a link that reads as one sentence ("Board: 5 open, 2 due today"),
 * and Try again beside it while the first read fails. Its name is the text it
 * shows, with the punctuation hidden from the eye, so voice control finds it by
 * what is on screen. It never shows a number for rows it has not read.
 */
function Card({ to, icon: Icon, title, lines, failed, onRetry }: CardProps): JSX.Element {
  const { t } = useTranslation();
  const [count, ...notes] = lines ?? [];
  return (
    <li className={s.card}>
      <Link to={to} className={s.cardLink}>
        <span className={s.cardTitle}>
          <Icon size={18} strokeWidth={2} aria-hidden />
          {title}
          {count !== undefined && <span className="visually-hidden">: </span>}
        </span>
        {count !== undefined && <span className={s.cardCount}>{count}</span>}
        {notes.length > 0 && (
          <span className={s.cardNotes}>
            {notes.map((note, i) => (
              <Fragment key={note}>
                {i > 0 && <span aria-hidden> · </span>}
                <span className="visually-hidden">, </span>
                {note}
              </Fragment>
            ))}
          </span>
        )}
      </Link>
      {failed && lines === undefined && (
        <div className={s.cardFailed} role="alert">
          <p>{t('home.failed')}</p>
          <Button variant="ghost" onClick={onRetry}>
            {t('loadFailed.retry')}
          </Button>
        </div>
      )}
    </li>
  );
}

/** What needs doing: the Board's open, due and late tasks, and what is left to buy. */
export function NeedsYou(): JSX.Element {
  const { t } = useTranslation();
  const { store } = useSession();
  const tasks = useCollectionState(store.tasks);
  const kitchen = useKitchen();

  let board: string[] | undefined;
  if (tasks.loaded) {
    const { open, dueToday, late } = boardCounts(tasks.rows, new Date());
    board = [t('home.open', { count: open })];
    if (dueToday > 0) board.push(t('home.dueToday', { count: dueToday }));
    if (late > 0) board.push(t('home.late', { count: late }));
  }
  const lists = kitchen.loaded ? [t('home.toBuy', { count: itemsToBuy(kitchen.listItems) })] : undefined;

  return (
    <section aria-labelledby="needs-title" className={s.block}>
      <h2 id="needs-title" className={s.blockTitle}>
        {t('home.needsYou')}
      </h2>
      <ul className={s.cards}>
        <Card to="/board" icon={LayoutGrid} title={t('nav.board')} lines={board} failed={tasks.failed} onRetry={() => retryCollections(store.tasks)} />
        <Card to="/lists" icon={ListChecks} title={t('nav.lists')} lines={lists} failed={kitchen.failed} onRetry={kitchen.retry} />
      </ul>
    </section>
  );
}
