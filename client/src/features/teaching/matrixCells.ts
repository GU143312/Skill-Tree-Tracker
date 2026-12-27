import type { Report, Person, Unit } from './types';
type Translator = (zh: string, en: string) => string;

export function cells(report: Report, t: Translator) {
  const classes = [
    ...report.groups.map((g) => ({ id: g.id, name: g.name })),
    { id: 'ungrouped', name: t('未分班', 'Ungrouped') },
  ];
  const rows = report.students.map((s) => ({
    student: s,
    group: s.groupId ?? 'ungrouped',
    done: new Set(s.completedIds),
    attempted: new Set(s.attemptedIds),
    carried: new Set(s.carriedIds),
    self: new Set(s.selfIds),
  }));
  return classes
    .filter((c) => !report.groupId || c.id === report.groupId)
    .map((group) => {
      const cohort = rows.filter((v) => v.group === group.id);
      const items = report.nodes.map((unit) => {
        const done: Person[] = [],
          tried: Person[] = [],
          idle: Person[] = [],
          carried: Person[] = [],
          self: Person[] = [];
        for (const p of cohort) {
          if (p.done.has(unit.id)) {
            done.push(p.student);
            if (p.carried.has(unit.id)) carried.push(p.student);
            if (p.self.has(unit.id)) self.push(p.student);
          } else if (p.attempted.has(unit.id)) tried.push(p.student);
          else idle.push(p.student);
        }
        const total = cohort.length;
        const rate = done.length || tried.length ? done.length / total : null;
        return { unit, group, total, done, tried, idle, carried, self, rate };
      });
      return { group, items };
    });
}
export type Cell = ReturnType<typeof cells>[number]['items'][number];
export function missing(p: Person, unit: Unit) {
  return (unit.requires ?? []).filter(
    (l) => !(p.allCompletedIds ?? p.completedIds).includes(l.id),
  );
}
