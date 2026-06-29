const Y = require('yjs');
const { HocuspocusProvider } = require('@hocuspocus/provider');

const wsUrl = (process.env.WS_URL || 'ws://localhost:3002').trim();
const rounds = Number(process.env.ROUNDS || 20);
const treeId = (process.env.TREE_ID || 'conflict-check').trim();
const documentName = treeId.startsWith('tree:') ? treeId : `tree:${treeId}`;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForConnected(provider, timeoutMs = 15000) {
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timeout waiting for provider connection (${timeoutMs}ms)`));
    }, timeoutMs);

    const handler = (event) => {
      if (event?.status !== 'connected') return;
      clearTimeout(timeout);
      provider.off('status', handler);
      resolve();
    };

    provider.on('status', handler);
  });
}

function stableStringify(value) {
  return JSON.stringify(value, Object.keys(value).sort());
}

async function run() {
  if (!Number.isFinite(rounds) || rounds <= 0) {
    throw new Error('ROUNDS must be a positive integer.');
  }

  const docA = new Y.Doc();
  const docB = new Y.Doc();

  const providerA = new HocuspocusProvider({
    url: wsUrl,
    name: documentName,
    document: docA,
  });
  const providerB = new HocuspocusProvider({
    url: wsUrl,
    name: documentName,
    document: docB,
  });

  try {
    await Promise.all([waitForConnected(providerA), waitForConnected(providerB)]);
    await sleep(300);

    const mapA = docA.getMap('conflict-check');
    const mapB = docB.getMap('conflict-check');

    for (let seq = 1; seq <= rounds; seq += 1) {
      await Promise.all([
        Promise.resolve().then(() => {
          mapA.set(
            'shared',
            JSON.stringify({
              writer: 'A',
              seq,
              value: `A-${seq}`,
            }),
          );
        }),
        Promise.resolve().then(() => {
          mapB.set(
            'shared',
            JSON.stringify({
              writer: 'B',
              seq,
              value: `B-${seq}`,
            }),
          );
        }),
      ]);
    }

    await sleep(1200);

    const stateA = mapA.toJSON();
    const stateB = mapB.toJSON();

    if (stableStringify(stateA) !== stableStringify(stateB)) {
      throw new Error('CONFLICT_FAIL state mismatch after concurrent writes');
    }

    console.log(`CONFLICT_DOCUMENT ${documentName}`);
    console.log(`CONFLICT_ROUNDS ${rounds}`);
    console.log(`CONFLICT_FINAL ${JSON.stringify(stateA)}`);
    console.log('CONFLICT_PASS');
  } finally {
    providerA.destroy();
    providerB.destroy();
    docA.destroy();
    docB.destroy();
  }
}

run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
