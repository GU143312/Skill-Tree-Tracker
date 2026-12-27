import { useState } from 'react';
import type { Http } from '../../lib/http';
import { useText } from '../../lib/i18n';
import { Empty, Search, Pages } from '../dashboard/Controls';
import type { Group, Report } from './types';
import Icon from '../../components/Icon';

type Run = (work: () => Promise<void>) => void;
type Props = {
  path: string;
  report: Report;
  http: Http;
  run: Run;
  busy: boolean;
  restricted: boolean;
};
function GroupForm({
  group,
  save,
  cancel,
  busy,
}: {
  group?: Group;
  save: (values: { name: string; targetDate: string | null }) => void;
  cancel?: () => void;
  busy: boolean;
}) {
  const t = useText();
  const [name, setName] = useState(group?.name ?? '');
  const [date, setDate] = useState(group?.targetDate?.slice(0, 10) ?? '');
  return (
    <form
      className="stack"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim() || busy) return;
        save({ name: name.trim(), targetDate: date || null });
      }}
    >
      <label>
        {t('班级名称', 'Class name')}
        <input
          required
          value={name}
          maxLength={80}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('例如，周三班', 'e.g. Wednesday group')}
        />
      </label>
      <label>
        {t('目标日期（选填）', 'Target date (optional)')}
        <input
          type="date"
          value={date}
          onChange={(e) => setDate(e.target.value)}
        />
      </label>
      <div className="actions">
        <button disabled={!name.trim() || busy} className="primary">
          {group ? t('保存班级', 'Save class') : t('创建班级', 'Create class')}
        </button>
        {cancel && (
          <button type="button" onClick={cancel}>
            {t('取消', 'Cancel')}
          </button>
        )}
      </div>
    </form>
  );
}
export default function Roster({
  path,
  report,
  http,
  run,
  busy,
  restricted,
}: Props) {
  const t = useText();
  const [edit, setEdit] = useState<string>();
  const [email, setEmail] = useState('');
  const [groupId, setGroupId] = useState('');
  const [filter, setFilter] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const selected = report.groups.find((g) => g.id === edit);
  const rows = report.roster.filter(
    (m) =>
      (!filter || (m.groupId ?? 'ungrouped') === filter) &&
      [m.displayName, m.email, m.code]
        .join(' ')
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  );
  const options = report.groups.map((g) => (
    <option key={g.id} value={g.id}>
      {g.name}
    </option>
  ));
  const members = path + '/students';
  const groups = path + '/groups';
  const index = Math.min(page, Math.max(0, Math.ceil(rows.length / 12) - 1));
  return (
    <div className="stack major">
      <div className="management-grid">
        <section className="panel stack">
          <h2>
            {selected
              ? t('修改班级', 'Edit class')
              : t('新建班级', 'New class')}
          </h2>
          <GroupForm
            key={selected?.id ?? 'new-' + report.groups.length}
            group={selected}
            busy={busy}
            cancel={selected ? () => setEdit(undefined) : undefined}
            save={(values) =>
              run(async () => {
                await http(
                  selected ? groups + '/' + selected.id : groups,
                  selected ? 'PATCH' : 'POST',
                  values,
                );
                setEdit(undefined);
              })
            }
          />
          <div className="stack compact">
            {report.groups.map((g) => (
              <div className="roster-row" key={g.id}>
                <div className="fill">
                  <b>{g.name}</b>
                  <small>
                    {g._count.members} {t('人', 'members')}
                    {g.targetDate ? ' · ' + g.targetDate.slice(0, 10) : ''}
                  </small>
                </div>
                <button disabled={busy} onClick={() => setEdit(g.id)}>
                  {t('编辑', 'Edit')}
                </button>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => {
                    if (
                      !window.confirm(
                        t(
                          '删除班级后，学生会保留在课程名单中，成绩不变。继续吗？',
                          'Delete this class and keep students on the course roster with their grades?',
                        ),
                      )
                    )
                      return;
                    run(async () => {
                      await http(groups + '/' + g.id, 'DELETE');
                      setFilter('');
                      setEdit(undefined);
                      setGroupId('');
                    });
                  }}
                >
                  {t('删除班级', 'Delete class')}
                </button>
              </div>
            ))}
          </div>
        </section>
        <section className="panel stack">
          <h2>{t('添加学生', 'Enroll a student')}</h2>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await http(members, 'POST', {
                  email: email.trim(),
                  groupId: groupId || undefined,
                });
                setEmail('');
                setFilter('');
                setSearch('');
                setPage(0);
              });
            }}
          >
            <label>
              {t('学生注册邮箱', 'Registered student email')}
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="student@example.com"
              />
            </label>
            <label>
              {t('加入班级', 'Assign class')}
              <select
                value={groupId}
                onChange={(e) => setGroupId(e.target.value)}
              >
                <option value="">
                  {t('暂不分配或保持原班级', 'No change')}
                </option>
                {options}
              </select>
            </label>
            <div>
              <button className="primary" disabled={busy || !email.trim()}>
                <Icon name="plus" size={15} />
                {t('加入名单', 'Enroll')}
              </button>
            </div>
          </form>
          <div className="callout">
            <b>
              {restricted
                ? t('仅名单可见', 'Enrollment required')
                : t('所有学生可见', 'Open access')}
            </b>
            <p>
              {restricted
                ? t(
                    '课程发布后，只有名单中的学生能查看和作答。',
                    'After publication, only enrolled students can view and answer.',
                  )
                : t(
                    '发布后，未加入名单的学生也能学习。可在课程设置中限制范围。',
                    'When published, all students can study. Restrict access in settings.',
                  )}
            </p>
          </div>
        </section>
      </div>
      <section className="panel stack">
        <div className="actions spread">
          <h2>
            {t('课程名单', 'Course roster')} · {report.roster.length}
          </h2>
          <div className="actions narrow">
            <Search
              value={search}
              onChange={(v) => {
                setSearch(v);
                setPage(0);
              }}
              placeholder={t('搜索姓名或邮箱', 'Search name or email')}
            />
            <select
              aria-label={t('名单筛选', 'Roster filter')}
              value={filter}
              onChange={(e) => {
                setFilter(e.target.value);
                setPage(0);
              }}
            >
              <option value="">{t('全部班级', 'All classes')}</option>
              <option value="ungrouped">{t('未分班', 'Ungrouped')}</option>
              {options}
            </select>
          </div>
        </div>
        <small>
          {t(
            '开启编辑权限后，学生可协作修改官方树结构和内容。出题与发布仍由教师管理。',
            'Editors may change the official graph and lesson text. The teacher manages assessments and publication.',
          )}
        </small>
        {rows.length ? (
          rows.slice(index * 12, index * 12 + 12).map((m) => {
            const url = members + '/' + m.studentUserId;
            return (
              <div className="roster-row person" key={m.studentUserId}>
                <div className="fill">
                  <b>{m.displayName}</b>
                  <small>
                    {m.code} · {m.email}
                  </small>
                  <details key={m.rosterName ?? ''}>
                    <summary>{t('课程内姓名', 'Name in this course')}</summary>
                    <form
                      className="stack compact"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const name = String(
                          new FormData(e.currentTarget).get('name') ?? '',
                        );
                        run(async () => {
                          await http(url + '/name', 'PATCH', {
                            name,
                            expected: m.rosterName,
                          });
                        });
                      }}
                    >
                      <label>
                        {t(
                          '留空使用账号名称',
                          'Leave blank for the account name',
                        )}
                        <input
                          name="name"
                          disabled={busy}
                          maxLength={80}
                          defaultValue={m.rosterName ?? ''}
                        />
                      </label>
                      <button type="submit" disabled={busy}>
                        {t('保存姓名', 'Save name')}
                      </button>
                    </form>
                  </details>
                </div>
                <select
                  aria-label={t('调整班级', 'Move class') + ' ' + m.displayName}
                  disabled={busy}
                  value={m.groupId ?? ''}
                  onChange={(e) => {
                    const id = e.target.value;
                    run(async () => {
                      await http(url + '/group', 'PATCH', {
                        groupId: id || null,
                      });
                    });
                  }}
                >
                  <option value="">{t('未分班', 'Ungrouped')}</option>
                  {options}
                </select>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={m.canEditOfficialTree}
                    disabled={busy}
                    onChange={(e) => {
                      const enabled = e.target.checked;
                      run(async () => {
                        await http(url + '/official-edit', 'PATCH', {
                          canEditOfficialTree: enabled,
                        });
                      });
                    }}
                  />
                  {t('可编辑官方树', 'Can edit tree')}
                </label>
                <button
                  className="danger"
                  disabled={busy}
                  onClick={() => {
                    if (
                      window.confirm(
                        t(
                          '移出名单并取消编辑权？已保存的成绩会保留。',
                          'Remove enrollment and editing access? Grades will be kept.',
                        ),
                      )
                    )
                      run(async () => {
                        await http(url, 'DELETE');
                      });
                  }}
                >
                  {t('移出名单', 'Remove')}
                </button>
              </div>
            );
          })
        ) : (
          <Empty title={t('名单中没有匹配的学生', 'No matching students')} />
        )}
        <Pages
          current={index}
          count={rows.length}
          size={12}
          onChange={setPage}
        />
      </section>
    </div>
  );
}
