import { PrismaPg } from '@prisma/adapter-pg';
import type {
  SqlDriverAdapterFactory,
  Transaction,
} from '@prisma/driver-adapter-utils';
import type { Pool, PoolConfig } from 'pg';

// Prisma can dispatch sibling relation reads concurrently inside one
// transaction. pg needs a single in-flight command per checked-out connection.
// Queue only that transaction, never independent requests or other pool clients.
export function sequential(tx: Transaction): Transaction {
  let tail = Promise.resolve();
  function run<T>(job: () => Promise<T>) {
    const result = tail.then(job);
    // The caller still receives the original rejection. Rollback (or rollback
    // to a savepoint) must be able to run after a rejected command.
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  const queued: Transaction = {
    provider: tx.provider,
    adapterName: tx.adapterName,
    options: tx.options,
    queryRaw: (query) => run(() => tx.queryRaw(query)),
    executeRaw: (query) => run(() => tx.executeRaw(query)),
    commit: () => run(() => tx.commit()),
    rollback: () => run(() => tx.rollback()),
  };
  if (tx.createSavepoint)
    queued.createSavepoint = (key) => run(() => tx.createSavepoint!(key));
  if (tx.rollbackToSavepoint)
    queued.rollbackToSavepoint = (key) =>
      run(() => tx.rollbackToSavepoint!(key));
  if (tx.releaseSavepoint)
    queued.releaseSavepoint = (key) => run(() => tx.releaseSavepoint!(key));
  return queued;
}

export function pgAdapter(
  pool: Pool | PoolConfig,
  schema?: string,
): SqlDriverAdapterFactory {
  const pg = new PrismaPg(pool, schema ? { schema } : undefined);
  return {
    adapterName: pg.adapterName,
    provider: pg.provider,
    async connect() {
      const conn = await pg.connect();
      return {
        adapterName: conn.adapterName,
        provider: conn.provider,
        queryRaw: (query) => conn.queryRaw(query),
        executeRaw: (query) => conn.executeRaw(query),
        executeScript: (sql) => conn.executeScript(sql),
        getConnectionInfo: () => conn.getConnectionInfo(),
        dispose: () => conn.dispose(),
        async startTransaction(isolation) {
          return sequential(await conn.startTransaction(isolation));
        },
      };
    },
  };
}
