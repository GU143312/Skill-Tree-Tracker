// The tests write synthetic accounts and courses. Require an explicit local test
// database. Never inherit the developer's normal database or AI configuration.
const { chromium } = require('playwright-core');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const net = require('node:net');
const { setTimeout: pause } = require('node:timers/promises');
const { pathToFileURL } = require('node:url');

const base = path.resolve(__dirname, '../..');
const client = path.join(base, 'client');
const server = path.join(base, 'server');
const host = '127.0.0.1';

async function port() {
  const tcp = net.createServer();
  tcp.listen(0, host);
  await once(tcp, 'listening');
  const value = tcp.address().port;
  await new Promise((resolve) => tcp.close(resolve));
  return value;
}

async function main() {
  const db = process.env.TEST_DATABASE_URL;
  assert(
    db && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(db).hostname),
    'Set TEST_DATABASE_URL to a disposable local PostgreSQL database with migrations applied',
  );
  const apiPort = await port();
  const api = 'http://' + host + ':' + apiPort;
  const frontendPort = await port();
  const origin = 'http://' + host + ':' + frontendPort;
  const scratch = path.join(base, 'node_modules/.cache/browser-test');
  process.env.NODE_ENV = 'production';
  const vite = await import(
    pathToFileURL(require.resolve('vite', { paths: [client] }))
  );
  process.env.VITE_API_BASE_URL = api;
  process.env.VITE_HOCUSPOCUS_URL = 'ws://' + host + ':' + apiPort + '/collab';
  const config = {
    root: client,
    logLevel: 'error',
    build: { outDir: scratch, emptyOutDir: true },
  };
  process.chdir(client);
  await vite.build(config);

  const ui = await vite.preview({
    ...config,
    preview: { host, port: frontendPort, strictPort: true },
  });
  let child, browser;
  const pages = [];
  const errors = [];
  const start = async () => {
    child = spawn(process.execPath, ['dist/src/main.js'], {
      cwd: server,
      windowsHide: true,
      env: {
        ...process.env,
        HOST: host,
        PORT: String(apiPort),
        JWT_SECRET: secret,
        NODE_ENV: 'test',
        DATABASE_URL: db,
        GEMINI_API_KEY: '',
        ANTHROPIC_API_KEY: '',
        ENABLE_DEMO_SEED: 'false',
        COLLAB_TEST_MODE: 'false',
        DISABLE_HOCUSPOCUS: 'false',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let ready = false;
    child.stdout.on('data', (s) => {
      if (String(s).includes(apiPort + '/collab')) ready = true;
    });
    child.stderr.resume();
    for (let i = 0; i < 120 && !ready && child.exitCode === null; i++)
      await pause(150);
    assert(
      ready && child.exitCode === null,
      'Build the server and check its database connection',
    );
  };
  const secret = randomUUID();
  const stop = async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
  };
  const request = async (uri, data, who, method = data ? 'POST' : 'GET') => {
    const res = await fetch(api + uri, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(who ? { Authorization: 'Bearer ' + who.accessToken } : {}),
      },
      body: JSON.stringify(data),
    });
    assert(res.ok, uri + ' ' + res.status);
    return res.json();
  };
  const register = (role) =>
    request('/auth/register', {
      role,
      email: randomUUID() + '@example.test',
      displayName: 'Test' + randomUUID().slice(0, 8),
      password: randomUUID(),
    });
  const enter = async (
    auth,
    { shareContext = false, ...options } = {},
    sibling,
  ) => {
    const settings = {
      locale: options.locale || 'zh-CN',
      viewport: options.viewport || { width: 1600, height: 1000 },
      storageState: {
        cookies: [],
        origins: [
          {
            origin,
            localStorage: [
              ...(auth
                ? [{ name: 'skill-tree-auth', value: JSON.stringify(auth) }]
                : []),
              {
                name: 'skill-tree-language',
                value: options.language || 'zh-CN',
              },
            ],
          },
        ],
      },
    };
    const p = sibling
      ? await sibling.context().newPage()
      : shareContext
        ? await (await browser.newContext(settings)).newPage()
        : await browser.newPage(settings);
    pages.push(p);
    p.setDefaultTimeout(9000);
    p.on('pageerror', (x) => errors.push(x.message.slice(0, 200)));
    await p.route('**/*', (r) =>
      [origin, api].includes(new URL(r.request().url()).origin)
        ? r.continue()
        : r.abort(),
    );
    await p.goto(origin);
    return p;
  };
  const capture = async (page, name) => {
    if (!process.env.BROWSER_SCREENSHOTS) return;
    fs.mkdirSync(process.env.BROWSER_SCREENSHOTS, { recursive: true });
    await page.screenshot({
      path: path.join(process.env.BROWSER_SCREENSHOTS, name + '.png'),
      ...(typeof page.viewportSize === 'function' ? { fullPage: true } : {}),
    });
  };
  try {
    await start();
    browser = await chromium.launch({
      channel: process.env.BROWSER_CHANNEL || 'chrome',
      headless: true,
      args: ['--disable-background-networking', '--no-first-run'],
    });
    const harness = {
      api,
      request,
      register,
      enter,
      capture,
      restart: async () => {
        await stop();
        await start();
      },
    };
    const flows = [
      'graph',
      'publishing',
      'learning',
      'reliability',
      'course',
      'studio',
      'charts',
      'continuity',
      'privacy',
      'sync',
      'delivery',
      'corrections',
      'projects',
    ];
    const selected = process.env.BROWSER_FLOW;
    if (selected) assert(flows.includes(selected), 'Unknown browser flow');
    for (const flow of flows)
      if (!selected || selected === flow)
        await require('./' + flow + '.cjs')(harness);
    assert.deepEqual(errors, []);
    console.log('All local browser flows passed.');
  } catch (e) {
    for (const [i, p] of pages.entries()) {
      if (!p.isClosed()) await capture(p, 'failure-' + i).catch(() => {});
    }
    if (errors.length) console.log(errors);
    throw e;
  } finally {
    await browser?.close();
    await stop();
    await ui.close();
  }
}
main().catch((e) => {
  console.error(
    e.message.slice(0, 800),
    e.stack
      ?.split('\n')
      .filter((line) => line.includes('.cjs:'))
      .slice(0, 4),
  );
  process.exitCode = 1;
});
