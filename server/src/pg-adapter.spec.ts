import type { Transaction } from '@prisma/driver-adapter-utils';
import { sequential } from './pg-adapter';
function connection(events: string[]) {
  const tx: Transaction = {
    provider: 'postgres',
    adapterName: 'test',
    options: { usePhantomQuery: false },
    queryRaw: async ({ sql }) => {
      events.push('begin ' + sql);
      await Promise.resolve();
      events.push('end ' + sql);
      return { columnNames: [], columnTypes: [], rows: [] };
    },
    executeRaw: ({ sql }) => {
      events.push(sql);
      return sql === 'bad'
        ? Promise.reject(new Error('invalid'))
        : Promise.resolve(1);
    },
    rollback: () => {
      events.push('rollback');
      return Promise.resolve();
    },
    commit: () => {
      events.push('commit');
      return Promise.resolve();
    },
    createSavepoint: (name) => {
      events.push('save ' + name);
      return Promise.resolve();
    },
    rollbackToSavepoint: (name) => {
      events.push('reset ' + name);
      return Promise.resolve();
    },
    releaseSavepoint: (name) => {
      events.push('release ' + name);
      return Promise.resolve();
    },
  };
  return sequential(tx);
}
const query = (sql: string) => ({ sql, args: [], argTypes: [] });
it('orders commands within a transaction and keeps independent connections parallel', async () => {
  const events: string[] = [];
  const a = connection(events),
    b = connection(events);
  await Promise.all([
    a.queryRaw(query('one')),
    a.queryRaw(query('two')),
    a.commit(),
    b.executeRaw(query('other')),
  ]);
  expect(events).toEqual([
    'begin one',
    'other',
    'end one',
    'begin two',
    'end two',
    'commit',
  ]);
});
it('preserves errors, savepoints and rollback order', async () => {
  const events: string[] = [];
  const t = connection(events);
  await t.createSavepoint?.('a');
  const bad = t.executeRaw(query('bad'));
  const reverted = t.rollbackToSavepoint?.('a');
  await expect(bad).rejects.toThrow('invalid');
  await reverted;
  await t.releaseSavepoint?.('a');
  await t.rollback();
  expect(events).toEqual(['save a', 'bad', 'reset a', 'release a', 'rollback']);
});
