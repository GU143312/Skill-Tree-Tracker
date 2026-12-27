const net = require('node:net');
const fs = require('node:fs/promises');
const os = require('node:os');
const { spawn } = require('node:child_process');
const path = require('node:path');

const serverDir = path.resolve(__dirname, '..');
const wsHost = (process.env.SUITE_WS_HOST || '127.0.0.1').trim();
const baseHttpPort = Number(process.env.SUITE_HTTP_PORT || 3301);
const collabPath = (process.env.SUITE_COLLAB_PATH || '/collab').trim();
const startupTimeoutMs = Number(process.env.STARTUP_TIMEOUT_MS || 30000);
const reuseExistingWs = process.env.REUSE_EXISTING_WS === 'true';

const realtimeChecks = [
  { script: 'test:collab:latency', label: 'latency' },
  { script: 'test:collab:conflict', label: 'conflict' },
  { script: 'test:collab:offline-reconnect', label: 'offline-reconnect' },
];
const isWindows = process.platform === 'win32';
const npmCommand = isWindows ? process.env.ComSpec || 'cmd.exe' : 'npm';
const npmArgsPrefix = isWindows ? ['/d', '/s', '/c', 'npm'] : [];
const supportsProcessGroups = !isWindows;
const useShell = false;

function npmArgs(args) {
  return [...npmArgsPrefix, ...args];
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildWsUrl(port) {
  const normalizedPath = collabPath.startsWith('/')
    ? collabPath
    : `/${collabPath}`;
  return `ws://${wsHost}:${port}${normalizedPath}`;
}

function canConnect(host, port) {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    const done = (result) => {
      socket.removeAllListeners();
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(1000);
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
    socket.once('timeout', () => done(false));
  });
}

function canBindPort(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    const done = (result) => {
      server.removeAllListeners();
      if (!server.listening) {
        resolve(result);
        return;
      }
      server.close(() => resolve(result));
    };

    server.once('error', () => done(false));
    server.once('listening', () => done(true));
    server.listen({ port });
  });
}

async function waitForPort(host, port, timeoutMs) {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (await canConnect(host, port)) {
      return true;
    }
    await wait(400);
  }
  return false;
}

async function findFreePort(
  startPort,
  excludedPorts = new Set(),
  attempts = 40,
) {
  for (let offset = 0; offset < attempts; offset += 1) {
    const candidatePort = startPort + offset;
    if (excludedPorts.has(candidatePort)) {
      continue;
    }
    if (await canBindPort(candidatePort)) {
      return candidatePort;
    }
  }

  throw new Error(
    `COLLAB_SUITE_FAIL could not find free port near ${startPort} after ${attempts} attempts`,
  );
}

function runNpmScript(scriptName, envOverrides = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(npmCommand, npmArgs(['run', scriptName]), {
      cwd: serverDir,
      stdio: 'inherit',
      env: {
        ...process.env,
        ...envOverrides,
      },
      shell: useShell,
    });

    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`${scriptName} exited with code ${code ?? -1}`));
    });

    child.on('error', (error) => {
      reject(error);
    });
  });
}

function startServer(envOverrides = {}) {
  const child = spawn(npmCommand, npmArgs(['run', 'start']), {
    cwd: serverDir,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: {
      ...process.env,
      ...envOverrides,
    },
    detached: supportsProcessGroups,
    shell: useShell,
  });

  child.stdout.on('data', (chunk) => {
    process.stdout.write(`[server] ${chunk}`);
  });
  child.stderr.on('data', (chunk) => {
    process.stderr.write(`[server] ${chunk}`);
  });

  return child;
}

function killWindowsProcessTree(pid) {
  return new Promise((resolve) => {
    const killer = spawn('taskkill', ['/pid', String(pid), '/T', '/F'], {
      stdio: 'ignore',
    });

    killer.on('exit', () => resolve());
    killer.on('error', () => resolve());
  });
}

async function waitForProcessExit(child, timeoutMs = 5000) {
  if (!child || child.exitCode !== null) return true;

  return new Promise((resolve) => {
    const timeout = setTimeout(() => {
      child.off('exit', handleExit);
      resolve(false);
    }, timeoutMs);

    const handleExit = () => {
      clearTimeout(timeout);
      resolve(true);
    };

    child.once('exit', handleExit);
  });
}

