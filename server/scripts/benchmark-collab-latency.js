const { performance } = require('node:perf_hooks');
const Y = require('yjs');
const { HocuspocusProvider } = require('@hocuspocus/provider');

const wsUrl = (process.env.WS_URL || 'ws://localhost:3002').trim();
const rounds = Number(process.env.ROUNDS || 30);
const maxLatencyMs = Number(process.env.MAX_LATENCY_MS || 200);
const treeId = (process.env.TREE_ID || 'latency-benchmark').trim();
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

function calcPercentile(sortedSamples, percentile) {
  if (sortedSamples.length === 0) return 0;
  const index = Math.min(
    sortedSamples.length - 1,
    Math.max(0, Math.ceil((percentile / 100) * sortedSamples.length) - 1),
  );
  return sortedSamples[index];
}

async function run() {
  if (!Number.isFinite(rounds) || rounds <= 0) {
    throw new Error('ROUNDS must be a positive integer.');
  }

  const publisherDoc = new Y.Doc();
  const observerDoc = new Y.Doc();
  const publisher = new HocuspocusProvider({
    url: wsUrl,
    name: documentName,
    document: publisherDoc,
  });
  const observer = new HocuspocusProvider({
    url: wsUrl,
    name: documentName,
    document: observerDoc,
  });

  try {
    await Promise.all([waitForConnected(publisher), waitForConnected(observer)]);
    await sleep(300);

    const publisherMap = publisherDoc.getMap('latency-benchmark');
    const observerMap = observerDoc.getMap('latency-benchmark');
    const latencies = [];

    for (let seq = 1; seq <= rounds; seq += 1) {
      const startedAt = performance.now();

      const latency = await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => {
          observerMap.unobserveDeep(onObserverUpdate);
          reject(new Error(`Timeout waiting for seq=${seq}`));
        }, 5000);

        const onObserverUpdate = () => {
          const current = observerMap.get('ping');
          if (!current || typeof current !== 'string') return;

          try {
            const parsed = JSON.parse(current);
            if (parsed.seq !== seq) return;
          } catch {
            return;
          }

          clearTimeout(timeout);
          observerMap.unobserveDeep(onObserverUpdate);
          resolve(performance.now() - startedAt);
        };

        observerMap.observeDeep(onObserverUpdate);
        publisherMap.set(
          'ping',
          JSON.stringify({
            seq,
            sentAt: Date.now(),
          }),
        );
      });

      latencies.push(latency);
      await sleep(20);
    }

    const sorted = [...latencies].sort((a, b) => a - b);
    const p50 = calcPercentile(sorted, 50);
    const p95 = calcPercentile(sorted, 95);
    const max = sorted[sorted.length - 1];
    const min = sorted[0];
    const avg = sorted.reduce((sum, value) => sum + value, 0) / sorted.length;

    console.log(`LATENCY_DOCUMENT ${documentName}`);
    console.log(`LATENCY_ROUNDS ${rounds}`);
    console.log(
      `LATENCY_SUMMARY min=${min.toFixed(2)} avg=${avg.toFixed(2)} p50=${p50.toFixed(2)} p95=${p95.toFixed(2)} max=${max.toFixed(2)}`,
    );
    console.log(`LATENCY_THRESHOLD max_p95=${maxLatencyMs}`);

    if (p95 > maxLatencyMs) {
      throw new Error(
        `LATENCY_FAIL p95=${p95.toFixed(2)} exceeded threshold=${maxLatencyMs}`,
      );
    }

    console.log('LATENCY_PASS');
  } finally {
    publisher.destroy();
    observer.destroy();
    publisherDoc.destroy();
    observerDoc.destroy();
  }
}

run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
