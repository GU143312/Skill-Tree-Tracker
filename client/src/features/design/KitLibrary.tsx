import { useEffect, useState } from 'react';
import { useText } from '../../lib/i18n';
import { failure, type Http } from '../../lib/http';
import type { CourseSummary } from '../../types/app';
import type { Kit, OpenDesign } from './types';
import './studio.css';

export default function KitLibrary({
  http,
  design,
  courses,
  refresh,
}: {
  http: Http;
  design: OpenDesign;
  courses: CourseSummary[];
  refresh: () => Promise<void>;
}) {
  const t = useText(),
    [list, setList] = useState<Kit[]>(),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  const [count, retry] = useState(0);
  const [source, choose] = useState(''),
    [copyTitle, nameCopy] = useState('');
  const originals = courses.filter((c) => !!c.officialTree._count?.nodes);
  async function copy() {
    setBusy(true);
    setError('');
    try {
      const { courseId } = await http<{ courseId: string }>(
        '/courses/' + source + '/copy',
        'POST',
        { title: copyTitle.trim() },
      );
      await refresh();
      design(courseId);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    const c = new AbortController();
    http<Kit[]>('/course-kits', 'GET', undefined, c.signal)
      .then((items) => {
        if (!c.signal.aborted) {
          setList(items);
          setError('');
        }
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(failure(e));
      });
    return () => c.abort();
  }, [http, count]);
  async function install(key: string) {
    setBusy(true);
    setError('');
    try {
      const { courseId } = await http<{ courseId: string }>(
        '/course-kits/' + key + '/import',
        'POST',
        {},
      );
      await refresh();
      design(courseId);
    } catch (e) {
      setError(failure(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="stack panel kit-library">
      <div>
        <h2>{t('本地课程包', 'Local course kits')}</h2>
        <p className="muted">
          {t(
            '导入后先进入草稿。再次打开会保留本地修改。',
            'Import into a private draft. Reopening a kit preserves your edits.',
          )}
        </p>
      </div>
      {!!originals.length && (
        <details className="kit-copy">
          <summary>{t('复制本人课程', 'Copy my course')}</summary>
          <form
            className="stack compact"
            onSubmit={(e) => {
              e.preventDefault();
              void copy();
            }}
          >
            <small>
              {t(
                '复制正式课节、先修和已选题组。不会复制名单、学生记录、班级日期或未发布的修改。',
                'Copies current material, prerequisites and active questions. No roster, student data, class dates or unsaved changes.',
              )}
            </small>
            <label>
              {t('来源课程', 'Source course')}
              <select
                required
                value={source}
                onChange={(e) => {
                  choose(e.target.value);
                  const old = originals.find((c) => c.id === e.target.value);
                  nameCopy(
                    old
                      ? old.title.slice(0, 150) + t(' · 副本', ' · Copy')
                      : '',
                  );
                }}
              >
                <option value="">{t('请选择', 'Choose')}</option>
                {originals.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.title}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('副本名称', 'New title')}
              <input
                required
                maxLength={160}
                value={copyTitle}
                onChange={(e) => nameCopy(e.target.value)}
              />
            </label>
            <button disabled={busy || !source || !copyTitle.trim()}>
              {t('复制为草稿', 'Copy to draft')}
            </button>
          </form>
        </details>
      )}
      {error && (
        <p role="alert" className="alert">
          {error}{' '}
          <button onClick={() => retry((n) => n + 1)}>
            {t('重试', 'Retry')}
          </button>
        </p>
      )}
      {!list && !error && <p role="status">{t('正在载入…', 'Loading…')}</p>}
      <div className="kit-grid">
        {list?.map((kit) => {
          const installed = courses.find((c) => c.sourceKey === kit.key);
          return (
            <article className="stack" key={kit.key}>
              <div className="actions spread">
                <span className="badge">
                  {kit.language === 'zh-CN'
                    ? t('简体中文教材', 'Chinese materials')
                    : kit.language}
                </span>
                <small>v{kit.version}</small>
              </div>
              <h3>{kit.title}</h3>
              <p>{kit.description}</p>
              <b>
                {kit.lessons} {t('节', 'lessons')} · {kit.minutes}{' '}
                {t('分钟', 'min')} · {kit.questions} {t('题', 'questions')}
              </b>
              <small>
                {kit.author} · {kit.provenance}
              </small>
              <button
                className="primary"
                disabled={busy}
                onClick={() => void install(kit.key)}
              >
                {installed
                  ? t('打开已有课程', 'Open existing course')
                  : t('导入课程包', 'Import kit')}{' '}
                →
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}
