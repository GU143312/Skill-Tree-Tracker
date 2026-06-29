const fs = require('node:fs/promises');
const path = require('node:path');
const Y = require('yjs');
const { HocuspocusProvider } = require('@hocuspocus/provider');

const mode = (process.argv[2] || 'write').trim().toLowerCase();
const treeId = (process.argv[3] || process.env.TREE_ID || 'persistence-smoke').trim();
const wsUrl = (process.env.WS_URL || 'ws://localhost:3002').trim();
const documentName = treeId.startsWith('tree:') ? treeId : `tree:${treeId}`;
const stateFile =
  process.env.YJS_STATE_FILE || path.join(__dirname, '.yjs-persistence-state.json');

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForSynced(provider, timeoutMs = 15000) {
  if (provider.isSynced) {
    return;
  }

  await new Promise((resolve, reject) => {
    const cleanup = () => {
      clearTimeout(timeout);
      provider.off('synced', handleSynced);
      provider.off('status', handleConnected);
    };

    const timeout = setTimeout(() => {
      cleanup();
      reject(new Error(`Timeout waiting for provider sync (${timeoutMs}ms)`));
    }, timeoutMs);

    const handleSynced = () => {
      cleanup();
      resolve();
    };

    const handleConnected = async (event) => {
      if (event?.status !== 'connected') {
        return;
      }

      await sleep(100);
      if (provider.isSynced) {
        cleanup();
        resolve();
      }
    };

    provider.on('synced', handleSynced);
    provider.on('status', handleConnected);
  });
}

async function waitForSnapshot(sharedFlow, timeoutMs = 15000) {
  const start = Date.now();

  while (Date.now() - start < timeoutMs) {
    const snapshot = sharedFlow.get('snapshot');

    if (typeof snapshot === 'string') {
      return snapshot;
    }

    await sleep(300);
  }

  throw new Error(`Timeout waiting for snapshot key (${timeoutMs}ms)`);
}

function buildTestSnapshot() {
  const marker = `persistence-marker-${Date.now()}`;

  return {
    marker,
    snapshot: JSON.stringify({
      nodes: [
        {
          id: 'persist-node-1',
          type: 'skillNode',
          position: { x: 120, y: 120 },
          data: {
            label: 'Persistence Smoke Node',
            subtitle: 'Restart Validation',
            description: marker,
            status: 'available',
          },
        },
      ],
      edges: [],
    }),
  };
}

async function writeMode(sharedFlow) {
  const { marker, snapshot } = buildTestSnapshot();

  sharedFlow.doc?.transact(() => {
    sharedFlow.set('snapshot', snapshot);
  }, 'persistence-test-script');

  await sleep(1200);

  await fs.writeFile(
    stateFile,
    JSON.stringify(
      {
        documentName,
        marker,
        snapshot,
        updatedAt: new Date().toISOString(),
      },
      null,
      2,
    ),
    'utf8',
  );

  console.log(`WRITE_OK document=${documentName}`);
  console.log(`WRITE_MARKER ${marker}`);
  console.log(`WRITE_BYTES ${Buffer.byteLength(snapshot, 'utf8')}`);
  console.log(`STATE_FILE ${stateFile}`);
}

async function readMode(sharedFlow) {
  const expectedRaw = await fs.readFile(stateFile, 'utf8');
  const expected = JSON.parse(expectedRaw);

  const actualSnapshot = await waitForSnapshot(sharedFlow);

  if (expected.documentName !== documentName) {
    throw new Error(
      `READ_FAIL expected document ${expected.documentName} but got ${documentName}`,
    );
  }

  if (actualSnapshot !== expected.snapshot) {
    throw new Error(
      `READ_FAIL snapshot mismatch (expectedBytes=${Buffer.byteLength(expected.snapshot, 'utf8')}, actualBytes=${Buffer.byteLength(actualSnapshot, 'utf8')})`,
    );
  }

  console.log(`READ_OK document=${documentName}`);
  console.log(`READ_MARKER ${expected.marker}`);
  console.log(`READ_BYTES ${Buffer.byteLength(actualSnapshot, 'utf8')}`);
}

async function run() {
  if (!['write', 'read'].includes(mode)) {
    throw new Error('Usage: node scripts/test-yjs-persistence.js <write|read> [treeId]');
  }

  const doc = new Y.Doc();
  const provider = new HocuspocusProvider({
    url: wsUrl,
    name: documentName,
    document: doc,
  });

  provider.on('status', (event) => {
    if (event?.status) {
      console.log(`STATUS ${event.status}`);
    }
  });

  try {
    await waitForSynced(provider);
    await sleep(500);

    const sharedFlow = doc.getMap('skill-tree');

    if (mode === 'write') {
      await writeMode(sharedFlow);
      return;
    }

    await readMode(sharedFlow);
  } finally {
    provider.destroy();
    doc.destroy();
  }
}

run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
