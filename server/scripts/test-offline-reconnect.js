const Y = require('yjs');
const { HocuspocusProvider } = require('@hocuspocus/provider');

const wsUrl = (process.env.WS_URL || 'ws://localhost:3002').trim();
const treeId = (process.env.TREE_ID || 'offline-reconnect-check').trim();
const documentName = treeId.startsWith('tree:') ? treeId : `tree:${treeId}`;
const reconnectTimeoutMs = Number(process.env.RECONNECT_TIMEOUT_MS || 15000);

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

async function run() {
  const onlineDoc = new Y.Doc();
  const offlineDoc = new Y.Doc();

  const onlineProvider = new HocuspocusProvider({
    url: wsUrl,
    name: documentName,
    document: onlineDoc,
  });

  let offlineProvider = new HocuspocusProvider({
    url: wsUrl,
    name: documentName,
    document: offlineDoc,
  });

  try {
    await Promise.all([
      waitForConnected(onlineProvider),
      waitForConnected(offlineProvider),
    ]);
    await sleep(300);

    const onlineMap = onlineDoc.getMap('offline-reconnect-check');
    const offlineMap = offlineDoc.getMap('offline-reconnect-check');
    const marker = `offline-marker-${Date.now()}`;

    onlineMap.set(
      'baseline',
      JSON.stringify({
        type: 'baseline',
        marker,
      }),
    );
    await sleep(300);

    // Simulate temporary offline session by destroying provider but keeping local Y.Doc.
    offlineProvider.destroy();
    offlineMap.set(
      'offlineChange',
      JSON.stringify({
        type: 'offline-change',
        marker,
      }),
    );

    offlineProvider = new HocuspocusProvider({
      url: wsUrl,
      name: documentName,
      document: offlineDoc,
    });
    await waitForConnected(offlineProvider);

    const synced = await new Promise((resolve) => {
      const start = Date.now();
      const interval = setInterval(() => {
        const value = onlineMap.get('offlineChange');
        if (typeof value === 'string' && value.includes(marker)) {
          clearInterval(interval);
          resolve(true);
          return;
        }

        if (Date.now() - start > reconnectTimeoutMs) {
          clearInterval(interval);
          resolve(false);
        }
      }, 200);
    });

    if (!synced) {
      throw new Error(
        `OFFLINE_RECONNECT_FAIL offline update was not observed within ${reconnectTimeoutMs}ms`,
      );
    }

    console.log(`OFFLINE_RECONNECT_DOCUMENT ${documentName}`);
    console.log(`OFFLINE_RECONNECT_MARKER ${marker}`);
    console.log('OFFLINE_RECONNECT_PASS');
  } finally {
    offlineProvider.destroy();
    onlineProvider.destroy();
    offlineDoc.destroy();
    onlineDoc.destroy();
  }
}

run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