async function stopServer(child) {
  if (!child || child.exitCode !== null) return;
  try {
    if (supportsProcessGroups) {
      process.kill(-child.pid, 'SIGTERM');
    } else {
      await killWindowsProcessTree(child.pid);
    }
  } catch {
    child.kill('SIGTERM');
  }

  const stopped = await waitForProcessExit(child, 5000);
  if (!stopped && child.exitCode === null) {
    try {
      if (supportsProcessGroups) {
        process.kill(-child.pid, 'SIGKILL');
      } else {
        await killWindowsProcessTree(child.pid);
      }
    } catch {
      child.kill('SIGKILL');
    }
    await waitForProcessExit(child, 3000);
  }
}

async function startIsolatedServer({ httpPort, wsUrl }) {
  const target = process.env.TEST_DATABASE_URL;
  if (!target)
    throw new Error(
      'Set TEST_DATABASE_URL to a disposable collaboration database.',
    );
  const child = startServer({
    DATABASE_URL: target,
    ENABLE_DEMO_SEED: 'false',
    GEMINI_API_KEY: '',
    ANTHROPIC_API_KEY: '',
    PORT: String(httpPort),
    HOST: '127.0.0.1',
    COLLAB_TEST_MODE: 'true',
    DISABLE_HOCUSPOCUS: 'false',
    NODE_ENV: 'test',
  });

  const ready = await waitForPort(wsHost, httpPort, startupTimeoutMs);
  if (!ready) {
    await stopServer(child);
    throw new Error(
      `COLLAB_SUITE_FAIL backend did not expose ${wsUrl} within ${startupTimeoutMs}ms`,
    );
  }

  console.log(`COLLAB_SUITE backend ready on ${wsUrl}`);
  return child;
}

async function run() {
  let ownedServer = null;
  let wsUrl = (process.env.WS_URL || '').trim();
  let suiteHttpPort = null;
  const suiteRunId = `${Date.now()}-${process.pid}`;

  if (reuseExistingWs) {
    if (!wsUrl) {
      wsUrl = buildWsUrl(baseHttpPort);
    }

    const targetPort = Number(new URL(wsUrl).port || baseHttpPort);
    const online = await canConnect(wsHost, targetPort);
    if (!online) {
      throw new Error(
        `COLLAB_SUITE_FAIL REUSE_EXISTING_WS=true but ${wsUrl} is unreachable`,
      );
    }
    console.log(`COLLAB_SUITE reusing existing ${wsUrl}`);
  } else {
    suiteHttpPort = await findFreePort(baseHttpPort);
    wsUrl = buildWsUrl(suiteHttpPort);

    console.log(
      `COLLAB_SUITE starting isolated backend on HTTP ${suiteHttpPort} / WS ${wsUrl}`,
    );
    ownedServer = await startIsolatedServer({
      httpPort: suiteHttpPort,
      wsUrl,
    });
  }

  try {
    for (const check of realtimeChecks) {
      console.log(`COLLAB_SUITE running ${check.label} check`);
      await runNpmScript(check.script, {
        WS_URL: wsUrl,
        TREE_ID: `${check.label}-${suiteRunId}`,
      });
    }

    if (reuseExistingWs) {
      console.log(
        'COLLAB_SUITE skipping persistence-restart check while reusing an external backend',
      );
    } else {
      const treeId = `persistence-restart-${suiteRunId}`;
      const stateFile = path.join(os.tmpdir(), `${treeId}.json`);
      const persistenceEnv = {
        WS_URL: wsUrl,
        TREE_ID: treeId,
        YJS_STATE_FILE: stateFile,
      };

      try {
        console.log('COLLAB_SUITE running persistence-restart write check');
        await runNpmScript('test:yjs:write', persistenceEnv);

        console.log(
          'COLLAB_SUITE restarting backend for persistence-read check',
        );
        await stopServer(ownedServer);
        ownedServer = null;
        ownedServer = await startIsolatedServer({
          httpPort: suiteHttpPort,
          wsUrl,
        });

        console.log('COLLAB_SUITE running persistence-restart read check');
        await runNpmScript('test:yjs:read', persistenceEnv);
      } finally {
        await fs.rm(stateFile, { force: true });
      }
    }

    console.log('COLLAB_SUITE_PASS');
  } finally {
    await stopServer(ownedServer);
  }
}

run().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(message);
  process.exit(1);
});
