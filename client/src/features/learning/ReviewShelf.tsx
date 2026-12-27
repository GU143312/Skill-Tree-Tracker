import { useState } from 'react';
import Icon from '../../components/Icon';
import { useI18n, useText } from '../../lib/i18n';
import { Empty, Pages, Search } from '../dashboard/Controls';
import type { Overview, Reference } from './types';
import { failure, type Http } from '../../lib/http';

type Props = {
  http: Http;
  mistakes: boolean;
  initialTree?: string;
  data: Overview;
  go: (item: Reference, questionId?: string, review?: boolean) => void;
};
export default function ReviewShelf({
  mistakes,
  data,
  go,
  http,
  initialTree,
}: Props) {
  const t = useText();
  const { language } = useI18n();
  const [second, setSecond] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedTree, setTree] = useState(initialTree ?? '');
  const [page, setPage] = useState(0);
  const available = mistakes ? data.mistakes : data.saved;
  const trees = [...new Map(available.map((m) => [m.treeId, m.treeTitle]))];
  const tree = trees.some(([id]) => id === selectedTree) ? selectedTree : '';
  const filtered = available.filter(
    (v) =>
      ('resolved' in v ? v.resolved === second : !second || v.bookmarked) &&
      (!tree || v.treeId === tree) &&
      [v.title, v.treeTitle, 'prompt' in v ? v.prompt : v.note]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const index = Math.min(
    page,
    Math.max(0, Math.ceil(filtered.length / 10) - 1),
  );
  return (
    <div className="stack major">
      <div className="page-title">
        <h1>
          {mistakes
            ? t('错题本', 'Mistakes')
            : t('笔记与收藏', 'Notes & saves')}
        </h1>
        <p>
          {mistakes
            ? t(
                '只列出当前题组的错题。订正后可以继续练习，不会重复计分。',
                'Only current editions are shown. Practise corrected questions without changing your grade.',
              )
            : t(
                '这里的记录仅你可见。打开节点即可修改笔记。',
                'Only you see these entries. Open a lesson to update your notes.',
              )}
        </p>
      </div>
      {!mistakes && <RetiredLessons http={http} data={data} go={go} />}
      <div className="actions spread">
        <div className="segmented" role="group">
          {[false, true].map((flag) => (
            <button
              key={String(flag)}
              aria-pressed={flag === second}
              onClick={() => {
                setSecond(flag);
                setPage(0);
              }}
            >
              {mistakes
                ? flag
                  ? t('已订正', 'Corrected')
                  : t('待重练', 'To retry')
                : flag
                  ? t('已收藏', 'Bookmarks')
                  : t('全部', 'All')}
            </button>
          ))}
        </div>
        <div className="actions narrow">
          <select
            aria-label={t('按课程筛选', 'Filter by course')}
            value={tree}
            onChange={(e) => {
              setTree(e.target.value);
              setPage(0);
            }}
          >
            <option value="">{t('全部课程', 'All courses')}</option>
            {trees.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
          <Search
            value={search}
            onChange={(v) => {
              setSearch(v);
              setPage(0);
            }}
            placeholder={
              mistakes
                ? t('搜索错题', 'Search mistakes')
                : t('搜索笔记', 'Search notes')
            }
          />
        </div>
      </div>
      {!filtered.length ? (
        <Empty
          title={
            search || tree
              ? t('没有匹配的记录', 'No matches')
              : mistakes
                ? second
                  ? t('还没有订正记录', 'No corrections yet')
                  : t('暂时没有待重练的错题', 'You’re all caught up')
                : t('还没有保存内容', 'Nothing saved yet')
          }
          description={
            !mistakes
              ? t(
                  '在节点详情里添加笔记或收藏。',
                  'Use the note and bookmark controls in a lesson.',
                )
              : undefined
          }
        />
      ) : (
        <div className="stack shelf">
          {filtered.slice(index * 10, index * 10 + 10).map((v) => {
            const wrong = 'questionId' in v;
            return (
              <article
                key={wrong ? v.questionId : v.nodeId}
                className="panel shelf-item"
              >
                <div className="stack compact fill">
                  <small>
                    {v.treeTitle} / {v.title}
                  </small>
                  <h3>{wrong ? v.prompt : v.title}</h3>
                  {!wrong && v.note && <p className="lesson-note">{v.note}</p>}
                  <div className="row">
                    {wrong ? (
                      <span className="badge">
                        {v.failures} {t('次错误', 'incorrect')}
                      </span>
                    ) : (
                      v.bookmarked && <Icon name="note" size={16} />
                    )}
                    <small>
                      {new Date(
                        wrong ? v.lastWrongAt : v.viewedAt,
                      ).toLocaleDateString(language)}
                    </small>
                  </div>
                </div>
                <button
                  className={wrong && !v.resolved ? 'primary' : ''}
                  onClick={() =>
                    go(v, wrong ? v.questionId : undefined, wrong && v.resolved)
                  }
                >
                  {wrong
                    ? v.locked
                      ? t('查看先修', 'Prerequisites')
                      : v.resolved
                        ? t('再次练习', 'Practise again')
                        : t('重新作答', 'Retry question')
                    : t('打开节点', 'Open lesson')}
                  <Icon name="arrow" />
                </button>
              </article>
            );
          })}
        </div>
      )}
      <Pages
        current={index}
        count={filtered.length}
        size={10}
        onChange={setPage}
      />
    </div>
  );
}

type Retired = Reference & {
  note: string;
  bookmarked: boolean;
  wasGoal: boolean;
};
function RetiredLessons({ http, go, data }: Omit<Props, 'mistakes'>) {
  const t = useText();
  const [items, setItems] = useState<Retired[]>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function load() {
    setBusy(true);
    setError('');
    try {
      setItems(await http<Retired[]>('/learning/retired'));
    } catch (e) {
      setError(failure(e));
      setItems(undefined);
    } finally {
      setBusy(false);
    }
  }
  return (
    <details
      className="panel"
      onToggle={(e) => {
        if (e.currentTarget.open) void load();
      }}
    >
      <summary>{t('已退役课节的私人资料', 'My retired lessons')}</summary>
      {busy && <p role="status">{t('正在读取…', 'Loading…')}</p>}
      {error && (
        <p role="alert">
          {error}{' '}
          <button onClick={() => void load()}>{t('重试', 'Retry')}</button>
        </p>
      )}
      {!busy && !items?.length && !error && (
        <p>
          {t('没有已退役的学习资料。', 'No saved work from retired lessons.')}
        </p>
      )}
      {!busy &&
        items?.map((v) => {
          const tree = data.trees.find((item) => item.treeId === v.treeId);
          const target = tree?.next;
          return (
            <article key={v.nodeId} className="stack compact">
              <h3>
                {v.treeTitle} / {v.title}{' '}
                {v.bookmarked && (
                  <span className="badge">{t('已收藏', 'Bookmarked')}</span>
                )}
              </h3>
              {v.note && <p className="lesson-note">{v.note}</p>}
              {v.wasGoal && (
                <small>
                  {t(
                    '原目标课节已退役，可在当前课节中重设目标。',
                    'This goal was retired. Choose a new goal on a current lesson.',
                  )}
                </small>
              )}
              {!!tree?.total && (
                <button onClick={() => go({ ...v, nodeId: target?.id ?? '' })}>
                  {t('打开当前课程', 'Open current course')}
                </button>
              )}
            </article>
          );
        })}
    </details>
  );
}
