// Sunset Speedway GP — screenshot + smoke-test driver.
// Serves game/ locally, loads it in headless Chromium over CDP, captures the
// four staged race moments into screenshots/ as JPEGs and reports any
// console error or failed request. Usage: node shots.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';

const PORT = 8091;
const CDP_PORT = 9231;
const CHROME = process.env.TEST_CHROME
  || '/home/hatch/workspace/makefun/.pw-chrome/chrome-linux64/chrome';
const OUT = new URL('./screenshots/', import.meta.url).pathname;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const server = spawn('node', ['serve.ts', '--port', String(PORT)], { stdio: 'ignore' });
const chrome = spawn(CHROME, [
  '--headless=new', '--no-sandbox', '--disable-gpu',
  '--enable-unsafe-swiftshader', '--use-angle=swiftshader',
  `--remote-debugging-port=${CDP_PORT}`,
  '--window-size=1320,860', '--hide-scrollbars', 'about:blank',
], { stdio: 'ignore' });

const problems = [];
let ws = null;
let nextId = 1;
const awaiting = new Map();

function send(method, params = {}) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params }));
  return new Promise((resolve, reject) => awaiting.set(id, { resolve, reject }));
}

async function connect() {
  for (let attempt = 0; attempt < 40; attempt++) {
    try {
      const res = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?about:blank`, { method: 'PUT' });
      const target = await res.json();
      ws = new WebSocket(target.webSocketDebuggerUrl);
      await new Promise((resolve, reject) => {
        ws.addEventListener('open', resolve, { once: true });
        ws.addEventListener('error', reject, { once: true });
      });
      ws.addEventListener('message', (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && awaiting.has(msg.id)) {
          const { resolve, reject } = awaiting.get(msg.id);
          awaiting.delete(msg.id);
          if (msg.error) reject(new Error(JSON.stringify(msg.error)));
          else resolve(msg.result);
        } else if (msg.method === 'Runtime.exceptionThrown') {
          problems.push('exception: ' + (msg.params.exceptionDetails?.exception?.description ?? 'unknown'));
        } else if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
          problems.push('console.error');
        } else if (msg.method === 'Network.loadingFailed') {
          problems.push('network failed: ' + msg.params.errorText);
        }
      });
      return;
    } catch {
      await sleep(250);
    }
  }
  throw new Error('Chromium CDP never came up');
}

async function capture(name, query, waitMs) {
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/${query}` });
  await sleep(waitMs);
  const { data } = await send('Page.captureScreenshot', { format: 'jpeg', quality: 84 });
  const file = `${OUT}${name}`;
  writeFileSync(file, Buffer.from(data, 'base64'));
  console.log(`wrote ${name} (${Math.round(Buffer.from(data, 'base64').length / 1024)} KiB)`);
}

try {
  mkdirSync(OUT, { recursive: true });
  await sleep(600);
  await connect();
  await send('Page.enable');
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Emulation.setDeviceMetricsOverride', {
    width: 1320, height: 860, deviceScaleFactor: 1, mobile: false,
  });

  await capture('1-grid.jpg', '?shot=grid', 2200);
  await capture('2-race.jpg', '?shot=race', 1500);
  await capture('3-item.jpg', '?shot=item', 1600);
  await capture('4-finish.jpg', '?shot=finish', 1250);

  // Smoke test the real game: title -> Enter -> hold W through the countdown.
  await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });
  await sleep(1400);
  const key = async (type, k, code) => send('Input.dispatchKeyEvent', {
    type, key: k, code, windowsVirtualKeyCode: code === 'Enter' ? 13 : 87,
  });
  await key('keyDown', 'Enter', 'Enter');
  await key('keyUp', 'Enter', 'Enter');
  await sleep(4200);
  await key('keyDown', 'w', 'KeyW');
  await sleep(3500);
  await key('keyUp', 'w', 'KeyW');
  const { result } = await send('Runtime.evaluate', {
    expression: 'document.title + " | canvas " + document.getElementById("game").width + "x" + document.getElementById("game").height',
    returnByValue: true,
  });
  console.log('smoke:', result.value);
} finally {
  if (problems.length) {
    console.log('PROBLEMS:\n' + problems.join('\n'));
    process.exitCode = 1;
  } else {
    console.log('no console errors, no failed requests');
  }
  chrome.kill();
  server.kill();
}
